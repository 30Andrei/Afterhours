import { Feather } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { haptics } from '@/lib/haptics'
import { supabase } from '@/lib/supabase'

type Period = 'week' | 'month'
type Metric = 'votes' | 'points'

type DayStat = { day: string; votes: number; points: number }

type VoteStats = {
  days: DayStat[]
  unique_voters: number
  previous_votes: number
  previous_points: number
  all_time_votes: number
  all_time_points: number
}

const CHART_HEIGHT = 160

function parseDay(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function formatDay(day: string) {
  return parseDay(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function axisLabel(day: string, period: Period) {
  const date = parseDay(day)
  return period === 'week'
    ? date.toLocaleDateString('en-US', { weekday: 'narrow' })
    : String(date.getDate())
}

function Toggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <View style={styles.toggle}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value}
            onPress={() => {
              if (active) return
              haptics.selection()
              onChange(option.value)
            }}
            style={[styles.toggleItem, active && styles.toggleItemActive]}>
            <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{option.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export default function EventAnalyticsScreen() {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>()
  const eventId = Array.isArray(id) ? id[0] : id
  const { isBusiness, isLoading: authLoading } = useAuth()

  const [period, setPeriod] = useState<Period>('week')
  const [metric, setMetric] = useState<Metric>('votes')
  const [stats, setStats] = useState<Partial<Record<Period, VoteStats>>>({})
  const [title, setTitle] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)

  const load = useCallback(
    async (target: Period, reset = false) => {
      if (!eventId) return
      setError(null)
      const { data, error: rpcError } = await supabase.rpc('get_event_vote_stats', {
        p_event_id: eventId,
        p_period: target,
      })
      if (rpcError) {
        setError(rpcError.message)
        return
      }
      setStats((current) => ({ ...(reset ? {} : current), [target]: data as VoteStats }))
    },
    [eventId]
  )

  useEffect(() => {
    if (!eventId || !isBusiness) return
    void supabase
      .from('events')
      .select('artist_name, venue_name')
      .eq('id', eventId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setTitle(`${data.artist_name} · ${data.venue_name}`)
      })
  }, [eventId, isBusiness])

  // Fetch each period once; switching metric reuses the same data.
  useEffect(() => {
    if (!isBusiness || stats[period]) return
    setLoading(true)
    void load(period).finally(() => setLoading(false))
  }, [isBusiness, period, stats, load])

  useEffect(() => {
    setSelectedIndex(null)
  }, [period])

  const handleRefresh = async () => {
    setRefreshing(true)
    await load(period, true)
    setRefreshing(false)
  }

  const current = stats[period]

  const summary = useMemo(() => {
    if (!current) return null
    const values = current.days.map((d) => d[metric])
    const total = values.reduce((sum, v) => sum + v, 0)
    const previous = metric === 'votes' ? current.previous_votes : current.previous_points
    const change =
      previous > 0 ? Math.round(((total - previous) / previous) * 100) : total > 0 ? null : 0
    const max = Math.max(0, ...values)
    const peakIndex = max > 0 ? values.indexOf(max) : -1
    return {
      values,
      total,
      change,
      max,
      average: values.length ? total / values.length : 0,
      peakDay: peakIndex >= 0 ? current.days[peakIndex].day : null,
      allTime: metric === 'votes' ? current.all_time_votes : current.all_time_points,
    }
  }, [current, metric])

  const unit = metric === 'votes' ? 'votes' : 'pts'
  const periodLabel = period === 'week' ? 'last 7 days' : 'last 30 days'
  const activeIndex =
    selectedIndex ?? (current && current.days.length ? current.days.length - 1 : null)

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="light" />
      <View style={styles.topBar}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backButton}
          hitSlop={8}>
          <Feather name="arrow-left" size={18} color={AfterhoursTheme.textPrimary} />
          <Text style={styles.backText}>BACK</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          isBusiness ? (
            <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          ) : undefined
        }>
        <Text style={styles.heading}>EVENT ANALYTICS</Text>
        {title ? <Text style={styles.subheading} numberOfLines={1}>{title}</Text> : null}

        {authLoading ? (
          <ActivityIndicator color={AfterhoursTheme.lime} style={styles.state} />
        ) : !isBusiness ? (
          <Text style={styles.stateText}>Analytics are available for business accounts only.</Text>
        ) : (
          <>
            <View style={styles.controls}>
              <Toggle
                options={[
                  { value: 'week', label: 'Week' },
                  { value: 'month', label: 'Month' },
                ]}
                value={period}
                onChange={setPeriod}
              />
              <Toggle
                options={[
                  { value: 'votes', label: 'Votes' },
                  { value: 'points', label: 'Points' },
                ]}
                value={metric}
                onChange={setMetric}
              />
            </View>

            {error ? (
              <Text style={[styles.stateText, styles.error]}>{error}</Text>
            ) : loading || !current || !summary ? (
              <ActivityIndicator color={AfterhoursTheme.lime} style={styles.state} />
            ) : (
              <>
                <View style={styles.totalBlock}>
                  <Text style={styles.totalValue}>
                    {summary.total.toLocaleString('en-US')}
                    <Text style={styles.totalUnit}> {unit}</Text>
                  </Text>
                  <Text style={styles.totalCaption}>
                    {periodLabel}
                    {summary.change === null ? (
                      <Text style={styles.up}>  · new activity</Text>
                    ) : summary.change !== 0 ? (
                      <Text style={summary.change > 0 ? styles.up : styles.down}>
                        {'  · '}
                        {summary.change > 0 ? '▲' : '▼'} {Math.abs(summary.change)}% vs previous{' '}
                        {period}
                      </Text>
                    ) : (
                      <Text>  · same as previous {period}</Text>
                    )}
                  </Text>
                </View>

                <View style={styles.chartCard}>
                  <Text style={styles.chartReadout}>
                    {activeIndex !== null
                      ? `${formatDay(current.days[activeIndex].day)} · ${summary.values[
                          activeIndex
                        ].toLocaleString('en-US')} ${unit}`
                      : ''}
                  </Text>
                  <View style={styles.chart}>
                    {summary.values.map((value, index) => {
                      const height =
                        summary.max > 0 ? Math.max(2, (value / summary.max) * CHART_HEIGHT) : 2
                      const active = index === activeIndex
                      return (
                        <Pressable
                          key={current.days[index].day}
                          onPress={() => {
                            haptics.selection()
                            setSelectedIndex(index)
                          }}
                          style={styles.barSlot}>
                          <View
                            style={[
                              styles.bar,
                              { height },
                              value === 0 && styles.barEmpty,
                              active && styles.barActive,
                            ]}
                          />
                        </Pressable>
                      )
                    })}
                  </View>
                  <View style={styles.axis}>
                    {current.days.map((d, index) => {
                      const show =
                        period === 'week' || index % 5 === 0 || index === current.days.length - 1
                      return (
                        <View key={d.day} style={styles.axisCell}>
                          {show ? (
                            <Text style={styles.axisText} numberOfLines={1}>
                              {axisLabel(d.day, period)}
                            </Text>
                          ) : null}
                        </View>
                      )
                    })}
                  </View>
                  {summary.max === 0 ? (
                    <Text style={styles.emptyText}>No {metric} in the {periodLabel}.</Text>
                  ) : null}
                </View>

                <View style={styles.statsGrid}>
                  <Stat label="DAILY AVERAGE" value={summary.average.toFixed(1)} />
                  <Stat
                    label="BEST DAY"
                    value={summary.peakDay ? formatDay(summary.peakDay) : '—'}
                  />
                  <Stat label="UNIQUE VOTERS" value={current.unique_voters.toLocaleString('en-US')} />
                  <Stat
                    label={`ALL-TIME ${metric.toUpperCase()}`}
                    value={summary.allTime.toLocaleString('en-US')}
                  />
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: AfterhoursTheme.bg },
  topBar: { paddingHorizontal: 20, paddingVertical: 12 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start' },
  backText: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '800', letterSpacing: 0.7 },
  content: { paddingHorizontal: 20, paddingBottom: 40, width: '100%', maxWidth: 440, alignSelf: 'center' },
  heading: { color: AfterhoursTheme.textPrimary, fontSize: 22, fontWeight: '900', letterSpacing: 0.5 },
  subheading: { color: AfterhoursTheme.lime, fontSize: 13, fontWeight: '800', marginTop: 4 },
  controls: { flexDirection: 'row', gap: 10, marginTop: 20 },
  toggle: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 999,
    padding: 3,
  },
  toggleItem: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  toggleItemActive: { backgroundColor: AfterhoursTheme.lime },
  toggleText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '800' },
  toggleTextActive: { color: AfterhoursTheme.textDark },
  state: { marginTop: 48 },
  stateText: { color: AfterhoursTheme.textSecondary, textAlign: 'center', marginTop: 48, lineHeight: 20 },
  error: { color: '#FF8888' },
  totalBlock: { marginTop: 24 },
  totalValue: { color: AfterhoursTheme.textPrimary, fontSize: 40, fontWeight: '900' },
  totalUnit: { color: AfterhoursTheme.textSecondary, fontSize: 16, fontWeight: '800' },
  totalCaption: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '600', marginTop: 2 },
  up: { color: AfterhoursTheme.lime, fontWeight: '800' },
  down: { color: '#FF8888', fontWeight: '800' },
  chartCard: {
    marginTop: 18,
    padding: 14,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 16,
  },
  chartReadout: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '800', minHeight: 16 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: CHART_HEIGHT, marginTop: 12 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: 1.5 },
  bar: { width: '100%', borderRadius: 3, backgroundColor: 'rgba(212, 255, 0, 0.45)' },
  barEmpty: { backgroundColor: AfterhoursTheme.border },
  barActive: { backgroundColor: AfterhoursTheme.lime },
  axis: { flexDirection: 'row', marginTop: 6 },
  axisCell: { flex: 1, alignItems: 'center', overflow: 'visible', height: 12 },
  // Wider than its cell on purpose: labels are sparse, so they can overflow without overlapping.
  axisText: { width: 24, textAlign: 'center', color: AfterhoursTheme.textMuted, fontSize: 9, fontWeight: '700' },
  emptyText: { color: AfterhoursTheme.textMuted, fontSize: 11, textAlign: 'center', marginTop: 10 },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  stat: {
    width: '48%',
    flexGrow: 1,
    padding: 12,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 14,
    gap: 4,
  },
  statLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  statValue: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900' },
})
