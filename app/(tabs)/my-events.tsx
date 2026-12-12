import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { HomeHeader } from '@/components/home/HomeHeader'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { MyEventCard } from '@/components/my-events/MyEventCard'
import { type MyEventsTabKey, SegmentedTabs, useSectionSwipe } from '@/components/my-events/SegmentedTabs'
import { AfterhoursTheme } from '@/constants/Colors'
import { useUserLocation } from '@/hooks/useUserLocation'
import { useAuth } from '@/lib/auth-context'
import { fetchEventSummariesByIds, type EventSummary } from '@/lib/events'
import { useNotifications } from '@/lib/notifications'
import { supabase } from '@/lib/supabase'
import Heading from '@/components/Heading'

export default function MyEventsScreen() {
  const { locationLabel, coordinate, isLoading: isLocationLoading, refreshLocation } =
    useUserLocation()
  const { session, isLoading: isAuthLoading, refreshProfile } = useAuth()
  const { unreadCount } = useNotifications(session?.user.id ?? null, coordinate)
  const [activeTab, setActiveTab] = useState<MyEventsTabKey>('voted')
  const sectionSwipe = useSectionSwipe(activeTab, setActiveTab)
  const [votedEvents, setVotedEvents] = useState<EventSummary[]>([])
  const [createdEvents, setCreatedEvents] = useState<EventSummary[]>([])
  const [investedByEvent, setInvestedByEvent] = useState<ReadonlyMap<string, number>>(new Map())
  const [goingIds, setGoingIds] = useState<ReadonlySet<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const requestId = useRef(0)
  const userId = session?.user.id

  const loadEvents = useCallback(async (showLoading = true) => {
    const currentRequestId = ++requestId.current
    if (isAuthLoading) return
    if (!userId) {
      setVotedEvents([])
      setCreatedEvents([])
      setError(null)
      setLoading(false)
      return
    }

    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [createdResult, votesResult, rsvpsResult] = await Promise.all([
        supabase.from('events').select('id').eq('creator_id', userId),
        supabase.from('event_votes').select('event_id, points_spent').eq('user_id', userId),
        supabase.from('event_rsvps').select('event_id').eq('user_id', userId),
      ])
      if (createdResult.error) throw createdResult.error
      if (votesResult.error) throw votesResult.error
      if (rsvpsResult.error) throw rsvpsResult.error

      const createdIds = (createdResult.data ?? []).map((row) => row.id)
      const votedIds = (votesResult.data ?? []).map((row) => row.event_id)
      const nextInvested = new Map<string, number>()
      for (const row of votesResult.data ?? []) {
        nextInvested.set(row.event_id, (nextInvested.get(row.event_id) ?? 0) + (row.points_spent ?? 0))
      }
      const nextGoing = new Set((rsvpsResult.data ?? []).map((row) => row.event_id))
      const [nextCreatedEvents, nextVotedEvents] = await Promise.all([
        fetchEventSummariesByIds(createdIds),
        fetchEventSummariesByIds(votedIds),
      ])

      if (currentRequestId !== requestId.current) return
      setCreatedEvents(nextCreatedEvents)
      setVotedEvents(nextVotedEvents)
      setInvestedByEvent(nextInvested)
      setGoingIds(nextGoing)
    } catch (caught) {
      if (currentRequestId !== requestId.current) return
      console.error('[MyEventsScreen] Could not load events:', caught)
      setError(caught instanceof Error ? caught.message : 'Unable to load your events.')
      setVotedEvents([])
      setCreatedEvents([])
    } finally {
      if (currentRequestId === requestId.current) setLoading(false)
    }
  }, [isAuthLoading, userId])

  useFocusEffect(
    useCallback(() => {
      void loadEvents()
      return () => {
        requestId.current += 1
      }
    }, [loadEvents])
  )

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    setRefreshError(null)
    const results = await Promise.allSettled([loadEvents(false), refreshProfile()])
    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failedResult) {
      const message =
        failedResult.reason instanceof Error
          ? failedResult.reason.message
          : 'An unexpected error occurred.'
      console.error('[MyEventsScreen] Could not refresh:', failedResult.reason)
      setRefreshError(`Could not refresh your profile: ${message}`)
    }
    setRefreshing(false)
  }

  const eventsToDisplay = activeTab === 'voted' ? votedEvents : createdEvents
  const totalSaved = votedEvents.length + createdEvents.length

  const handleOpenDetails = (eventId: string) => {
    router.push({ pathname: '/event/[id]', params: { id: eventId } })
  }

  const emptyContent = loading ? (
    <View style={styles.state}>
      <ActivityIndicator color={AfterhoursTheme.lime} />
    </View>
  ) : error ? (
    <View style={styles.state}>
      <Text style={styles.stateText}>Couldn’t load your events: {error}</Text>
      <Pressable onPress={() => void loadEvents()} accessibilityRole="button">
        <Text style={styles.retry}>TAP TO RETRY</Text>
      </Pressable>
    </View>
  ) : !session ? (
    <View style={styles.state}>
      <Text style={styles.stateText}>Sign in to see the events you voted on or created.</Text>
      <Pressable
        onPress={() => router.push('/(tabs)/profile')}
        style={styles.signInButton}
        accessibilityRole="button">
        <Text style={styles.signInButtonText}>SIGN IN</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.state}>
      <Text style={styles.stateText}>
        {activeTab === 'voted'
          ? 'You have not spent points on any events yet.'
          : 'You have not created any events yet.'}
      </Text>
    </View>
  )

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.phoneColumn} {...sectionSwipe}>
          <FlatList
            data={eventsToDisplay}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            alwaysBounceVertical
            refreshControl={
              <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
            }
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListHeaderComponent={
              <View style={styles.headerBlock}>
                <HomeHeader
                  locationLabel={locationLabel}
                  isLoadingLocation={isLocationLoading}
                  onPressLocation={refreshLocation}
                  notificationCount={unreadCount}
                  onPressNotifications={() => router.push('/notifications')}
                />
                <Heading titlu="my events" subtitlu={totalSaved + " events"}/>
                <View style={styles.tabsWrapper}>
                  <SegmentedTabs
                    activeTab={activeTab}
                    votedCount={votedEvents.length}
                    createdCount={createdEvents.length}
                    onChangeTab={setActiveTab}
                  />
                </View>
                {refreshError ? (
                  <Text style={styles.refreshError}>{refreshError}</Text>
                ) : null}
              </View>
            }
            ListEmptyComponent={emptyContent}
            renderItem={({ item }) => (
              <View style={styles.cardRow}>
                <MyEventCard
                  event={item}
                  onPressDetails={handleOpenDetails}
                  investedPoints={activeTab === 'voted' ? investedByEvent.get(item.id) ?? 0 : undefined}
                  going={goingIds.has(item.id)}
                />
              </View>
            )}
          />
        </View>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  phoneColumn: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' },
  listContent: { flexGrow: 1, paddingBottom: 24 },
  headerBlock: { marginBottom: 16 },
  tabsWrapper: { paddingHorizontal: 20 },
  cardRow: { paddingHorizontal: 20 },
  separator: { height: 16 },
  state: { minHeight: 160, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  stateText: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center' },
  refreshError: {
    color: '#FF8888',
    fontSize: 12,
    paddingHorizontal: 20,
    marginTop: 10,
  },
  retry: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', marginTop: 8 },
  signInButton: {
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 14,
  },
  signInButtonText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900' },
})
