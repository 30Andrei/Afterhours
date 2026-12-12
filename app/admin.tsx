import { Feather } from '@expo/vector-icons'
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AdminPointsSheet } from '@/components/admin/AdminPointsSheet'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { SocialAvatar } from '@/components/social/SocialAvatar'
import { AfterhoursTheme } from '@/constants/Colors'
import {
  adminDeleteEvent,
  adminErrorMessage,
  dismissEventReports,
  fetchBusinessRequests,
  fetchReportedEvents,
  reportReasonLabel,
  reviewBusiness,
  searchUsersAsAdmin,
  type AdminUser,
  type BusinessRequest,
  type BusinessStatus,
  type ReportedEvent,
} from '@/lib/admin'
import { useAuth } from '@/lib/auth-context'
import {
  fetchClaimDropRequests,
  reviewClaimDrop,
  type ClaimDropRequest,
  type DropStatus,
} from '@/lib/hosting'
import { haptics } from '@/lib/haptics'

type Section = 'reports' | 'business' | 'drops' | 'users'

const SECTIONS: { key: Section; label: string; icon: React.ComponentProps<typeof Feather>['name'] }[] = [
  { key: 'reports', label: 'REPORTS', icon: 'flag' },
  { key: 'business', label: 'BUSINESS', icon: 'briefcase' },
  { key: 'drops', label: 'DROPS', icon: 'log-out' },
  { key: 'users', label: 'USERS', icon: 'users' },
]

