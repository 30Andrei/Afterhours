import { useEffect, useSyncExternalStore } from 'react'

import { supabase } from '@/lib/supabase'

export type FollowListKind = 'followers' | 'following'

export type SocialProfile = {
  id: string
  username: string
  avatar_path: string | null
  account_type: 'user' | 'business' | null
  organization_name: string | null
}

export type FollowStats = {
  followers: number
  following: number
  /** Whether the signed-in user follows this profile. */
  isFollowing: boolean
}

const SOCIAL_PROFILE_COLUMNS = 'id, username, avatar_path, account_type, organization_name'

/** Display name: organization name for businesses, @username otherwise. */
export function socialDisplayName(profile: Pick<SocialProfile, 'username' | 'account_type' | 'organization_name'>) {
  return profile.account_type === 'business' && profile.organization_name?.trim()
    ? profile.organization_name.trim()
    : `@${profile.username}`
}

export async function followProfile(profileId: string, viewerId: string) {
  const { error } = await supabase
    .from('follows')
    .insert({ follower_id: viewerId, following_id: profileId })
  // Already following: treat as success
  if (error && error.code !== '23505') throw error
  invalidateFriendsGoing()
}

export async function unfollowProfile(profileId: string, viewerId: string) {
  const { error } = await supabase
    .from('follows')
    .delete()
    .eq('follower_id', viewerId)
    .eq('following_id', profileId)
  if (error) throw error
  invalidateFriendsGoing()
}

export async function fetchFollowStats(profileId: string, viewerId: string | null): Promise<FollowStats> {
  const [followersResult, followingResult, mineResult] = await Promise.all([
    supabase
      .from('follows')
      .select('follower_id', { count: 'exact', head: true })
      .eq('following_id', profileId),
    supabase
      .from('follows')
      .select('following_id', { count: 'exact', head: true })
      .eq('follower_id', profileId),
    viewerId && viewerId !== profileId
      ? supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', viewerId)
          .eq('following_id', profileId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (followersResult.error) throw followersResult.error
  if (followingResult.error) throw followingResult.error
  if (mineResult.error) throw mineResult.error
  return {
    followers: followersResult.count ?? 0,
    following: followingResult.count ?? 0,
    isFollowing: Boolean(mineResult.data),
  }
}

type FollowRow = { created_at: string; profile: SocialProfile | null }

export async function fetchFollowList(profileId: string, kind: FollowListKind): Promise<SocialProfile[]> {
  const query =
    kind === 'followers'
      ? supabase
          .from('follows')
          .select(`created_at, profile:profiles!follows_follower_id_fkey(${SOCIAL_PROFILE_COLUMNS})`)
          .eq('following_id', profileId)
      : supabase
          .from('follows')
          .select(`created_at, profile:profiles!follows_following_id_fkey(${SOCIAL_PROFILE_COLUMNS})`)
          .eq('follower_id', profileId)

  const { data, error } = await query.order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return ((data ?? []) as unknown as FollowRow[])
    .map((row) => row.profile)
    .filter((profile): profile is SocialProfile => profile !== null)
}

/** IDs of the profiles the viewer follows, to show follow state on list rows. */
export async function fetchFollowingIds(viewerId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('follows')
    .select('following_id')
    .eq('follower_id', viewerId)
  if (error) throw error
  return new Set(((data ?? []) as { following_id: string }[]).map((row) => row.following_id))
}

/** People the signed-in user follows who said "I'm going" to an event. */
export async function fetchFriendsGoing(eventId: string): Promise<SocialProfile[]> {
  const { data, error } = await supabase.rpc('get_followed_going', { p_event_id: eventId })
  if (error) throw error
  return ((data ?? []) as (Omit<SocialProfile, 'id'> & { user_id: string })[]).map(
    ({ user_id, ...rest }) => ({ id: user_id, ...rest })
  )
}

// ---------------------------------------------------------------------------
// "Friends going" counts for event cards.
// Cards ask for their event; requests made in the same tick are batched into
// one RPC and cached for a minute, so a list of 30 cards costs one request.
// ---------------------------------------------------------------------------

const CACHE_TTL_MS = 60_000
const counts = new Map<string, { value: number; at: number }>()
const pending = new Set<string>()
const inFlight = new Set<string>()
const listeners = new Set<() => void>()
let flushScheduled = false
let version = 0

function emit() {
  version += 1
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function isFresh(eventId: string) {
  const entry = counts.get(eventId)
  return entry !== undefined && Date.now() - entry.at < CACHE_TTL_MS
}

async function flush() {
  flushScheduled = false
  const ids = [...pending]
  pending.clear()
  if (ids.length === 0) return
  ids.forEach((id) => inFlight.add(id))

  try {
    const { data: sessionData } = await supabase.auth.getSession()
    const now = Date.now()
    if (!sessionData.session) {
      ids.forEach((id) => counts.set(id, { value: 0, at: now }))
      return
    }
    const { data, error } = await supabase.rpc('get_followed_going_counts', { p_event_ids: ids })
    if (error) throw error
    const found = new Map(
      ((data ?? []) as { event_id: string; friends_going: number }[]).map((row) => [
        row.event_id,
        row.friends_going,
      ])
    )
    ids.forEach((id) => counts.set(id, { value: found.get(id) ?? 0, at: now }))
  } catch (caught) {
    // Non-critical: cards just hide the friends line. Cache the miss so cards
    // don't retry in a loop; it expires with the normal TTL.
    console.error('[follows] Could not load friends going:', caught)
    const now = Date.now()
    ids.forEach((id) => counts.set(id, { value: 0, at: now }))
  } finally {
    ids.forEach((id) => inFlight.delete(id))
    emit()
  }
}

function request(eventId: string) {
  if (isFresh(eventId) || inFlight.has(eventId)) return
  pending.add(eventId)
  if (!flushScheduled) {
    flushScheduled = true
    setTimeout(() => void flush(), 0)
  }
}

/** Drops cached counts (after a follow change or sign-in/out) so cards refetch. */
export function invalidateFriendsGoing() {
  counts.clear()
  emit()
}

/** Number of people the signed-in user follows who are going to this event (0 while loading). */
export function useFriendsGoingCount(eventId: string | null | undefined) {
  const currentVersion = useSyncExternalStore(subscribe, () => version, () => version)
  useEffect(() => {
    if (eventId) request(eventId)
  }, [eventId, currentVersion])
  return eventId ? counts.get(eventId)?.value ?? 0 : 0
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') invalidateFriendsGoing()
})
