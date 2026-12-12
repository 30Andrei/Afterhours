import { Feather } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { EventListCard } from '@/components/events/EventListCard'
import { FollowButton, FollowStats } from '@/components/social/FollowControls'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { type EventSummary } from '@/lib/events'
import { fetchFollowStats, type FollowStats as FollowStatsData } from '@/lib/follows'
import {
  fetchBusinessClaimedEvents,
  fetchProfileEvents,
  type ProfileVotedEvent,
} from '@/lib/profile-events'
import { supabase } from '@/lib/supabase'
import { LogoHeader } from '@/components/LogoHeader'
import { ProfileRankCard } from '@/components/profile/ProfileRankCard'
import { AdminPointsSheet } from '@/components/admin/AdminPointsSheet'
import { haptics } from '@/lib/haptics'

type PublicProfile = {
  username: string
  avatar_path: string | null
  points: number
  account_type: 'user' | 'business' | null
  organization_name: string | null
}

type ProfileFeedItem =
  | { id: string; kind: 'heading'; title: string; subtitle?: string }
  | { id: string; kind: 'organized'; event: EventSummary }
  | { id: string; kind: 'hosted'; event: EventSummary }
  | { id: string; kind: 'voted'; event: ProfileVotedEvent }
  | { id: string; kind: 'empty'; message: string }

const promoterRanks = [
  { name: 'Newbie', range: '0–5 events', maxEvents: 5 },
  { name: 'Rising Hype', range: '6–10 events', maxEvents: 10 },
  { name: 'Crowd Favourite', range: '11–20 events', maxEvents: 20 },
  { name: 'Certified Promoter', range: '21–40 events', maxEvents: 40 },
  { name: 'Legend', range: '41+ events', maxEvents: Number.POSITIVE_INFINITY },
] as const

function getPromoterRank(eventCount: number) {
  return promoterRanks.find((rank) => eventCount <= rank.maxEvents) ?? promoterRanks[0]
}