function formatDate(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

type PendingConfirm =
  | { kind: 'delete'; event: ReportedEvent }
  | { kind: 'dismiss'; event: ReportedEvent }
  | { kind: 'review'; request: BusinessRequest; approve: boolean }
  | { kind: 'drop'; request: ClaimDropRequest; approve: boolean }


export default function AdminScreen() {
  const { session, isAdmin, isLoading: authLoading, refreshProfile } = useAuth()
  const params = useLocalSearchParams<{ notice?: string }>()
  const [section, setSection] = useState<Section>('reports')
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(
    typeof params.notice === 'string' && params.notice ? { text: params.notice } : null
  )

  const [reports, setReports] = useState<ReportedEvent[]>([])
  const [reportsLoading, setReportsLoading] = useState(false)

  const [businessFilter, setBusinessFilter] = useState<BusinessStatus>('pending')
  const [dropFilter, setDropFilter] = useState<DropStatus>('pending')
  const [dropRequests, setDropRequests] = useState<ClaimDropRequest[]>([])
  const [dropsLoading, setDropsLoading] = useState(false)
  const [pendingDropCount, setPendingDropCount] = useState(0)
  const [requests, setRequests] = useState<BusinessRequest[]>([])
  const [pendingCount, setPendingCount] = useState<number | null>(null)
  const [requestsLoading, setRequestsLoading] = useState(false)

  const [query, setQuery] = useState('')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [usersLoading, setUsersLoading] = useState(false)
  const [pointsTarget, setPointsTarget] = useState<AdminUser | null>(null)

  const [refreshing, setRefreshing] = useState(false)
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const usersRequestId = useRef(0)

  const showNotice = useCallback((text: string, error = false) => {
    setNotice({ text, error })
    if (error) haptics.error()
  }, [])

  const loadReports = useCallback(async () => {
    setReportsLoading(true)
    try {
      setReports(await fetchReportedEvents())
    } catch (caught) {
      showNotice(adminErrorMessage(caught, 'Could not load reports.'), true)
    } finally {
      setReportsLoading(false)
    }
  }, [showNotice])

  const loadRequests = useCallback(
    async (status: BusinessStatus) => {
      setRequestsLoading(true)
      try {
        const rows = await fetchBusinessRequests(status)
        setRequests(rows)
        if (status === 'pending') setPendingCount(rows.length)
      } catch (caught) {
        showNotice(adminErrorMessage(caught, 'Could not load business requests.'), true)
      } finally {
        setRequestsLoading(false)
      }
    },
    [showNotice]
  )

  const loadPendingCount = useCallback(async () => {
    try {
      setPendingCount((await fetchBusinessRequests('pending')).length)
    } catch {
      // The list itself reports errors; the badge just stays hidden.
    }
    try {
      setPendingDropCount((await fetchClaimDropRequests('pending')).length)
    } catch {
      setPendingDropCount(0)
    }
  }, [])

  const loadDropRequests = useCallback(
    async (status: DropStatus) => {
      setDropsLoading(true)
      try {
        const rows = await fetchClaimDropRequests(status)
        setDropRequests(rows)
        if (status === 'pending') setPendingDropCount(rows.length)
      } catch (caught) {
        showNotice(adminErrorMessage(caught, 'Could not load drop requests.'), true)
      } finally {
        setDropsLoading(false)
      }
    },
    [showNotice]
  )

  const loadUsers = useCallback(
    async (text: string) => {
      const currentId = ++usersRequestId.current
      setUsersLoading(true)
      try {
        const rows = await searchUsersAsAdmin(text)
        if (currentId === usersRequestId.current) setUsers(rows)
      } catch (caught) {
        if (currentId === usersRequestId.current) {
          showNotice(adminErrorMessage(caught, 'Could not search users.'), true)
        }
      } finally {
        if (currentId === usersRequestId.current) setUsersLoading(false)
      }
    },
    [showNotice]
  )

  // Initial load + whenever the screen regains focus (e.g. after deleting from an event page).
  useFocusEffect(
    useCallback(() => {
      if (!isAdmin) return
      void loadReports()
      void loadPendingCount()
    }, [isAdmin, loadPendingCount, loadReports])
  )

  useEffect(() => {
    if (!isAdmin || section !== 'business') return
    void loadRequests(businessFilter)
  }, [businessFilter, isAdmin, loadRequests, section])

  useEffect(() => {
    if (!isAdmin || section !== 'drops') return
    void loadDropRequests(dropFilter)
  }, [dropFilter, isAdmin, loadDropRequests, section])

  useEffect(() => {
    if (!isAdmin || section !== 'users') return
    const timer = setTimeout(() => void loadUsers(query), query ? 300 : 0)
    return () => clearTimeout(timer)
  }, [isAdmin, loadUsers, query, section])

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.all([
        refreshProfile().catch(() => undefined),
        section === 'reports'
          ? loadReports()
          : section === 'business'
            ? loadRequests(businessFilter)
            : section === 'drops'
              ? loadDropRequests(dropFilter)
              : loadUsers(query),
        loadPendingCount(),
      ])
    } finally {
      setRefreshing(false)
    }
  }

  const runConfirm = async () => {
    if (!confirm || confirmBusy) return
    setConfirmBusy(true)
    setConfirmError(null)
    try {
      if (confirm.kind === 'delete') {
        const refunded = await adminDeleteEvent(confirm.event.event_id)
        setReports((current) => current.filter((item) => item.event_id !== confirm.event.event_id))
        showNotice(
          refunded > 0
            ? `“${confirm.event.artist_name}” deleted. ${refunded} points refunded.`
            : `“${confirm.event.artist_name}” deleted.`
        )
      } else if (confirm.kind === 'dismiss') {
        await dismissEventReports(confirm.event.event_id)
        setReports((current) => current.filter((item) => item.event_id !== confirm.event.event_id))
        showNotice(`Reports for “${confirm.event.artist_name}” dismissed.`)
      } else if (confirm.kind === 'drop') {
        await reviewClaimDrop(confirm.request.request_id, confirm.approve, '')
        setDropRequests((current) =>
          current.filter((item) => item.request_id !== confirm.request.request_id)
        )
        setPendingDropCount((current) => Math.max(0, current - 1))
        const name = confirm.request.organization_name ?? 'The business'
        showNotice(
          confirm.approve
            ? `${name} no longer hosts “${confirm.request.artist_name}”. It can be claimed again.`
            : `${name} stays the host of “${confirm.request.artist_name}”.`
        )
      } else {
        await reviewBusiness(confirm.request.id, confirm.approve)
        setRequests((current) => current.filter((item) => item.id !== confirm.request.id))
        void loadPendingCount()
        const name = confirm.request.organization_name ?? `@${confirm.request.username}`
        showNotice(confirm.approve ? `${name} is now an approved business.` : `${name} was declined.`)
      }
      haptics.success()
      setConfirm(null)
    } catch (caught) {
      haptics.error()
      setConfirmError(adminErrorMessage(caught, 'Something went wrong.'))
    } finally {
      setConfirmBusy(false)
    }
  }

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile'))}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Go back">
        <Feather name="arrow-left" size={24} color={AfterhoursTheme.textPrimary} />
      </Pressable>
      <View style={styles.headerTitleRow}>
        <Feather name="shield" size={16} color={AfterhoursTheme.lime} />
        <Text style={styles.headerTitle}>ADMIN</Text>
      </View>
      <View style={{ width: 24 }} />
    </View>
  )

  if (authLoading) {
    return (
      <GraffitiBackground>
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          {header}
          <ActivityIndicator style={{ marginTop: 40 }} color={AfterhoursTheme.lime} />
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  if (!session || !isAdmin) {
    return (
      <GraffitiBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safeArea} edges={['top']}>
          {header}
          <View style={styles.empty}>
            <Feather name="lock" size={28} color={AfterhoursTheme.textSecondary} />
            <Text style={styles.emptyTitle}>ADMINS ONLY</Text>
            <Text style={styles.emptyText}>This area is only available to Afterhours admins.</Text>
          </View>
        </SafeAreaView>
      </GraffitiBackground>
    )
  }

  const confirmCopy = (() => {
    if (!confirm) return null
    if (confirm.kind === 'delete') {
      return {
        icon: 'trash-2' as const,
        title: 'Delete this event?',
        message: `“${confirm.event.artist_name}” will be removed for everyone and invested points are refunded. This cannot be undone.`,
        confirmLabel: 'DELETE EVENT',
        destructive: true,
      }
    }
    if (confirm.kind === 'dismiss') {
      return {
        icon: 'check-circle' as const,
        title: 'Dismiss reports?',
        message: `The event stays online and its ${confirm.event.report_count} report${confirm.event.report_count === 1 ? '' : 's'} are cleared.`,
        confirmLabel: 'DISMISS',
        destructive: false,
      }
    }
    if (confirm.kind === 'drop') {
      const host = confirm.request.organization_name ?? 'This business'
      return confirm.approve
        ? {
            icon: 'log-out' as const,
            title: 'Let them drop it?',
            message: `${host} stops hosting “${confirm.request.artist_name}”. The date and ticket link are removed and other businesses can claim it.`,
            confirmLabel: 'LET THEM DROP',
            destructive: true,
          }
        : {
            icon: 'shield' as const,
            title: 'Keep them as host?',
            message: `${host} stays responsible for “${confirm.request.artist_name}”.`,
            confirmLabel: 'KEEP HOST',
            destructive: false,
          }
    }
    const name = confirm.request.organization_name ?? `@${confirm.request.username}`
    return confirm.approve
      ? {
          icon: 'check' as const,
          title: 'Approve business?',
          message: `${name} gets access to the business dashboard and organizer tools.`,
          confirmLabel: 'APPROVE',
          destructive: false,
        }
      : {
          icon: 'x-circle' as const,
          title: confirm.request.business_status === 'approved' ? 'Revoke business access?' : 'Decline business?',
          message: `${name} will not have access to business tools. You can approve it later.`,
          confirmLabel: confirm.request.business_status === 'approved' ? 'REVOKE' : 'DECLINE',
          destructive: true,
        }
  })()

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}

        <View style={styles.tabs}>
          {SECTIONS.map((item) => {
            const active = section === item.key
            const badge =
              item.key === 'reports'
                ? reports.length
                : item.key === 'business'
                  ? pendingCount ?? 0
                  : item.key === 'drops'
                    ? pendingDropCount
                    : 0
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  if (active) return
                  haptics.selection()
                  setSection(item.key)
                }}
                style={[styles.tab, active && styles.tabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}>
                <Feather
                  name={item.icon}
                  size={16}
                  color={active ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
                />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
                {badge > 0 ? (
                  <View style={[styles.tabBadge, active && styles.tabBadgeActive]}>
                    <Text style={[styles.tabBadgeText, active && styles.tabBadgeTextActive]}>
                      {badge > 99 ? '99+' : badge}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            )
          })}
        </View>

        {notice ? (
          <Pressable
            onPress={() => setNotice(null)}
            style={[styles.notice, notice.error && styles.noticeError]}>
            <Feather
              name={notice.error ? 'alert-circle' : 'check-circle'}
              size={15}
              color={notice.error ? '#FF8888' : AfterhoursTheme.lime}
            />
            <Text style={[styles.noticeText, notice.error && { color: '#FF8888' }]}>{notice.text}</Text>
            <Feather name="x" size={14} color={AfterhoursTheme.textMuted} />
          </Pressable>
        ) : null}

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}>
          {section === 'reports' ? (
            reportsLoading && reports.length === 0 ? (
              <ActivityIndicator style={{ marginTop: 30 }} color={AfterhoursTheme.lime} />
            ) : reports.length === 0 ? (
              <View style={styles.empty}>
                <Feather name="check-circle" size={28} color={AfterhoursTheme.lime} />
                <Text style={styles.emptyTitle}>NO REPORTS</Text>
                <Text style={styles.emptyText}>Reported events show up here, most reported first.</Text>
              </View>
            ) : (
              reports.map((item, index) => (
                <View key={item.event_id} style={styles.card}>
                  <View style={styles.reportTop}>
                    <View style={[styles.countBadge, index === 0 && styles.countBadgeTop]}>
                      <Text style={styles.countValue}>{item.report_count}</Text>
                      <Text style={styles.countLabel}>
                        {item.report_count === 1 ? 'REPORT' : 'REPORTS'}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {item.artist_name}
                      </Text>
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {item.venue_name} · {formatDate(item.event_at)}
                      </Text>
                      {item.creator_username ? (
                        <Text style={styles.cardMeta}>by @{item.creator_username}</Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.reasonRow}>
                    {Object.entries(item.reasons)
                      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
                      .map(([reason, count]) => (
                        <View key={reason} style={styles.reasonChip}>
                          <Text style={styles.reasonChipText}>
                            {reportReasonLabel(reason)} · {count}
                          </Text>
                        </View>
                      ))}
                  </View>

                  {item.notes.length > 0 ? (
                    <View style={styles.notes}>
                      {item.notes.map((note, noteIndex) => (
                        <Text key={noteIndex} style={styles.note} numberOfLines={3}>
                          “{note}”
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  <Text style={styles.cardFoot}>Last report {formatDate(item.latest_report_at)}</Text>

                  <View style={styles.actions}>
                    <Pressable
                      onPress={() => {
                        haptics.light()
                        router.push({ pathname: '/event/[id]', params: { id: item.event_id } })
                      }}
                      style={[styles.actionButton, styles.actionGhost]}>
                      <Feather name="eye" size={14} color={AfterhoursTheme.textPrimary} />
                      <Text style={styles.actionGhostText}>VIEW</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.light()
                        setConfirmError(null)
                        setConfirm({ kind: 'dismiss', event: item })
                      }}
                      style={[styles.actionButton, styles.actionGhost]}>
                      <Feather name="check" size={14} color={AfterhoursTheme.textPrimary} />
                      <Text style={styles.actionGhostText}>DISMISS</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        haptics.warning()
                        setConfirmError(null)
                        setConfirm({ kind: 'delete', event: item })
                      }}
                      style={[styles.actionButton, styles.actionDanger]}>
                      <Feather name="trash-2" size={14} color="#FFFFFF" />
                      <Text style={styles.actionDangerText}>DELETE</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )
          ) : section === 'business' ? (
            <>
              <View style={styles.filterRow}>
                {(['pending', 'approved', 'rejected'] as const).map((status) => (
                  <Pressable
                    key={status}
                    onPress={() => {
                      haptics.selection()
                      setBusinessFilter(status)
                    }}
                    style={[styles.filterChip, businessFilter === status && styles.filterChipActive]}>
                    <Text
                      style={[
                        styles.filterChipText,
                        businessFilter === status && styles.filterChipTextActive,
                      ]}>
                      {status === 'pending' ? 'WAITING' : status === 'approved' ? 'APPROVED' : 'DECLINED'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {requestsLoading && requests.length === 0 ? (
                <ActivityIndicator style={{ marginTop: 30 }} color={AfterhoursTheme.lime} />
              ) : requests.length === 0 ? (
                <View style={styles.empty}>
                  <Feather name="briefcase" size={28} color={AfterhoursTheme.textSecondary} />
                  <Text style={styles.emptyTitle}>
                    {businessFilter === 'pending' ? 'NO REQUESTS WAITING' : 'NOTHING HERE'}
                  </Text>
                  <Text style={styles.emptyText}>
                    New business sign-ups wait here until an admin approves them.
                  </Text>
                </View>
              ) : (
                requests.map((request) => (
                  <View key={request.id} style={styles.card}>
                    <Pressable
                      onPress={() =>
                        router.push({ pathname: '/profile/[id]', params: { id: request.id } })
                      }
                      style={styles.businessTop}>
                      <View style={styles.businessIcon}>
                        <Feather name="briefcase" size={18} color={AfterhoursTheme.lime} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {request.organization_name ?? 'Unnamed business'}
                        </Text>
                        <Text style={styles.cardMeta} numberOfLines={1}>
                          @{request.username}
                          {request.email ? ` · ${request.email}` : ''}
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={18} color={AfterhoursTheme.textMuted} />
                    </Pressable>

                    {request.activity_cities.length > 0 ? (
                      <View style={styles.reasonRow}>
                        {request.activity_cities.map((city) => (
                          <View key={city} style={styles.cityChip}>
                            <Feather name="map-pin" size={10} color={AfterhoursTheme.textSecondary} />
                            <Text style={styles.reasonChipText}>{city}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    <Text style={styles.cardFoot}>
                      {request.business_status === 'pending'
                        ? `Requested ${formatDate(request.requested_at)}`
                        : `Reviewed ${formatDate(request.reviewed_at)}`}
                    </Text>

                    <View style={styles.actions}>
                      {request.business_status !== 'rejected' ? (
                        <Pressable
                          onPress={() => {
                            haptics.light()
                            setConfirmError(null)
                            setConfirm({ kind: 'review', request, approve: false })
                          }}
                          style={[styles.actionButton, styles.actionGhostDanger]}>
                          <Feather name="x" size={14} color="#FF8888" />
                          <Text style={styles.actionGhostDangerText}>
                            {request.business_status === 'approved' ? 'REVOKE' : 'DECLINE'}
                          </Text>
                        </Pressable>
                      ) : null}
                      {request.business_status !== 'approved' ? (
                        <Pressable
                          onPress={() => {
                            haptics.light()
                            setConfirmError(null)
                            setConfirm({ kind: 'review', request, approve: true })
                          }}
                          style={[styles.actionButton, styles.actionPrimary]}>
                          <Feather name="check" size={14} color={AfterhoursTheme.textDark} />
                          <Text style={styles.actionPrimaryText}>APPROVE</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ))
              )}
            </>
          ) : section === 'drops' ? (
            <>
              <View style={styles.filterRow}>
                {(['pending', 'approved', 'rejected'] as const).map((status) => (
                  <Pressable
                    key={status}
                    onPress={() => {
                      haptics.selection()
                      setDropFilter(status)
                    }}
                    style={[styles.filterChip, dropFilter === status && styles.filterChipActive]}>
                    <Text
                      style={[styles.filterChipText, dropFilter === status && styles.filterChipTextActive]}>
                      {status === 'pending' ? 'WAITING' : status === 'approved' ? 'APPROVED' : 'DECLINED'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {                dropsLoading && dropRequests.length === 0 ? (
                  <ActivityIndicator style={{ marginTop: 30 }} color={AfterhoursTheme.lime} />
                ) : dropRequests.length === 0 ? (
                  <View style={styles.empty}>
                    <Feather name="log-out" size={28} color={AfterhoursTheme.textSecondary} />
                    <Text style={styles.emptyTitle}>
                      {dropFilter === 'pending' ? 'NO DROP REQUESTS' : 'NOTHING HERE'}
                    </Text>
                    <Text style={styles.emptyText}>
                      When a business asks to stop hosting a claimed event, it shows up here.
                    </Text>
                  </View>
                ) : (
                  dropRequests.map((request) => (
                    <View key={request.request_id} style={styles.card}>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/event/[id]', params: { id: request.event_id } })
                        }
                        style={styles.businessTop}>
                        <View style={styles.businessIcon}>
                          <Feather name="log-out" size={18} color="#FF8888" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {request.artist_name}
                          </Text>
                          <Text style={styles.cardMeta} numberOfLines={1}>
                            {request.venue_name} · {formatDate(request.event_at)}
                          </Text>
                          <Text style={styles.cardMeta} numberOfLines={1}>
                            Host: {request.organization_name ?? 'Unknown'}
                            {request.business_username ? ` (@${request.business_username})` : ''}
                          </Text>
                        </View>
                        <Feather name="chevron-right" size={18} color={AfterhoursTheme.textMuted} />
                      </Pressable>
                      <View style={styles.notes}>
                        <Text style={styles.note}>“{request.reason}”</Text>
                      </View>
                      <Text style={styles.cardFoot}>
                        {request.request_status === 'pending'
                          ? `Requested ${formatDate(request.requested_at)}`
                          : `${request.request_status === 'approved' ? 'Approved' : 'Declined'} ${formatDate(request.reviewed_at)}`}
                      </Text>
                      {request.request_status === 'pending' ? (
                      <View style={styles.actions}>
                        <Pressable
                          onPress={() => {
                            haptics.light()
                            setConfirmError(null)
                            setConfirm({ kind: 'drop', request, approve: false })
                          }}
                          style={[styles.actionButton, styles.actionGhost]}>
                          <Feather name="shield" size={14} color={AfterhoursTheme.textPrimary} />
                          <Text style={styles.actionGhostText}>KEEP HOST</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            haptics.warning()
                            setConfirmError(null)
                            setConfirm({ kind: 'drop', request, approve: true })
                          }}
                          style={[styles.actionButton, styles.actionDanger]}>
                          <Feather name="log-out" size={14} color="#FFFFFF" />
                          <Text style={styles.actionDangerText}>LET THEM DROP</Text>
                        </Pressable>
                      </View>
                      ) : null}
                    </View>
                  ))
                )}
            </>
          ) : (
            <>
              <View style={styles.searchBox}>
                <Feather name="search" size={16} color={AfterhoursTheme.textSecondary} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search username, email or business"
                  placeholderTextColor={AfterhoursTheme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.searchInput}
                />
                {usersLoading ? <ActivityIndicator size="small" color={AfterhoursTheme.lime} /> : null}
              </View>

              {users.length === 0 && !usersLoading ? (
                <View style={styles.empty}>
                  <Feather name="users" size={28} color={AfterhoursTheme.textSecondary} />
                  <Text style={styles.emptyTitle}>NO USERS FOUND</Text>
                </View>
              ) : (
                users.map((user) => (
                  <Pressable
                    key={user.id}
                    onPress={() => {
                      haptics.light()
                      setPointsTarget(user)
                    }}
                    style={({ pressed }) => [styles.userRow, pressed && { opacity: 0.8 }]}>
                    <SocialAvatar
                      path={user.avatar_path}
                      size={42}
                      business={user.account_type === 'business'}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.userName} numberOfLines={1}>
                        {user.account_type === 'business' && user.organization_name
                          ? user.organization_name
                          : `@${user.username}`}
                      </Text>
                      <View style={styles.userTags}>
                        {user.is_admin ? <Text style={[styles.tag, styles.tagAdmin]}>ADMIN</Text> : null}
                        {user.account_type === 'business' ? (
                          <Text style={styles.tag}>BUSINESS</Text>
                        ) : null}
                        {user.business_status === 'pending' ? (
                          <Text style={[styles.tag, styles.tagPending]}>PENDING</Text>
                        ) : null}
                        <Text style={styles.userEmail} numberOfLines={1}>
                          {user.email ?? `@${user.username}`}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.userPoints}>
                      <Text style={styles.userPointsValue}>{user.points.toLocaleString('en-US')}</Text>
                      <Text style={styles.userPointsLabel}>PTS</Text>
                    </View>
                    <Pressable
                      onPress={() => router.push({ pathname: '/profile/[id]', params: { id: user.id } })}
                      hitSlop={8}
                      accessibilityLabel="Open profile"
                      style={styles.userProfileButton}>
                      <Feather name="chevron-right" size={18} color={AfterhoursTheme.textMuted} />
                    </Pressable>
                  </Pressable>
                ))
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>

      {confirmCopy ? (
        <ConfirmDialog
          visible={confirm !== null}
          icon={confirmCopy.icon}
          title={confirmCopy.title}
          message={confirmCopy.message}
          confirmLabel={confirmCopy.confirmLabel}
          destructive={confirmCopy.destructive}
          busy={confirmBusy}
          error={confirmError}
          onConfirm={() => void runConfirm()}
          onCancel={() => {
            if (confirmBusy) return
            setConfirm(null)
          }}
        />
      ) : null}

      {pointsTarget ? (
        <AdminPointsSheet
          visible
          profileId={pointsTarget.id}
          displayName={
            pointsTarget.account_type === 'business' && pointsTarget.organization_name
              ? pointsTarget.organization_name
              : `@${pointsTarget.username}`
          }
          currentPoints={pointsTarget.points}
          onClose={() => setPointsTarget(null)}
          onUpdated={(next) => {
            const target = pointsTarget
            setUsers((current) =>
              current.map((item) => (item.id === target.id ? { ...item, points: next } : item))
            )
            showNotice(`@${target.username} now has ${next.toLocaleString('en-US')} points.`)
            if (target.id === session.user.id) void refreshProfile()
          }}
        />
      ) : null}
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  headerTitle: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900', letterSpacing: 1.2 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 12 },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  tabActive: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  tabText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  tabTextActive: { color: AfterhoursTheme.textDark },
  tabBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E5484D',
  },
  tabBadgeActive: { backgroundColor: AfterhoursTheme.textDark },
  tabBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  tabBadgeTextActive: { color: AfterhoursTheme.lime },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(212,255,0,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.3)',
  },
  noticeError: { backgroundColor: 'rgba(255,136,136,0.08)', borderColor: 'rgba(255,136,136,0.35)' },
  noticeText: { flex: 1, color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '700' },
  content: { paddingHorizontal: 20, paddingBottom: 40, gap: 12 },
  card: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    gap: 10,
  },
  reportTop: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  countBadge: {
    width: 64,
    paddingVertical: 8,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,136,136,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,136,136,0.35)',
  },
  countBadgeTop: { backgroundColor: '#E5484D', borderColor: '#E5484D' },
  countValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  countLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  cardTitle: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900' },
  cardMeta: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 2 },
  cardFoot: { color: AfterhoursTheme.textMuted, fontSize: 11 },
  reasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  reasonChipText: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '700' },
  notes: {
    gap: 6,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  note: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontStyle: 'italic' },
  actions: { flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  actionGhost: { borderWidth: 1, borderColor: AfterhoursTheme.border },
  actionGhostText: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  actionGhostDanger: { borderWidth: 1, borderColor: 'rgba(255,136,136,0.5)' },
  actionGhostDangerText: { color: '#FF8888', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  actionDanger: { backgroundColor: '#E5484D' },
  actionDangerText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  actionPrimary: { backgroundColor: AfterhoursTheme.lime },
  actionPrimaryText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    height: 32,
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  filterChipActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212,255,0,0.1)' },
  filterChipText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  filterChipTextActive: { color: AfterhoursTheme.lime },
  businessTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  businessIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,255,0,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.3)',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  searchInput: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 14 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  userName: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '900' },
  userTags: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  tag: {
    color: AfterhoursTheme.lime,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.4)',
    overflow: 'hidden',
  },
  tagAdmin: { color: AfterhoursTheme.textDark, backgroundColor: AfterhoursTheme.lime },
  tagPending: { color: '#FFC94D', borderColor: 'rgba(255,201,77,0.5)' },
  userEmail: { flexShrink: 1, color: AfterhoursTheme.textSecondary, fontSize: 11 },
  userPoints: { alignItems: 'flex-end' },
  userPointsValue: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900' },
  userPointsLabel: { color: AfterhoursTheme.textMuted, fontSize: 9, fontWeight: '900' },
  userProfileButton: { paddingLeft: 2 },
  empty: { alignItems: 'center', paddingVertical: 50, gap: 10, paddingHorizontal: 20 },
  emptyTitle: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '900' },
  emptyText: { color: AfterhoursTheme.textSecondary, fontSize: 12, textAlign: 'center' },
})
