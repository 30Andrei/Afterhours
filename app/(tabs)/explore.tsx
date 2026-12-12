import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { EventListCard } from '@/components/events/EventListCard'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { HomeHeader } from '@/components/home/HomeHeader'
import { AfterhoursTheme } from '@/constants/Colors'
import { useGoingEventIds } from '@/hooks/useGoingEventIds'
import { useAllUpcomingEvents } from '@/hooks/usePopularEvents'
import { useUserLocation } from '@/hooks/useUserLocation'
import { useAuth } from '@/lib/auth-context'
import { EVENT_SEARCH_RADIUS_KM } from '@/lib/events'
import { haptics } from '@/lib/haptics'
import { TutorialTarget } from '@/lib/tutorial-targets'
import { useNotifications } from '@/lib/notifications'
import Heading from '@/components/Heading'

export default function ExploreTabScreen() {
  const { locationLabel, coordinate, isLoading, refreshLocation } = useUserLocation()
  const { events, loading, error, reload } = useAllUpcomingEvents(coordinate, !isLoading || coordinate !== null)
  const { session, refreshProfile } = useAuth()
  const { goingIds, reload: reloadGoingIds } = useGoingEventIds()
  const { unreadCount } = useNotifications(session?.user.id ?? null, coordinate)
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const displayedEvents = events

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    setRefreshError(null)
    const results = await Promise.allSettled([reload(false), refreshProfile(), reloadGoingIds()])
    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failedResult) {
      const message =
        failedResult.reason instanceof Error
          ? failedResult.reason.message
          : 'An unexpected error occurred.'
      console.error('[ExploreTabScreen] Could not refresh:', failedResult.reason)
      setRefreshError(`Could not refresh all data: ${message}`)
    }
    setRefreshing(false)
  }

  const openEvent = (eventId: string) => {
    router.push({ pathname: '/event/[id]', params: { id: eventId } })
  }

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <FlatList
          data={displayedEvents}
          keyExtractor={(event) => event.id}
          extraData={goingIds}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical
          refreshControl={
            <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListHeaderComponent={
            <View>
              <HomeHeader
                locationLabel={locationLabel}
                isLoadingLocation={isLoading}
                onPressLocation={refreshLocation}
                notificationCount={unreadCount}
                onPressNotifications={() => router.push('/notifications')}
              />
              <Heading titlu="explore events" subtitlu="all of the events near you"/>

              <TutorialTarget id="explore-search" style={styles.searchBarSlot}>
              <Pressable
                accessibilityRole="search"
                accessibilityLabel="Search events, people and businesses"
                onPress={() => {
                  haptics.selection()
                  router.push('/search')
                }}
                style={({ pressed }) => [styles.searchBar, pressed && styles.searchBarPressed]}>
                <Feather name="search" size={19} color={AfterhoursTheme.lime} />
                <Text style={styles.searchPlaceholder} numberOfLines={1}>
                  Search events, artists, people...
                </Text>
                <View style={styles.searchFilterHint}>
                  <Feather name="sliders" size={15} color={AfterhoursTheme.textSecondary} />
                </View>
              </Pressable>
              </TutorialTarget>

              {!isLoading && !coordinate ? (
                <View style={styles.locationNotice}>
                  <Text style={styles.locationNoticeText}>
                    Location unavailable — showing all upcoming events.
                  </Text>
                  <Text style={styles.locationNoticeHint}>
                    Tap LOCATE ME above to filter events within {EVENT_SEARCH_RADIUS_KM} km.
                  </Text>
                </View>
              ) : null}
              {refreshError ? <Text style={styles.refreshError}>{refreshError}</Text> : null}
              {loading ? (
                <View style={styles.state}>
                  <ActivityIndicator color={AfterhoursTheme.lime} />
                </View>
              ) : null}
              {!loading && error ? (
                <View style={styles.state}>
                  <Text style={styles.stateText}>Couldn’t load events: {error}</Text>
                  <Text onPress={() => void reload()} style={styles.retry}>TAP TO RETRY</Text>
                </View>
              ) : null}
              {!loading && !error && displayedEvents.length === 0 ? (
                <View style={styles.state}>
                  <Text style={styles.stateText}>
                    {coordinate
                      ? `No upcoming events within ${EVENT_SEARCH_RADIUS_KM} km.`
                      : 'No upcoming events yet.'}
                  </Text>
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cardRow}>
              <EventListCard event={item} onPress={openEvent} going={goingIds.has(item.id)} />
            </View>
          )}
        />
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  listContent: { flexGrow: 1, paddingBottom: 28 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.7 },
  filterBar: { marginBottom: 16 },
  filterBarContent: { paddingHorizontal: 20, gap: 8, alignItems: 'center' },
  filtersButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  filtersButtonActive: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  filtersButtonText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  filtersButtonTextActive: {
    color: AfterhoursTheme.textDark,
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: AfterhoursTheme.textDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  countBadgeText: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.lime,
    backgroundColor: 'rgba(212, 255, 0, 0.1)',
    overflow: 'hidden',
  },
  filterPillMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterPillText: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  filterPillClear: {
    paddingRight: 10,
    paddingLeft: 2,
    paddingVertical: 7,
  },
  clearAllButton: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  clearAllText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  filterPressed: { opacity: 0.78 },
  // Margins live on the slot so the tutorial spotlight hugs the bar itself.
  searchBarSlot: {
    marginHorizontal: 20,
    marginBottom: 18,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 16,
    paddingRight: 6,
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  searchBarPressed: {
    borderColor: AfterhoursTheme.lime,
    transform: [{ scale: 0.985 }],
  },
  searchPlaceholder: {
    flex: 1,
    color: AfterhoursTheme.textMuted,
    fontSize: 15,
    fontWeight: '600',
  },
  searchFilterHint: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  locationNotice: {
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  locationNoticeText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  locationNoticeHint: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  cardRow: { paddingHorizontal: 20 },
  separator: { height: 12 },
  state: { minHeight: 100, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  stateText: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center' },
  refreshError: {
    color: '#FF8888',
    fontSize: 12,
    marginHorizontal: 20,
    marginBottom: 8,
  },
  retry: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', marginTop: 8 },
})