export default function UserProfileScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>()
  const profileId = Array.isArray(id) ? id[0] : id
  const { session, isAdmin } = useAuth()
  const viewerId = session?.user.id ?? null
  const [pointsSheetOpen, setPointsSheetOpen] = useState(false)
  const [profile, setProfile] = useState<PublicProfile | null>(null)
  const [followStats, setFollowStats] = useState<FollowStatsData | null>(null)
  const [followError, setFollowError] = useState<string | null>(null)
  const [events, setEvents] = useState<EventSummary[]>([])
  const [votedEvents, setVotedEvents] = useState<ProfileVotedEvent[]>([])
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showRankRange, setShowRankRange] = useState(false)
  const [totalPointsSpent, setTotalPointsSpent] = useState(0)
  const requestId = useRef(0)

  const loadProfile = useCallback(
    async (showLoading = true) => {
      const currentRequestId = ++requestId.current
      if (!profileId) {
        setProfile(null)
        setEvents([])
        setVotedEvents([])
        setError('This profile could not be found.')
        setLoading(false)
        setTotalPointsSpent(0)
        return
      }

      if (showLoading) {
        setLoading(true)
        setProfile(null)
        setEvents([])
        setVotedEvents([])
        setTotalPointsSpent(0)
      }
      setError(null)

      try {
        const [profileResult, stats] = await Promise.all([
          supabase
            .from('profiles')
            .select('username, avatar_path, points, account_type, organization_name')
            .eq('id', profileId)
            .maybeSingle(),
          // Follow stats are secondary: a failure shouldn't hide the profile
          fetchFollowStats(profileId, viewerId).catch((caught) => {
            console.error('[UserProfileScreen] Could not load follow stats:', caught)
            return null
          }),
        ])

        if (currentRequestId !== requestId.current) return
        if (profileResult.error) throw profileResult.error
        if (!profileResult.data) throw new Error('This user profile could not be found.')

        const loadedProfile = profileResult.data as PublicProfile
        // Businesses only show the events they host; votes and created events are user things.
        const isBusinessProfile = loadedProfile.account_type === 'business'
        const profileEvents = isBusinessProfile
          ? {
              // A failure here shouldn't hide the whole business profile.
              organizedEvents: await fetchBusinessClaimedEvents(profileId).catch((caught) => {
                console.error('[UserProfileScreen] Could not load hosted events:', caught)
                return [] as EventSummary[]
              }),
              votedEvents: [] as ProfileVotedEvent[],
              totalPointsSpent: 0,
            }
          : await fetchProfileEvents(profileId)

        if (currentRequestId !== requestId.current) return

        setProfile(loadedProfile)
        setFollowStats(stats)
        setEvents(profileEvents.organizedEvents)
        setVotedEvents(profileEvents.votedEvents)
        setTotalPointsSpent(profileEvents.totalPointsSpent)

      } catch (caught) {
        if (currentRequestId !== requestId.current) return
        console.error('[UserProfileScreen] Could not load profile:', caught)
        setError(caught instanceof Error ? caught.message : 'Unable to load this profile.')
        if (showLoading) {
          setProfile(null)
          setEvents([])
          setVotedEvents([])
          setTotalPointsSpent(0)

        }
      } finally {
        if (currentRequestId === requestId.current) setLoading(false)
      }
    },
    [profileId, viewerId]
  )

  useEffect(() => {
    void loadProfile()
    return () => {
      requestId.current += 1
    }
  }, [loadProfile])

  useEffect(() => {
    let active = true
    setAvatarUrl(null)
    if (!profile?.avatar_path) {
      return () => {
        active = false
      }
    }

    void supabase.storage
      .from('avatars')
      .createSignedUrl(profile.avatar_path, 60 * 60)
      .then(({ data, error: avatarError }) => {
        if (!active) return
        if (avatarError) {
          console.error('[UserProfileScreen] Could not load profile photo:', avatarError.message)
          return
        }
        setAvatarUrl(data.signedUrl)
      })
      .catch((caught: Error) => {
        if (active) console.error('[UserProfileScreen] Could not load profile photo:', caught.message)
      })

    return () => {
      active = false
    }
  }, [profile?.avatar_path])

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back()
    } else {
      router.replace('/(tabs)')
    }
  }

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    await loadProfile(false)
    setRefreshing(false)
  }

  const handleOpenEvent = (eventId: string) => {
    router.push({ pathname: '/event/[id]', params: { id: eventId } })
  }

  const rank = getPromoterRank(events.length)
  const isBusinessProfile = profile?.account_type === 'business'
  const businessName = profile?.organization_name?.trim() || `@${profile?.username ?? ''}`
  const feedItems: ProfileFeedItem[] = isBusinessProfile ? [
    {
      id: 'hosted-heading',
      kind: 'heading',
      title: 'EVENTS HOSTED',
      subtitle: `Nights ${businessName} took on`,
    },
    ...(events.length > 0
      ? events.map((event) => ({ id: `hosted-${event.id}`, kind: 'hosted' as const, event }))
      : [{ id: 'hosted-empty', kind: 'empty' as const, message: 'No events hosted yet.' }]),
  ] : [
    { id: 'organized-heading', kind: 'heading', title: 'NIGHTS PLANNED' },
    ...(events.length > 0
      ? events.map((event) => ({ id: `organized-${event.id}`, kind: 'organized' as const, event }))
      : [{ id: 'organized-empty', kind: 'empty' as const, message: 'No events organized yet.' }]),
    {
      id: 'voted-heading',
      kind: 'heading',
      title: 'IN THE ROTATION',
      subtitle: `@${profile?.username ?? 'this user'} is down for these parties`,
    },
    ...(votedEvents.length > 0
      ? votedEvents.map((event) => ({ id: `voted-${event.id}`, kind: 'voted' as const, event }))
      : [{ id: 'voted-empty', kind: 'empty' as const, message: 'No nights backed yet.' }]),
  ]

  if (loading && !profile) {
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={{marginHorizontal: 20, paddingVertical: 12}}>
            <LogoHeader/>
          </View>
          <View style={styles.state}>
            <ActivityIndicator size="large" color={AfterhoursTheme.lime} />
            <Text style={styles.stateText}>LOADING PROFILE</Text>
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  if (!profile) {
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={styles.phoneColumn}>
            <View style={{marginHorizontal: 20, paddingVertical: 12}}>
              <LogoHeader/>
            </View>
            <Pressable onPress={handleBack} style={styles.backButton}>
              <Feather name="arrow-left" size={16} color={AfterhoursTheme.textPrimary} />
              <Text style={styles.backText}>BACK</Text>
            </Pressable>
            <View style={styles.state}>
              <Text style={styles.stateTitle}>PROFILE UNAVAILABLE</Text>
              <Text style={styles.stateText}>{error ?? 'This profile could not be found.'}</Text>
              <Pressable onPress={() => void loadProfile()} style={styles.retryButton}>
                <Text style={styles.retryText}>TRY AGAIN</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.phoneColumn}>
          <FlatList
            data={feedItems}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            alwaysBounceVertical
            refreshControl={
              <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
            }
            ListHeaderComponent={
              <View style={styles.header}>
                <View style={{marginHorizontal: 20, paddingVertical: 12}}>
                  <LogoHeader/>
                </View>
                <Pressable onPress={handleBack} style={styles.backButton}>
                  <Feather name="arrow-left" size={16} color={AfterhoursTheme.textPrimary} />
                  <Text style={styles.backText}>BACK</Text>
                </Pressable>

                <View style={styles.profileCard}>
                    {/* <View
                      accessible
                      accessibilityLabel={`${profile.points.toLocaleString('en-US')} points`}
                      style={styles.pointsPill}>
                      <Text style={styles.pointsValue}>
                        {profile.points.toLocaleString('en-US')}
                      </Text>
                      <Text style={styles.pointsLabel}>PTS</Text>
                    </View> */}
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={styles.avatar} />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <Feather name="user" size={29} color={AfterhoursTheme.lime} />
                    </View>
                  )}
                  <View style={styles.identityRow}>
                    <Text style={styles.username} numberOfLines={1}>
                      {isBusinessProfile ? businessName : `@${profile.username}`}
                    </Text>

                  </View>
                  {isBusinessProfile ? (
                    <View style={styles.businessTag}>
                      <Feather name="briefcase" size={11} color={AfterhoursTheme.textDark} />
                      <Text style={styles.businessTagText}>BUSINESS · @{profile.username}</Text>
                    </View>
                  ) : (
                    <ProfileRankCard display='compact' pointsSpent={totalPointsSpent} />
                  )}
                  
                  {showRankRange ? (
                    <View style={styles.rankRange}>
                      <Text style={styles.rankRangeLabel}></Text>
                      <Text style={styles.rankRangeValue}>{rank.range}</Text>
                    </View>
                  ) : null}

                  {isAdmin && profileId ? (
                    <View style={styles.adminPanel}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.adminEyebrow}>ADMIN · POINTS BALANCE</Text>
                        <Text style={styles.adminPoints}>
                          {(profile.points ?? 0).toLocaleString('en-US')}
                          <Text style={styles.adminPointsUnit}> PTS</Text>
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          haptics.light()
                          setPointsSheetOpen(true)
                        }}
                        style={({ pressed }) => [styles.adminButton, pressed && { opacity: 0.8 }]}
                        accessibilityRole="button"
                        accessibilityLabel="Give or remove points">
                        <Feather name="sliders" size={14} color={AfterhoursTheme.textDark} />
                        <Text style={styles.adminButtonText}>MANAGE</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  <View style={styles.socialBlock}>
                    <FollowStats
                      profileId={profileId ?? ''}
                      followers={followStats?.followers ?? null}
                      following={followStats?.following ?? null}
                      showFollowing={profile.account_type !== 'business'}
                    />
                    {profileId ? (
                      <FollowButton
                        profileId={profileId}
                        following={followStats?.isFollowing ?? false}
                        onChange={(next) => {
                          setFollowError(null)
                          setFollowStats((current) =>
                            current
                              ? {
                                  ...current,
                                  isFollowing: next,
                                  followers: Math.max(0, current.followers + (next ? 1 : -1)),
                                }
                              : current
                          )
                        }}
                        onError={setFollowError}
                      />
                    ) : null}
                    {followError ? <Text style={styles.followError}>{followError}</Text> : null}
                  </View>
                </View>

                {error ? <Text style={styles.refreshError}>{error}</Text> : null}
              </View>
            }
            renderItem={({ item }) => {
              if (item.kind === 'heading') {
                return (
                  <View style={styles.sectionHeading}>
                    <Text style={styles.sectionTitle}>{item.title}</Text>
                    {item.subtitle ? (
                      <Text style={styles.sectionSubtitle}>{item.subtitle}</Text>
                    ) : null}
                  </View>
                )
              }

              if (item.kind === 'empty') {
                return (
                  <View style={styles.emptyState}>
                    <Text style={styles.stateText}>{item.message}</Text>
                  </View>
                )
              }

              if (item.kind === 'organized' || item.kind === 'hosted') {
                return (
                  <View style={styles.eventRow}>
                    <EventListCard event={item.event} onPress={handleOpenEvent} />
                  </View>
                )
              }

              return (
                <View style={styles.votedEventRow}>
                  <EventListCard event={item.event} onPress={handleOpenEvent} />
                  <View style={styles.backingBadge}>
                    <Feather name="zap" size={13} color={AfterhoursTheme.lime} />
                    <Text style={styles.backingText}>
                      @{profile.username} backed this night with{' '}
                      {item.event.points_spent.toLocaleString('en-US')} pts
                    </Text>
                  </View>
                </View>
              )
            }}
          />
        </View>
        {isAdmin && profileId && profile ? (
          <AdminPointsSheet
            visible={pointsSheetOpen}
            profileId={profileId}
            displayName={
              profile.account_type === 'business' && profile.organization_name
                ? profile.organization_name
                : `@${profile.username}`
            }
            currentPoints={profile.points ?? 0}
            onClose={() => setPointsSheetOpen(false)}
            onUpdated={(next) =>
              setProfile((current) => (current ? { ...current, points: next } : current))
            }
          />
        ) : null}
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  businessTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  businessTagText: { color: AfterhoursTheme.textDark, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  adminPanel: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.35)',
    backgroundColor: 'rgba(212,255,0,0.06)',
  },
  adminEyebrow: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.9 },
  adminPoints: { color: AfterhoursTheme.textPrimary, fontSize: 24, fontWeight: '900', marginTop: 2 },
  adminPointsUnit: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '900' },
  adminButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  adminButtonText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  socialBlock: { alignSelf: 'stretch', alignItems: 'center', gap: 12, marginTop: 16 },
  followError: { color: '#FF8888', fontSize: 12, textAlign: 'center' },
  phoneColumn: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' },
  listContent: { flexGrow: 1, paddingBottom: 28 },
  header: { paddingBottom: 16 },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 20,
    paddingVertical: 12,
  },
  backText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  profileCard: {
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 6,
    padding: 22,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 44,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 13,
  },
  username: {
    // flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'right',
    marginBottom: 8
  },
  pointsPill: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.3)',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  pointsLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  pointsValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  rankButton: {
    // flexDirection: 'row',
    // alignItems: 'center',
    gap: 11,
    // height: '10%',
    alignSelf: 'center',
    marginTop: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.45)',
    backgroundColor: '#bce20049'
  },
  rankIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
  },
  // rankText: { flex: 1, gap: 3 },
  rankLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  rankName: {
    color: AfterhoursTheme.lime,
    fontSize: 13,
    fontWeight: '900',
  },
  rankToggle: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  rankRange: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  rankRangeLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  rankRangeValue: { color: AfterhoursTheme.lime, fontSize: 13, fontWeight: '800' },
  refreshError: {
    color: '#FF8888',
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 20,
    marginTop: 12,
  },
  sectionHeading: { paddingHorizontal: 20, marginTop: 22, marginBottom: 12 },
  sectionTitle: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  sectionSubtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    marginTop: 4,
  },
  eventRow: { paddingHorizontal: 20, marginBottom: 14 },
  votedEventRow: { gap: 8, paddingHorizontal: 20, marginBottom: 15 },
  backingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.25)',
    backgroundColor: 'rgba(212, 255, 0, 0.07)',
  },
  backingText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '700' },
  emptyState: {
    minHeight: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    marginHorizontal: 20,
    marginBottom: 10,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  state: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  stateTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  stateText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.lime,
  },
  retryText: {
    color: AfterhoursTheme.textDark,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
})
