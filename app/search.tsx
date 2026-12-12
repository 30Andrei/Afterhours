import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import {
  countActiveFilters,
  DEFAULT_EXPLORE_FILTERS,
  ExploreFiltersModal,
  formatFilterStartDate,
  type ExploreFiltersState,
} from '@/components/events/ExploreFiltersModal'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { LogoHeader } from '@/components/LogoHeader'
import { AfterhoursTheme } from '@/constants/Colors'
import type { EventSummary } from '@/lib/events'
import {
  searchBusinesses,
  searchEvents,
  searchPeople,
  type SearchBusinessResult,
  type SearchCategory,
  type SearchPersonResult,
} from '@/lib/search'

type SearchRowItem =
  | { kind: 'events'; data: EventSummary }
  | { kind: 'people'; data: SearchPersonResult }
  | { kind: 'businesses'; data: SearchBusinessResult }

const CATEGORY_TABS: {
  key: SearchCategory
  label: string
  placeholder: string
  trendingTitle: string
  emptyLabel: string
}[] = [
  {
    key: 'events',
    label: 'Events',
    placeholder: 'Search events, artists, venues...',
    trendingTitle: 'TRENDING EVENTS',
    emptyLabel: 'No events found.',
  },
  {
    key: 'people',
    label: 'People',
    placeholder: 'Search people by username...',
    trendingTitle: 'POPULAR PEOPLE',
    emptyLabel: 'No people found.',
  },
  {
    key: 'businesses',
    label: 'Businesses',
    placeholder: 'Search businesses or venues...',
    trendingTitle: 'POPULAR BUSINESSES',
    emptyLabel: 'No businesses found.',
  },
]

function formatEventSubtitle(event: EventSummary) {
  const date = new Date(event.event_at)
  const dateLabel = Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const parts = [event.venue_name, event.genre.toUpperCase() || null, dateLabel || null].filter(Boolean)
  return parts.join(' · ')
}

