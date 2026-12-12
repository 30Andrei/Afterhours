import { fetchUpcomingEvents, type EventSummary } from '@/lib/events'
import { supabase } from '@/lib/supabase'

export type SearchCategory = 'events' | 'people' | 'businesses'

export type SearchPersonResult = {
  id: string
  username: string
  points: number
  avatar_path: string | null
  avatar_url: string | null
}

export type SearchBusinessResult = {
  id: string
  username: string
  organization_name: string | null
  activity_cities: string[]
  points: number
  avatar_path: string | null
  avatar_url: string | null
}

const DEFAULT_TRENDING_LIMIT = 15
const SEARCH_RESULT_LIMIT = 25

function sanitizeOrFilterValue(raw: string) {
  return raw.replace(/[,()]/g, ' ').trim()
}

async function resolveAvatarUrls(paths: (string | null)[]): Promise<Map<string, string>> {
  const uniquePaths = [...new Set(paths.filter((p): p is string => Boolean(p)))]
  const urlMap = new Map<string, string>()
  if (uniquePaths.length === 0) return urlMap

  const { data, error } = await supabase.storage
    .from('avatars')
    .createSignedUrls(uniquePaths, 60 * 60)

  if (error || !data) return urlMap

  for (const item of data) {
    if (item.path && item.signedUrl) {
      urlMap.set(item.path, item.signedUrl)
    }
  }
  return urlMap
}

export async function searchEvents(query: string): Promise<EventSummary[]> {
  const trimmed = query.trim().toLowerCase()
  const upcoming = await fetchUpcomingEvents()

  if (!trimmed) {
    return upcoming.slice(0, DEFAULT_TRENDING_LIMIT)
  }

  return upcoming
    .filter((event) =>
      [event.artist_name, event.venue_name, event.genre, event.details].some((value) =>
        value.toLowerCase().includes(trimmed)
      )
    )
    .slice(0, SEARCH_RESULT_LIMIT)
}

export async function searchPeople(query: string): Promise<SearchPersonResult[]> {
  const trimmed = query.trim()

  let request = supabase
    .from('profiles')
    .select('id, username, points, avatar_path')
    .or('account_type.eq.user,account_type.is.null')
    .order('points', { ascending: false })

  if (trimmed) {
    request = request.ilike('username', `%${trimmed}%`).limit(SEARCH_RESULT_LIMIT)
  } else {
    request = request.limit(DEFAULT_TRENDING_LIMIT)
  }

  const { data, error } = await request
  if (error) throw error

  const rows = (data ?? []) as {
    id: string
    username: string
    points: number
    avatar_path: string | null
  }[]

  const avatarUrls = await resolveAvatarUrls(rows.map((r) => r.avatar_path))

  return rows.map((row) => ({
    ...row,
    avatar_url: row.avatar_path ? avatarUrls.get(row.avatar_path) ?? null : null,
  }))
}

export async function searchBusinesses(query: string): Promise<SearchBusinessResult[]> {
  const trimmed = sanitizeOrFilterValue(query)

  let request = supabase
    .from('profiles')
    .select('id, username, organization_name, activity_cities, points, avatar_path')
    .eq('account_type', 'business')
    .order('points', { ascending: false })

  if (trimmed) {
    request = request
      .or(`organization_name.ilike.%${trimmed}%,username.ilike.%${trimmed}%`)
      .limit(SEARCH_RESULT_LIMIT)
  } else {
    request = request.limit(DEFAULT_TRENDING_LIMIT)
  }

  const { data, error } = await request
  if (error) throw error

  const rows = (data ?? []) as {
    id: string
    username: string
    organization_name: string | null
    activity_cities: string[] | null
    points: number
    avatar_path: string | null
  }[]

  const avatarUrls = await resolveAvatarUrls(rows.map((r) => r.avatar_path))

  return rows.map((row) => ({
    id: row.id,
    username: row.username,
    organization_name: row.organization_name,
    activity_cities: Array.isArray(row.activity_cities) ? row.activity_cities : [],
    points: row.points,
    avatar_path: row.avatar_path,
    avatar_url: row.avatar_path ? avatarUrls.get(row.avatar_path) ?? null : null,
  }))
}
