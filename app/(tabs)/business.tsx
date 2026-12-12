import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { HostedEventsSection } from '@/components/business/HostedEventsSection'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAllUpcomingEvents } from '@/hooks/usePopularEvents'
import { useAuth } from '@/lib/auth-context'
import { eventMatchesSelectedCities, resolveEventCity } from '@/lib/cities'
import {
  BUSINESS_VOTE_THRESHOLD_MAX,
  BUSINESS_VOTE_THRESHOLD_MIN,
  BUSINESS_VOTE_THRESHOLD_STEP,
  formatEventDate,
  type EventSummary,
} from '@/lib/events'
import { haptics } from '@/lib/haptics'
import { supabase } from '@/lib/supabase'
import { LogoHeader } from "@/components/LogoHeader";

type ThresholdFilter = 'eligible' | 'all'
type DashboardTab = 'find' | 'hosting'

export default function BusinessDashboardScreen() {
  const {
    session,
    profile,
    isBusiness: isBusinessAccount,
    isBusinessPending,
    businessApproval,
    organizationName,
    activityCities,
    businessVoteThreshold,
    isLoading: authLoading,
    refreshProfile,
  } = useAuth()
  // Unapproved business accounts get no dashboard data; they see the waiting state below.
  const isBusiness = isBusinessAccount && !isBusinessPending
  const { events, loading, error, reload } = useAllUpcomingEvents(undefined, isBusiness)

  const [selectedCity, setSelectedCity] = useState<string>('ALL')
  const [thresholdFilter, setThresholdFilter] = useState<ThresholdFilter>('eligible')
  const [refreshing, setRefreshing] = useState(false)
  const [hostedRefreshKey, setHostedRefreshKey] = useState(0)
  const [refreshError, setRefreshError] = useState<string | null>(null)
  const [selectedBusinessThreshold, setSelectedBusinessThreshold] = useState(businessVoteThreshold)
  const [thresholdSaving, setThresholdSaving] = useState(false)
  const [thresholdError, setThresholdError] = useState<string | null>(null)
  const [participantCounts, setParticipantCounts] = useState<Record<string, number>>({})
  const [participantCountsLoading, setParticipantCountsLoading] = useState(false)
  const [participantCountsError, setParticipantCountsError] = useState<string | null>(null)
  const thresholdSaveLock = useRef(false)
  const [tab, setTab] = useState<DashboardTab>('find')
  const [hostedCount, setHostedCount] = useState(0)
  const [thresholdOpen, setThresholdOpen] = useState(false)

  useEffect(() => {
    setSelectedBusinessThreshold(businessVoteThreshold)
  }, [businessVoteThreshold])

  useEffect(() => {
    let active = true
    if (!isBusiness) {
      setParticipantCounts({})
      setParticipantCountsLoading(false)
      setParticipantCountsError(null)
      return () => {
        active = false
      }
    }

    const eventIds = events.map((event) => event.id)
    if (eventIds.length === 0) {
      setParticipantCounts({})
      setParticipantCountsLoading(false)
      setParticipantCountsError(null)
      return () => {
        active = false
      }
    }

    setParticipantCountsLoading(true)
    setParticipantCountsError(null)
    void supabase.rpc('get_event_participant_counts', { p_event_ids: eventIds }).then(
      ({ data, error }) => {
        if (!active) return
        if (error) {
          setParticipantCounts({})
          setParticipantCountsError(error.message)
        } else {
          setParticipantCounts(
            data && typeof data === 'object' && !Array.isArray(data)
              ? (data as Record<string, number>)
              : {}
          )
        }
        setParticipantCountsLoading(false)
      }
    )

    return () => {
      active = false
    }
  }, [events, isBusiness])

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    setRefreshError(null)
    setHostedRefreshKey((current) => current + 1)
    const results = await Promise.allSettled([reload(false), refreshProfile()])
    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failedResult) {
      const message =
        failedResult.reason instanceof Error
          ? failedResult.reason.message
          : 'An unexpected error occurred.'
      console.error('[BusinessDashboardScreen] Could not refresh:', failedResult.reason)
      setRefreshError(`Could not refresh all data: ${message}`)
    }
    setRefreshing(false)
  }

  const activeCityFilterList = useMemo(() => {
    if (selectedCity !== 'ALL' && activityCities.includes(selectedCity)) {
      return [selectedCity]
    }
    return activityCities
  }, [activityCities, selectedCity])

  const eventsInBusinessCities = useMemo(() => {
    if (!isBusiness || activityCities.length === 0) return []
    return events.filter((event) => eventMatchesSelectedCities(event, activityCities))
  }, [activityCities, events, isBusiness])

  const cityScopedEvents = useMemo(() => {
    if (activeCityFilterList.length === 0) return []
    return eventsInBusinessCities.filter((event) =>
      eventMatchesSelectedCities(event, activeCityFilterList)
    )
  }, [activeCityFilterList, eventsInBusinessCities])

  const participantCount = useCallback(
    (eventId: string) => participantCounts[eventId] ?? 0,
    [participantCounts]
  )

  const eligibleEvents = useMemo(
    () =>
      cityScopedEvents.filter(
        (event) => participantCount(event.id) >= selectedBusinessThreshold
      ),
    [cityScopedEvents, participantCount, selectedBusinessThreshold]
  )

  const displayedEvents = useMemo(() => {
    const source = thresholdFilter === 'eligible' ? eligibleEvents : cityScopedEvents
    return [...source].sort(
      (a, b) => participantCount(b.id) - participantCount(a.id)
    )
  }, [cityScopedEvents, eligibleEvents, participantCount, thresholdFilter])

  const totalParticipants = useMemo(
    () => cityScopedEvents.reduce((sum, event) => sum + participantCount(event.id), 0),
    [cityScopedEvents, participantCount]
  )

  const readyByCity = useMemo(() => {
    return activityCities.map((city) => {
      const cityEvents = eventsInBusinessCities.filter((event) =>
        eventMatchesSelectedCities(event, [city])
      )
      const eligibleCount = cityEvents.filter(
        (event) => participantCount(event.id) >= selectedBusinessThreshold
      ).length
      const participantSum = cityEvents.reduce(
        (sum, event) => sum + participantCount(event.id),
        0
      )
      return {
        city,
        totalCount: cityEvents.length,
        eligibleCount,
        participantSum,
      }
    })
  }, [activityCities, eventsInBusinessCities, participantCount, selectedBusinessThreshold])

  const handleSaveBusinessThreshold = useCallback(async (value: number) => {
    if (thresholdSaveLock.current) return
    thresholdSaveLock.current = true
    setThresholdSaving(true)
    setThresholdError(null)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        data: { business_vote_threshold: value },
      })
      if (updateError) throw updateError
    } catch (caught) {
      haptics.error()
      setSelectedBusinessThreshold(businessVoteThreshold)
      setThresholdError(
        caught instanceof Error ? caught.message : 'Could not save the vote threshold.'
      )
    } finally {
      thresholdSaveLock.current = false
      setThresholdSaving(false)
    }
  }, [businessVoteThreshold])

  const openEvent = (eventId: string) => {
    router.push({ pathname: '/event/[id]', params: { id: eventId } })
  }

  if (authLoading) {
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={AfterhoursTheme.lime} />
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  if (session && isBusinessPending) {
    const declined = businessApproval === 'rejected'
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={{marginHorizontal: 20, paddingVertical: 12}}>
            <LogoHeader/>
          </View>
          <View style={styles.centerState}>
            <View style={[styles.lockCircle, { backgroundColor: declined ? '#FF8888' : '#FFC94D' }]}>
              <Feather name={declined ? 'x' : 'clock'} size={24} color={AfterhoursTheme.textDark} />
            </View>
            <Text style={styles.emptyTitle}>{declined ? 'REQUEST DECLINED' : 'WAITING FOR APPROVAL'}</Text>
            <Text style={styles.emptySubtitle}>
              {declined
                ? 'An admin declined this business account, so the dashboard stays locked.'
                : 'Your business account was sent to an Afterhours admin. The dashboard unlocks as soon as it is approved.'}
            </Text>
            <Pressable
              onPress={() => void refreshProfile()}
              style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>CHECK AGAIN</Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  if (!session || !isBusiness) {
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          <View style={{marginHorizontal: 20, paddingVertical: 12}}>
            <LogoHeader/>
          </View>
          <View style={styles.centerState}>
            <View style={styles.lockCircle}>
              <Feather name="briefcase" size={24} color={AfterhoursTheme.textDark} />
            </View>
            <Text style={styles.emptyTitle}>BUSINESS DASHBOARD</Text>
            <Text style={styles.emptySubtitle}>
              This dashboard is for business accounts (organizers and venues) that manage
              events that have passed the vote threshold.
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>
                {session ? 'BACK TO PROFILE' : 'BUSINESS SIGN IN'}
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={{marginHorizontal: 20, paddingVertical: 12}}>
          <LogoHeader/>
        </View>
        <View style={styles.phoneColumn}>
          <FlatList
            data={tab === 'find' ? displayedEvents : []}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listContent}
            alwaysBounceVertical
            refreshControl={
              <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
            }
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            ListHeaderComponent={
              <View style={styles.headerSection}>
                <View style={styles.headerTopRow}>
                  <View style={styles.titleBlock}>
                    <Text style={styles.title}>DASHBOARD</Text>
                    {organizationName ? (
                      <Text style={styles.subtitle} numberOfLines={1}>
                        {organizationName}
                      </Text>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => router.push('/notifications')}
                    accessibilityRole="button"
                    accessibilityLabel="Open notification center"
                    style={({ pressed }) => [
                      styles.notificationButton,
                      pressed && styles.pressed,
                    ]}>
                    <Feather name="bell" size={20} color={AfterhoursTheme.textPrimary} />
                  </Pressable>
                </View>

                <View style={styles.tabTrack}>
                  {(
                    [
                      { key: 'find', label: 'FIND EVENTS', icon: 'search' },
                      {
                        key: 'hosting',
                        label: hostedCount > 0 ? `HOSTING (${hostedCount})` : 'HOSTING',
                        icon: 'speaker',
                      },
                    ] as const
                  ).map((item) => {
                    const active = tab === item.key
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => {
                          if (active) return
                          haptics.selection()
                          setTab(item.key)
                        }}
                        style={[styles.tabButton, active && styles.tabButtonActive]}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}>
                        <Feather
                          name={item.icon}
                          size={14}
                          color={active ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
                        />
                        <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
                      </Pressable>
                    )
                  })}
                </View>

                {refreshError ? (
                  <Text style={styles.refreshError}>{refreshError}</Text>
                ) : null}

                {/* Stays mounted so the HOSTING tab label always has its count. */}
                <View style={tab !== 'hosting' && styles.hidden}>
                  <HostedEventsSection
                    refreshKey={hostedRefreshKey}
                    onCountChange={setHostedCount}
                    hideHeading
                  />
                </View>

                {tab === 'find' ? (
                  <>
                    {participantCountsError ? (
                      <Text style={styles.refreshError}>
                        Could not load participant counts: {participantCountsError}
                      </Text>
                    ) : null}

                    {activityCities.length === 0 ? (
                      <View style={styles.noCitiesCard}>
                        <Text style={styles.noCitiesTitle}>NO CITY SELECTED</Text>
                        <Text style={styles.noCitiesText}>
                          Select the cities where you operate from your profile to see the top
                          events in your area.
                        </Text>
                        <Pressable
                          onPress={() => router.push('/(tabs)/profile')}
                          style={styles.primaryButton}>
                          <Text style={styles.primaryButtonText}>SELECT CITIES</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        <View style={styles.kpiRow}>
                          <View style={[styles.kpiCard, styles.kpiCardHighlight]}>
                            <Text style={styles.kpiLabelHighlight}>READY TO CLAIM</Text>
                            <Text style={styles.kpiValueHighlight}>{eligibleEvents.length}</Text>
                          </View>
                          <View style={styles.kpiCard}>
                            <Text style={styles.kpiLabel}>PEOPLE GOING</Text>
                            <Text style={styles.kpiValue}>{totalParticipants}</Text>
                          </View>
                          <View style={styles.kpiCard}>
                            <Text style={styles.kpiLabel}>EVENTS</Text>
                            <Text style={styles.kpiValue}>{cityScopedEvents.length}</Text>
                          </View>
                        </View>

                        <View style={styles.thresholdCard}>
                          <Pressable
                            onPress={() => {
                              haptics.selection()
                              setThresholdOpen((current) => !current)
                            }}
                            style={styles.thresholdHeader}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: thresholdOpen }}>
                            <View style={styles.thresholdTitleWrap}>
                              <Text style={styles.thresholdTitle}>READY AT</Text>
                              <Text style={styles.thresholdDescription}>
                                People going before you can claim an event
                              </Text>
                            </View>
                            <Text style={styles.thresholdValue}>{selectedBusinessThreshold}</Text>
                            <Feather
                              name={thresholdOpen ? 'chevron-up' : 'sliders'}
                              size={16}
                              color={AfterhoursTheme.lime}
                            />
                          </Pressable>
                          {thresholdOpen ? (
                            <BusinessThresholdSlider
                              value={selectedBusinessThreshold}
                              onValueChange={setSelectedBusinessThreshold}
                              onCommit={handleSaveBusinessThreshold}
                              disabled={thresholdSaving}
                            />
                          ) : null}
                          {thresholdSaving ? (
                            <Text style={styles.thresholdStatus}>Saving...</Text>
                          ) : null}
                          {thresholdError ? (
                            <Text style={styles.thresholdError}>{thresholdError}</Text>
                          ) : null}
                        </View>

                        {activityCities.length > 1 ? (
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.cityChipsRow}>
                            {[
                              { key: 'ALL', label: 'ALL CITIES', ready: eligibleEvents.length },
                              ...readyByCity.map((item) => ({
                                key: item.city,
                                label: item.city,
                                ready: item.eligibleCount,
                              })),
                            ].map((chip) => {
                              const active = selectedCity === chip.key
                              return (
                                <Pressable
                                  key={chip.key}
                                  onPress={() => {
                                    haptics.selection()
                                    setSelectedCity(chip.key)
                                  }}
                                  style={[styles.cityChip, active && styles.cityChipActive]}>
                                  <Text style={[styles.cityChipText, active && styles.cityChipTextActive]}>
                                    {chip.label}
                                  </Text>
                                  {chip.ready > 0 ? (
                                    <View style={[styles.cityChipCount, active && styles.cityChipCountActive]}>
                                      <Text
                                        style={[
                                          styles.cityChipCountText,
                                          active && styles.cityChipCountTextActive,
                                        ]}>
                                        {chip.ready}
                                      </Text>
                                    </View>
                                  ) : null}
                                </Pressable>
                              )
                            })}
                          </ScrollView>
                        ) : null}

                        <View style={styles.filterTrack}>
                          {(
                            [
                              { key: 'eligible', label: `READY (${eligibleEvents.length})` },
                              { key: 'all', label: `ALL (${cityScopedEvents.length})` },
                            ] as const
                          ).map((item) => {
                            const active = thresholdFilter === item.key
                            return (
                              <Pressable
                                key={item.key}
                                onPress={() => {
                                  haptics.selection()
                                  setThresholdFilter(item.key)
                                }}
                                style={[styles.filterButton, active && styles.filterButtonActive]}>
                                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                                  {item.label}
                                </Text>
                              </Pressable>
                            )
                          })}
                        </View>
                      </>
                    )}

                    {loading || participantCountsLoading ? (
                      <View style={styles.stateBox}>
                        <ActivityIndicator color={AfterhoursTheme.lime} />
                      </View>
                    ) : null}

                    {!loading && error ? (
                      <View style={styles.stateBox}>
                        <Text style={styles.stateText}>Could not load events: {error}</Text>
                        <Pressable onPress={() => void reload()}>
                          <Text style={styles.retryText}>RETRY</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              tab === 'find' &&
              !loading &&
              !participantCountsLoading &&
              !error &&
              activityCities.length > 0 ? (
                <View style={styles.stateBox}>
                  <Text style={styles.stateText}>
                    {thresholdFilter === 'eligible'
                      ? `Nothing has reached ${selectedBusinessThreshold} people yet.`
                      : 'There are no upcoming events in your cities yet.'}
                  </Text>
                  {thresholdFilter === 'eligible' && cityScopedEvents.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        haptics.selection()
                        setThresholdFilter('all')
                      }}
                      style={styles.secondaryAction}>
                      <Text style={styles.secondaryActionText}>
                        SEE ALL ({cityScopedEvents.length})
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : undefined
            }
            renderItem={({ item, index }) => (
              <BusinessEventRankCard
                event={item}
                rank={index + 1}
                threshold={selectedBusinessThreshold}
                participantCount={participantCount(item.id)}
                onPress={openEvent}
              />
            )}
          />
        </View>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const SLIDER_THUMB_SIZE = 26

function BusinessThresholdSlider({
  value,
  onValueChange,
  onCommit,
  disabled,
}: {
  value: number
  onValueChange: (value: number) => void
  onCommit: (value: number) => void
  disabled: boolean
}) {
  const trackRef = useRef<React.ComponentRef<typeof View> | null>(null)
  // Track position in window coordinates. Using pageX (not locationX) keeps the value correct
  // when the finger leaves the slider, so dragging past either end simply clamps to min / max.
  const trackFrame = useRef({ left: 0, width: 0 })

  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) trackFrame.current = { left: x, width }
    })
  }, [])

  const valueFromPageX = useCallback((pageX: number) => {
    const { left, width } = trackFrame.current
    if (width === 0) return null
    const ratio = Math.max(0, Math.min(1, (pageX - left) / width))
    const steps = Math.round(
      (ratio * (BUSINESS_VOTE_THRESHOLD_MAX - BUSINESS_VOTE_THRESHOLD_MIN)) /
        BUSINESS_VOTE_THRESHOLD_STEP
    )
    return BUSINESS_VOTE_THRESHOLD_MIN + steps * BUSINESS_VOTE_THRESHOLD_STEP
  }, [])

  const lastTickValue = useRef(value)
  const latestValue = useRef(value)
  latestValue.current = value

  const panResponder = useMemo(() => {
    // Tick on every step the thumb crosses
    const update = (nextValue: number | null) => {
      if (nextValue === null) return
      if (nextValue !== lastTickValue.current) {
        lastTickValue.current = nextValue
        haptics.selection()
      }
      latestValue.current = nextValue
      onValueChange(nextValue)
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      // Keep the drag even when the page scroll or tab swipe wants it
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        measureTrack()
        update(valueFromPageX(event.nativeEvent.pageX))
      },
      onPanResponderMove: (_event, gesture) => {
        update(valueFromPageX(gesture.moveX))
      },
      onPanResponderRelease: () => {
        haptics.light()
        onCommit(latestValue.current)
      },
      onPanResponderTerminate: () => {
        onCommit(latestValue.current)
      },
    })
  }, [disabled, measureTrack, onCommit, onValueChange, valueFromPageX])

  const setDirectly = (nextValue: number) => {
    if (disabled || nextValue === value) return
    haptics.selection()
    lastTickValue.current = nextValue
    onValueChange(nextValue)
    onCommit(nextValue)
  }

  const progress =
    ((value - BUSINESS_VOTE_THRESHOLD_MIN) /
      (BUSINESS_VOTE_THRESHOLD_MAX - BUSINESS_VOTE_THRESHOLD_MIN)) *
    100

  return (
    <View>
      <View
        {...panResponder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel="Minimum participants"
        accessibilityValue={{
          min: BUSINESS_VOTE_THRESHOLD_MIN,
          max: BUSINESS_VOTE_THRESHOLD_MAX,
          now: value,
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const delta =
            event.nativeEvent.actionName === 'increment'
              ? BUSINESS_VOTE_THRESHOLD_STEP
              : -BUSINESS_VOTE_THRESHOLD_STEP
          setDirectly(
            Math.max(BUSINESS_VOTE_THRESHOLD_MIN, Math.min(BUSINESS_VOTE_THRESHOLD_MAX, value + delta))
          )
        }}
        style={[styles.thresholdSlider, disabled && styles.thresholdSliderDisabled]}>
        <View
          ref={trackRef}
          onLayout={measureTrack}
          pointerEvents="none"
          style={styles.sliderTrackArea}>
          <View style={styles.sliderTrack}>
            <View style={[styles.sliderProgress, { width: `${progress}%` }]} />
          </View>
          <View style={[styles.sliderThumb, { left: `${progress}%` }]} />
        </View>
      </View>
      <View style={styles.thresholdRange}>
        <Pressable
          onPress={() => setDirectly(BUSINESS_VOTE_THRESHOLD_MIN)}
          hitSlop={10}
          disabled={disabled}
          style={[styles.rangeChip, value === BUSINESS_VOTE_THRESHOLD_MIN && styles.rangeChipActive]}
          accessibilityRole="button"
          accessibilityLabel={`Set minimum to ${BUSINESS_VOTE_THRESHOLD_MIN}`}>
          <Text
            style={[
              styles.thresholdRangeText,
              value === BUSINESS_VOTE_THRESHOLD_MIN && styles.rangeChipTextActive,
            ]}>
            {BUSINESS_VOTE_THRESHOLD_MIN} PEOPLE
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setDirectly(BUSINESS_VOTE_THRESHOLD_MAX)}
          hitSlop={10}
          disabled={disabled}
          style={[styles.rangeChip, value === BUSINESS_VOTE_THRESHOLD_MAX && styles.rangeChipActive]}
          accessibilityRole="button"
          accessibilityLabel={`Set minimum to ${BUSINESS_VOTE_THRESHOLD_MAX}`}>
          <Text
            style={[
              styles.thresholdRangeText,
              value === BUSINESS_VOTE_THRESHOLD_MAX && styles.rangeChipTextActive,
            ]}>
            {BUSINESS_VOTE_THRESHOLD_MAX} PEOPLE
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

function BusinessEventRankCard({
  event,
  rank,
  threshold,
  participantCount,
  onPress,
}: {
  event: EventSummary
  rank: number
  threshold: number
  participantCount: number
  onPress: (eventId: string) => void
}) {
  const isEligible = participantCount >= threshold
  const progressPercent = Math.min(100, Math.round((participantCount / threshold) * 100))
  const resolvedCity = resolveEventCity(event)

  return (
    <Pressable
      onPress={() => onPress(event.id)}
      style={({ pressed }) => [styles.eventCard, pressed && styles.pressed]}>
      <View style={styles.eventTopRow}>
        <View style={[styles.rankBadge, rank <= 3 && styles.rankBadgeTop]}>
          <Text style={[styles.rankText, rank <= 3 && styles.rankTextTop]}>#{rank}</Text>
        </View>

        <Image source={{ uri: event.artist_image_url }} style={styles.thumb} resizeMode="cover" />

        <View style={styles.eventMain}>
          <View style={styles.eventTitleRow}>
            <Text style={styles.eventArtist} numberOfLines={1}>
              {event.artist_name}
            </Text>
            <View style={[styles.statusPill, isEligible ? styles.statusPillReady : styles.statusPillPending]}>
              <Text
                style={[
                  styles.statusPillText,
                  isEligible ? styles.statusPillTextReady : styles.statusPillTextPending,
                ]}>
                {isEligible
                  ? 'THRESHOLD REACHED'
                  : `${participantCount}/${threshold} PEOPLE`}
              </Text>
            </View>
          </View>

          <Text style={styles.eventMeta} numberOfLines={1}>
            {event.venue_name}
            {resolvedCity ? ` · ${resolvedCity}` : ''}
          </Text>
          <Text style={styles.eventDate} numberOfLines={1}>
            {formatEventDate(event.event_at)}
          </Text>
        </View>
      </View>

      <View style={styles.eventFooter}>
        <View style={{marginBottom: 4}}/>
        <View style={styles.pointsSummaryRow}>
          <Text style={styles.pointsCount}>{participantCount} PARTICIPANTS</Text>
          <View style={styles.openDetailsHint}>
            <Text style={styles.openDetailsText}>DETAILS & ORGANIZE</Text>
            <Feather name="arrow-up-right" size={13} color={AfterhoursTheme.lime} />
          </View>
        </View>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  phoneColumn: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' },
  listContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 28 },
  separator: { height: 12 },
  headerSection: { paddingTop: 14, marginBottom: 14 },
  titleBlock: { flex: 1, marginBottom: 14 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  thresholdCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 14,
    marginBottom: 14,
  },
  thresholdHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  thresholdTitleWrap: { flex: 1, gap: 4 },
  thresholdTitle: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  thresholdDescription: { color: AfterhoursTheme.textSecondary, fontSize: 11, lineHeight: 16 },
  thresholdValue: { color: AfterhoursTheme.lime, fontSize: 24, fontWeight: '900' },
  thresholdSlider: {
    // Tall hit area; the side padding keeps the thumb inside the card at both ends.
    height: 52,
    justifyContent: 'center',
    marginTop: 4,
    paddingHorizontal: SLIDER_THUMB_SIZE / 2,
  },
  thresholdSliderDisabled: { opacity: 0.55 },
  sliderTrackArea: { height: SLIDER_THUMB_SIZE, justifyContent: 'center' },
  sliderTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    overflow: 'hidden',
  },
  sliderProgress: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  sliderThumb: {
    position: 'absolute',
    width: SLIDER_THUMB_SIZE,
    height: SLIDER_THUMB_SIZE,
    marginLeft: -SLIDER_THUMB_SIZE / 2,
    borderRadius: SLIDER_THUMB_SIZE / 2,
    backgroundColor: AfterhoursTheme.lime,
    borderWidth: 4,
    borderColor: AfterhoursTheme.textDark,
  },
  thresholdRange: { flexDirection: 'row', justifyContent: 'space-between' },
  rangeChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  rangeChipActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212,255,0,0.1)' },
  thresholdRangeText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '900' },
  rangeChipTextActive: { color: AfterhoursTheme.lime },
  thresholdStatus: { color: AfterhoursTheme.textSecondary, fontSize: 10, marginTop: 8 },
  thresholdError: { color: '#FF8888', fontSize: 11, lineHeight: 16, marginTop: 8 },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  notificationButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 4,
  },
  subtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  hidden: { display: 'none' },
  tabTrack: {
    flexDirection: 'row',
    gap: 6,
    padding: 4,
    marginBottom: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  tabButton: {
    flex: 1,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
  },
  tabButtonActive: { backgroundColor: AfterhoursTheme.lime },
  tabText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  tabTextActive: { color: AfterhoursTheme.textDark },
  cityChipCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,255,0,0.16)',
  },
  cityChipCountActive: { backgroundColor: AfterhoursTheme.textDark },
  cityChipCountText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900' },
  cityChipCountTextActive: { color: AfterhoursTheme.lime },
  cityChipsRow: { gap: 8, paddingBottom: 12 },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  cityChipActive: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  cityChipText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cityChipTextActive: {
    color: AfterhoursTheme.textDark,
    fontWeight: '900',
  },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  kpiCard: {
    flex: 1,
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 12,
  },
  kpiCardHighlight: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  kpiLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  kpiLabelHighlight: { color: 'rgba(10, 10, 10, 0.72)', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  kpiValue: { color: AfterhoursTheme.textPrimary, fontSize: 22, fontWeight: '900', marginTop: 4 },
  kpiValueHighlight: { color: AfterhoursTheme.textDark, fontSize: 22, fontWeight: '900', marginTop: 4 },
  kpiHint: { color: AfterhoursTheme.textMuted, fontSize: 10, marginTop: 2 },
  kpiHintHighlight: { color: 'rgba(10, 10, 10, 0.68)', fontSize: 10, fontWeight: '700', marginTop: 2 },
  breakdownCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 14,
    marginBottom: 12,
    gap: 8,
  },
  breakdownTitle: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  breakdownCity: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '700' },
  breakdownMeta: { color: AfterhoursTheme.textSecondary, fontSize: 11 },
  filterTrack: {
    flexDirection: 'row',
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 4,
    gap: 4,
  },
  filterButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 999,
  },
  filterButtonActive: { backgroundColor: AfterhoursTheme.lime },
  filterText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  filterTextActive: { color: AfterhoursTheme.textDark, fontWeight: '900' },
  noCitiesCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 18,
    gap: 10,
  },
  noCitiesTitle: { color: AfterhoursTheme.textPrimary, fontSize: 15, fontWeight: '900' },
  noCitiesText: { color: AfterhoursTheme.textSecondary, fontSize: 13, lineHeight: 19 },
  eventCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 13,
    gap: 12,
  },
  pressed: { opacity: 0.85 },
  eventTopRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeTop: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  rankText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900' },
  rankTextTop: { color: AfterhoursTheme.textDark },
  thumb: {
    width: 58,
    height: 70,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  eventMain: { flex: 1, minWidth: 0, gap: 4 },
  eventTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  eventArtist: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusPillReady: { backgroundColor: AfterhoursTheme.lime },
  statusPillPending: {
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
  },
  statusPillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  statusPillTextReady: { color: AfterhoursTheme.textDark },
  statusPillTextPending: { color: AfterhoursTheme.lime },
  eventMeta: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '600' },
  eventDate: { color: AfterhoursTheme.textMuted, fontSize: 11 },
  eventFooter: { gap: 7 },
  progressTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: AfterhoursTheme.lime, borderRadius: 999 },
  pointsSummaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pointsCount: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  openDetailsHint: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  openDetailsText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  stateBox: { paddingVertical: 28, alignItems: 'center', gap: 12 },
  stateText: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  refreshError: {
    color: '#FF8888',
    fontSize: 12,
    marginHorizontal: 20,
    marginBottom: 8,
  },
  retryText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 26 },
  lockCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { color: AfterhoursTheme.textPrimary, fontSize: 21, fontWeight: '900' },
  emptySubtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  primaryButton: {
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  secondaryAction: {
    borderWidth: 1,
    borderColor: AfterhoursTheme.lime,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  secondaryActionText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
})
