import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { EventListCard } from '@/components/events/EventListCard'
import {
  countActiveFilters,
  DEFAULT_EXPLORE_FILTERS,
  ExploreFiltersModal,
  formatFilterStartDate,
  type ExploreFiltersState,
} from '@/components/events/ExploreFiltersModal'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { HomeHeader } from '@/components/home/HomeHeader'
import { AfterhoursTheme } from '@/constants/Colors'
import { useGoingEventIds } from '@/hooks/useGoingEventIds'
import { useAllUpcomingEvents } from '@/hooks/usePopularEvents'
import { useUserLocation } from '@/hooks/useUserLocation'
import { useAuth } from '@/lib/auth-context'
import { EVENT_SEARCH_RADIUS_KM } from '@/lib/events'
import { useNotifications } from '@/lib/notifications'
import Heading from '@/components/Heading'

export default function ExploreTabScreen() {
  const { locationLabel, coordinate, isLoading, refreshLocation } = useUserLocation()
  const { events, loading, error, reload } = useAllUpcomingEvents(coordinate, !isLoading)
  const { session, refreshProfile } = useAuth()
  const { goingIds, reload: reloadGoingIds } = useGoingEventIds()
  const { unreadCount } = useNotifications(session?.user.id ?? null, coordinate)
  const [filters, setFilters] = useState<ExploreFiltersState>(DEFAULT_EXPLORE_FILTERS)
  const [filtersVisible, setFiltersVisible] = useState(false)
  const [searchVisible, setSearchVisible] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState<string | null>(null)

  const activeFilterCount = countActiveFilters(filters)
  const displayedEvents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    const startOfSelectedDate = filters.startDate
      ? new Date(
          filters.startDate.getFullYear(),
          filters.startDate.getMonth(),
          filters.startDate.getDate()
        ).getTime()
      : null
    const endOfSelectedDate = filters.startDate
      ? new Date(
          filters.startDate.getFullYear(),
          filters.startDate.getMonth(),
          filters.startDate.getDate() + 1
        ).getTime()
      : null
    const parsedMinPrice = filters.minPrice !== '' ? Number(filters.minPrice) : null
    const hasMinPrice = parsedMinPrice !== null && !Number.isNaN(parsedMinPrice)

    return events.filter((event) => {
      if (query) {
        const matchesQuery = [event.artist_name, event.venue_name, event.genre].some((value) =>
          value.toLowerCase().includes(query)
        )
        if (!matchesQuery) return false
      }

      if (startOfSelectedDate !== null && endOfSelectedDate !== null) {
        const eventTime = new Date(event.event_at).getTime()
        if (
          Number.isNaN(eventTime) ||
          eventTime < startOfSelectedDate ||
          eventTime >= endOfSelectedDate
        ) {
          return false
        }
      }

      if (hasMinPrice) {
        const eventPrice = (event as { price?: number | null }).price
        if (typeof eventPrice === 'number' && eventPrice < parsedMinPrice) return false
      }

      if (filters.genres.length > 0) {
        const eventGenre = event.genre.toLowerCase()
        const matchesGenre = filters.genres.some(
          (g) => g.id === event.genre_id || g.genre.toLowerCase() === eventGenre
        )
        if (!matchesGenre) return false
      }

      return true
    })
  }, [events, filters, searchQuery])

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

  const activeFilterItems = [
    ...(filters.startDate
      ? [
          {
            key: 'start-date',
            icon: 'calendar' as const,
            label: `FROM ${formatFilterStartDate(filters.startDate).toUpperCase()}`,
            accessibilityLabel: 'Edit start date filter',
            clearLabel: 'Clear start date filter',
            onClear: () => setFilters((c) => ({ ...c, startDate: null })),
          },
        ]
      : []),
    ...(filters.minPrice !== ''
      ? [
          {
            key: 'min-price',
            icon: 'tag' as const,
            label: filters.minPrice === '0' ? 'MIN 0 RON' : `MIN ${filters.minPrice}+ RON`,
            accessibilityLabel: 'Edit minimum price filter',
            clearLabel: 'Clear minimum price filter',
            onClear: () => setFilters((c) => ({ ...c, minPrice: '' })),
          },
        ]
      : []),
    ...(filters.genres.length > 0
      ? [
          {
            key: 'genre',
            icon: 'music' as const,
            label:
              filters.genres.length === 1
                ? filters.genres[0].genre.toUpperCase()
                : `${filters.genres[0].genre.toUpperCase()} +${filters.genres.length - 1}`,
            accessibilityLabel: 'Edit music genre filter',
            clearLabel: 'Clear music genre filter',
            onClear: () => setFilters((c) => ({ ...c, genres: [] })),
          },
        ]
      : []),
  ]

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

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterBarContent}
                style={styles.filterBar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={searchVisible ? 'Close event search' : 'Search events'}
                  onPress={() => setSearchVisible((current) => !current)}
                  style={({ pressed }) => [
                    styles.filtersButton,
                    searchVisible && styles.filtersButtonActive,
                    pressed && styles.filterPressed,
                  ]}>
                  <Feather
                    name="search"
                    size={13}
                    color={searchVisible ? AfterhoursTheme.textDark : AfterhoursTheme.lime}
                  />
                  <Text
                    style={[
                      styles.filtersButtonText,
                      searchVisible && styles.filtersButtonTextActive,
                    ]}>
                    SEARCH
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open event filters"
                  onPress={() => setFiltersVisible(true)}
                  style={({ pressed }) => [
                    styles.filtersButton,
                    activeFilterCount > 0 && styles.filtersButtonActive,
                    pressed && styles.filterPressed,
                  ]}>
                  <Feather
                    name="sliders"
                    size={13}
                    color={activeFilterCount > 0 ? AfterhoursTheme.textDark : AfterhoursTheme.lime}
                  />
                  <Text
                    style={[
                      styles.filtersButtonText,
                      activeFilterCount > 0 && styles.filtersButtonTextActive,
                    ]}>
                    FILTERS
                  </Text>
                  {activeFilterCount > 0 ? (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{activeFilterCount}</Text>
                    </View>
                  ) : null}
                </Pressable>

                {activeFilterItems.map((item) => (
                  <View key={item.key} style={styles.filterPill}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.accessibilityLabel}
                      onPress={() => setFiltersVisible(true)}
                      style={styles.filterPillMain}>
                      <Feather name={item.icon} size={12} color={AfterhoursTheme.lime} />
                      <Text style={styles.filterPillText}>{item.label}</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={item.clearLabel}
                      hitSlop={6}
                      onPress={item.onClear}
                      style={styles.filterPillClear}>
                      <Feather name="x" size={12} color={AfterhoursTheme.lime} />
                    </Pressable>
                  </View>
                ))}

                {activeFilterCount > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reset all filters"
                    onPress={() => setFilters(DEFAULT_EXPLORE_FILTERS)}
                    style={({ pressed }) => [styles.clearAllButton, pressed && styles.filterPressed]}>
                    <Text style={styles.clearAllText}>CLEAR ALL</Text>
                  </Pressable>
                ) : null}
              </ScrollView>

              {searchVisible ? (
                <View style={styles.searchRow}>
                  <Feather name="search" size={16} color={AfterhoursTheme.lime} />
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    autoFocus
                    placeholder="Artist, venue, or genre"
                    placeholderTextColor={AfterhoursTheme.textMuted}
                    returnKeyType="search"
                    style={styles.searchInput}
                    accessibilityLabel="Search events"
                  />
                  {searchQuery ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear event search"
                      hitSlop={8}
                      onPress={() => setSearchQuery('')}>
                      <Feather name="x" size={17} color={AfterhoursTheme.textSecondary} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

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
        <ExploreFiltersModal
          visible={filtersVisible}
          filters={filters}
          onClose={() => setFiltersVisible(false)}
          onApply={setFilters}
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 16,
    paddingHorizontal: 14,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.lime,
    backgroundColor: AfterhoursTheme.surface,
  },
  searchInput: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 13,
    fontWeight: '700',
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