export default function SearchScreen() {
  const [category, setCategory] = useState<SearchCategory>('events')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchRowItem[]>([])
  const [filters, setFilters] = useState<ExploreFiltersState>(DEFAULT_EXPLORE_FILTERS)
  const [filtersVisible, setFiltersVisible] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const [inputFocused, setInputFocused] = useState(false)

  // Opening animation: the bar grows into place first, then the rest cascades in below it.
  const barAnim = useRef(new Animated.Value(0)).current
  const titleAnim = useRef(new Animated.Value(0)).current
  const tabsAnim = useRef(new Animated.Value(0)).current
  const listAnim = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const useNativeDriver = Platform.OS !== 'web'
    const rise = (value: Animated.Value) =>
      Animated.timing(value, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      })

    const animation = Animated.parallel([
      Animated.spring(barAnim, {
        toValue: 1,
        damping: 16,
        stiffness: 170,
        mass: 0.9,
        useNativeDriver,
      }),
      Animated.stagger(70, [rise(titleAnim), rise(tabsAnim), rise(listAnim)]),
    ])
    animation.start()

    // Focus after the bar has settled, so the keyboard doesn't fight the screen transition.
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 280)
    return () => {
      animation.stop()
      clearTimeout(focusTimer)
    }
  }, [barAnim, listAnim, tabsAnim, titleAnim])

  const riseStyle = (value: Animated.Value, distance = 14) => ({
    opacity: value,
    transform: [
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
    ],
  })

  const barStyle = {
    opacity: barAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
    transform: [
      { translateY: barAnim.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) },
      { scaleX: barAnim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
    ],
  }

  const activeTab = CATEGORY_TABS.find((tab) => tab.key === category) ?? CATEGORY_TABS[0]
  const activeFilterCount = countActiveFilters(filters)

  const displayedResults = useMemo(() => {
    if (category !== 'events' || activeFilterCount === 0) return results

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

    return results.filter((item) => {
      if (item.kind !== 'events') return true
      const event = item.data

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
  }, [activeFilterCount, category, filters, results])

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

  const runSearch = useCallback(async (targetCategory: SearchCategory, searchText: string) => {
    const currentRequestId = ++requestId.current
    setLoading(true)
    setError(null)

    try {
      let nextResults: SearchRowItem[] = []
      if (targetCategory === 'events') {
        const events = await searchEvents(searchText)
        nextResults = events.map((data) => ({ kind: 'events', data }))
      } else if (targetCategory === 'people') {
        const people = await searchPeople(searchText)
        nextResults = people.map((data) => ({ kind: 'people', data }))
      } else {
        const businesses = await searchBusinesses(searchText)
        nextResults = businesses.map((data) => ({ kind: 'businesses', data }))
      }

      if (currentRequestId === requestId.current) {
        setResults(nextResults)
      }
    } catch (caught) {
      if (currentRequestId !== requestId.current) return
      console.error('[SearchScreen] Search failed:', caught)
      setError(caught instanceof Error ? caught.message : 'Could not complete search.')
      setResults([])
    } finally {
      if (currentRequestId === requestId.current) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    const delay = query.trim() ? 250 : 0
    const timer = setTimeout(() => {
      void runSearch(category, query)
    }, delay)

    return () => {
      clearTimeout(timer)
    }
  }, [category, query, runSearch])

  useEffect(() => {
    return () => {
      requestId.current += 1
    }
  }, [])

  const handleSelectCategory = (nextCategory: SearchCategory) => {
    if (nextCategory === category) return
    setResults([])
    setCategory(nextCategory)
  }

  const handlePressItem = (item: SearchRowItem) => {
    if (item.kind === 'events') {
      router.push({ pathname: '/event/[id]', params: { id: item.data.id } })
      return
    }
    router.push({ pathname: '/profile/[id]', params: { id: item.data.id } })
  }

  const renderResultItem = ({ item }: { item: SearchRowItem }) => {
    let title = ''
    let subtitle = ''
    let imageUrl: string | null = null
    let fallbackIcon: 'music' | 'users' | 'map-pin' = 'music'

    if (item.kind === 'events') {
      title = item.data.artist_name
      subtitle = formatEventSubtitle(item.data)
      imageUrl = item.data.artist_image_url || null
      fallbackIcon = 'music'
    } else if (item.kind === 'people') {
      title = `@${item.data.username}`
      subtitle = `${item.data.points} pts`
      imageUrl = item.data.avatar_url
      fallbackIcon = 'users'
    } else {
      title = item.data.organization_name?.trim() || item.data.username
      subtitle =
        item.data.activity_cities.length > 0
          ? item.data.activity_cities.join(', ')
          : `@${item.data.username}`
      imageUrl = item.data.avatar_url
      fallbackIcon = 'map-pin'
    }

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={() => handlePressItem(item)}
        style={({ pressed }) => [styles.resultRow, pressed && styles.resultRowPressed]}>
        <View style={styles.thumbBox}>
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.thumbImage} />
          ) : (
            <Feather name={fallbackIcon} size={20} color={AfterhoursTheme.lime} />
          )}
        </View>

        <View style={styles.resultText}>
          <Text numberOfLines={1} style={styles.resultTitle}>
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={styles.resultSubtitle}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <Feather name="arrow-up-right" size={18} color={AfterhoursTheme.textSecondary} />
      </Pressable>
    )
  }

  const sectionLabel = query.trim() ? 'RESULTS' : activeTab.trendingTitle

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <LogoHeader />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close search"
            hitSlop={10}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.closeButton, pressed && styles.closeButtonPressed]}>
            <Feather name="x" size={20} color={AfterhoursTheme.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.headerBlock}>
          <Animated.Text style={[styles.screenTitle, riseStyle(titleAnim, 10)]}>SEARCH</Animated.Text>

          <Animated.View
            style={[styles.searchBar, inputFocused && styles.searchBarFocused, barStyle]}>
            <Feather name="search" size={19} color={AfterhoursTheme.lime} />
            <TextInput
              ref={inputRef}
              value={query}
              onChangeText={setQuery}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder={activeTab.placeholder}
              placeholderTextColor={AfterhoursTheme.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={styles.searchInput}
            />
            {query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                hitSlop={8}
                onPress={() => setQuery('')}>
                <Feather name="x" size={17} color={AfterhoursTheme.textSecondary} />
              </Pressable>
            ) : null}
          </Animated.View>

          <Animated.View style={riseStyle(tabsAnim)}>
          <View style={styles.tabsRow}>
            {CATEGORY_TABS.map((tab) => {
              const isActive = tab.key === category
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => handleSelectCategory(tab.key)}
                  style={({ pressed }) => [
                    styles.tabPill,
                    isActive && styles.tabPillActive,
                    pressed && !isActive && styles.tabPillPressed,
                  ]}>
                  <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          {category === 'events' ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterBarContent}
              style={styles.filterBar}>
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
                <View key={item.key} style={styles.activeFilterChip}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.accessibilityLabel}
                    onPress={() => setFiltersVisible(true)}
                    style={({ pressed }) => [
                      styles.activeFilterBody,
                      pressed && styles.filterPressed,
                    ]}>
                    <Feather name={item.icon} size={12} color={AfterhoursTheme.lime} />
                    <Text style={styles.activeFilterText}>{item.label}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={item.clearLabel}
                    hitSlop={8}
                    onPress={item.onClear}
                    style={({ pressed }) => [
                      styles.clearFilterButton,
                      pressed && styles.filterPressed,
                    ]}>
                    <Feather name="x" size={12} color={AfterhoursTheme.textSecondary} />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          ) : null}
          </Animated.View>
        </View>

        <Animated.View style={[styles.resultsArea, riseStyle(listAnim, 20)]}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{sectionLabel}</Text>
          {!loading &&
          !error &&
          (query.trim().length > 0 || (category === 'events' && activeFilterCount > 0)) ? (
            <Text style={styles.sectionCount}>{displayedResults.length}</Text>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={AfterhoursTheme.lime} />
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Text style={styles.stateText}>{error}</Text>
            <Pressable onPress={() => void runSearch(category, query)}>
              <Text style={styles.retryText}>TAP TO RETRY</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            data={displayedResults}
            keyExtractor={(item) => `${item.kind}-${item.data.id}`}
            renderItem={renderResultItem}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListEmptyComponent={
              <View style={styles.centerState}>
                <Text style={styles.stateText}>{activeTab.emptyLabel}</Text>
              </View>
            }
          />
        )}
        </Animated.View>
        {category === 'events' ? (
          <ExploreFiltersModal
            visible={filtersVisible}
            filters={filters}
            onClose={() => setFiltersVisible(false)}
            onApply={setFilters}
          />
        ) : null}
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  closeButtonPressed: {
    opacity: 0.75,
  },
  headerBlock: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  screenTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginBottom: 16,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  searchBarFocused: {
    borderColor: AfterhoursTheme.lime,
  },
  searchInput: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '600',
    paddingVertical: 10,
  },
  resultsArea: {
    flex: 1,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  tabPill: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  tabPillActive: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  tabPillPressed: {
    opacity: 0.8,
  },
  tabLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },
  tabLabelActive: {
    color: AfterhoursTheme.textDark,
    fontWeight: '800',
  },
  filterBar: {
    marginTop: 12,
  },
  filterBarContent: {
    gap: 8,
    alignItems: 'center',
  },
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
  filterPressed: {
    opacity: 0.75,
  },
  filtersButtonText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  filtersButtonTextActive: {
    color: AfterhoursTheme.textDark,
  },
  countBadge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.textDark,
  },
  countBadgeText: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
  },
  activeFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    gap: 6,
  },
  activeFilterBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  activeFilterText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  clearFilterButton: {
    padding: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 22,
    marginBottom: 10,
  },
  sectionTitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  sectionCount: {
    color: AfterhoursTheme.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    flexGrow: 1,
  },
  separator: {
    height: 10,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  resultRowPressed: {
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderColor: AfterhoursTheme.lime,
  },
  thumbBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  resultText: {
    flex: 1,
    gap: 2,
  },
  resultTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  resultSubtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    gap: 10,
  },
  stateText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  retryText: {
    color: AfterhoursTheme.lime,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
})
