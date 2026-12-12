import { Feather } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { ClaimEventSheet } from '@/components/business/ClaimEventSheet'
import { DropRequestSheet } from '@/components/business/DropRequestSheet'
import { AfterhoursTheme } from '@/constants/Colors'
import { fetchEventSummariesByIds, type EventSummary } from '@/lib/events'
import { haptics } from '@/lib/haptics'
import {
  describeError,
  fetchMyDropDecisions,
  fetchMyHostedEvents,
  formatHostedDate,
  requestClaimDrop,
  saveClaimDetails,
  updateHostedEvent,
  TICKETS_TBA_LABEL,
  type MyHostedEvent,
} from '@/lib/hosting'

type HostedRow = MyHostedEvent & { event: EventSummary }
type DroppedRow = { request_id: string; event_id: string; reviewed_at: string; name: string }

/** Business dashboard: the events you host, their details and drop requests. */
export function HostedEventsSection({
  refreshKey,
  onCountChange,
  hideHeading = false,
}: {
  refreshKey: number
  /** Number of events currently hosted, e.g. for a tab label. */
  onCountChange?: (count: number) => void
  hideHeading?: boolean
}) {
  const [rows, setRows] = useState<HostedRow[]>([])
  const [dropped, setDropped] = useState<DroppedRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editRow, setEditRow] = useState<HostedRow | null>(null)
  const [dropRow, setDropRow] = useState<HostedRow | null>(null)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const current = ++requestId.current
    setLoading(true)
    try {
      const [hosted, decisions] = await Promise.all([
        fetchMyHostedEvents(),
        fetchMyDropDecisions().catch(() => []),
      ])
      const events = await fetchEventSummariesByIds([
        ...new Set([...hosted.map((row) => row.event_id), ...decisions.map((row) => row.event_id)]),
      ])
      const eventsById = new Map(events.map((event) => [event.id, event]))
      const next = hosted
        .map((row) => {
          const event = eventsById.get(row.event_id)
          return event ? { ...row, event } : null
        })
        .filter((row): row is HostedRow => row !== null)
        // Upcoming first (soonest first), past at the end.
        .sort((a, b) => {
          const aTime = Date.parse(a.hosted_at ?? a.event.event_at)
          const bTime = Date.parse(b.hosted_at ?? b.event.event_at)
          const now = Date.now()
          const aPast = aTime < now
          const bPast = bTime < now
          if (aPast !== bPast) return aPast ? 1 : -1
          return aPast ? bTime - aTime : aTime - bTime
        })
      if (current !== requestId.current) return
      const hostedIds = new Set(next.map((row) => row.event_id))
      setDropped(
        decisions
          // Re-claimed later? Then it's back in the main list.
          .filter((row) => !hostedIds.has(row.event_id))
          .map((row) => ({
            request_id: row.request_id,
            event_id: row.event_id,
            reviewed_at: row.reviewed_at,
            name: eventsById.get(row.event_id)?.artist_name ?? 'Event',
          }))
      )
      setRows(next)
      setError(null)
    } catch (caught) {
      if (current !== requestId.current) return
      setError(describeError(caught, 'Could not load your events.'))
    } finally {
      if (current === requestId.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  useEffect(() => {
    onCountChange?.(rows.length)
  }, [onCountChange, rows.length])

  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load])
  )

  return (
    <View style={styles.section}>
      {!hideHeading ? (
        <View style={styles.headingRow}>
          <Text style={styles.heading}>YOUR EVENTS</Text>
          <Text style={styles.headingCount}>{rows.length}</Text>
        </View>
      ) : null}

      {notice ? (
        <Pressable onPress={() => setNotice(null)} style={styles.notice}>
          <Feather name="check-circle" size={14} color={AfterhoursTheme.lime} />
          <Text style={styles.noticeText}>{notice}</Text>
        </Pressable>
      ) : null}

      {loading && rows.length === 0 ? (
        <ActivityIndicator color={AfterhoursTheme.lime} style={{ marginVertical: 14 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>
          You aren’t hosting anything yet. Claim an event from Find events once it passes your threshold.
        </Text>
      ) : (
        rows.map((row) => {
          const pendingDrop = row.drop_status === 'pending'
          const declinedDrop = row.drop_status === 'rejected'
          const past = Date.parse(row.hosted_at ?? row.event.event_at) < Date.now()
          return (
            <View key={row.event_id} style={[styles.card, pendingDrop && styles.cardPending]}>
              <Pressable
                onPress={() => router.push({ pathname: '/event/[id]', params: { id: row.event_id } })}
                style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {row.event.artist_name}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {row.event.venue_name}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={AfterhoursTheme.textMuted} />
              </Pressable>

              <View style={styles.detailRow}>
                <Feather
                  name={row.hosted_at ? 'calendar' : 'clock'}
                  size={13}
                  color={row.hosted_at ? AfterhoursTheme.lime : '#FFC94D'}
                />
                <Text style={[styles.detailText, !row.hosted_at && styles.tba]}>
                  {formatHostedDate(row.hosted_at)}
                </Text>
              </View>
              <View style={styles.detailRow}>
                <Feather
                  name={row.ticket_url ? 'tag' : 'clock'}
                  size={13}
                  color={row.ticket_url ? AfterhoursTheme.lime : '#FFC94D'}
                />
                <Text style={[styles.detailText, !row.ticket_url && styles.tba]} numberOfLines={1}>
                  {row.ticket_url ?? TICKETS_TBA_LABEL}
                </Text>
              </View>

              {pendingDrop ? (
                <View style={styles.statusPill}>
                  <Feather name="clock" size={12} color="#FFC94D" />
                  <Text style={styles.statusPillText}>DROP REQUEST WAITING FOR AN ADMIN</Text>
                </View>
              ) : declinedDrop ? (
                <View style={[styles.statusPill, styles.statusPillDeclined]}>
                  <Feather name="x-circle" size={12} color="#FF8888" />
                  <Text style={[styles.statusPillText, { color: '#FF8888' }]}>
                    DROP DECLINED{row.drop_admin_note ? ` · ${row.drop_admin_note}` : ''}
                  </Text>
                </View>
              ) : null}

              {!past ? (
                <View style={styles.actions}>
                  <Pressable
                    onPress={() => {
                      haptics.light()
                      setEditRow(row)
                    }}
                    style={({ pressed }) => [styles.actionPrimary, pressed && { opacity: 0.85 }]}>
                    <Feather name="edit-3" size={13} color={AfterhoursTheme.textDark} />
                    <Text style={styles.actionPrimaryText}>
                      {row.hosted_at && row.ticket_url ? 'EDIT DETAILS' : 'ADD DATE & TICKETS'}
                    </Text>
                  </Pressable>
                  {!pendingDrop ? (
                    <Pressable
                      onPress={() => {
                        haptics.light()
                        setDropRow(row)
                      }}
                      style={({ pressed }) => [styles.actionGhost, pressed && { opacity: 0.85 }]}>
                      <Text style={styles.actionGhostText}>CAN’T HOST IT</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </View>
          )
        })
      )}

      {dropped.length > 0 ? (
        <View style={styles.droppedBlock}>
          <Text style={styles.droppedHeading}>DROPPED</Text>
          {dropped.map((row) => (
            <Pressable
              key={row.request_id}
              onPress={() => router.push({ pathname: '/event/[id]', params: { id: row.event_id } })}
              style={styles.droppedRow}>
              <View style={styles.droppedIcon}>
                <Feather name="check" size={13} color={AfterhoursTheme.textDark} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.droppedName} numberOfLines={1}>
                  {row.name}
                </Text>
                <Text style={styles.droppedMeta}>
                  Drop approved
                  {' · '}
                  {new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(
                    new Date(row.reviewed_at)
                  )}
                  {' · you’re no longer hosting'}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      <ClaimEventSheet
        visible={editRow !== null}
        mode="edit"
        eventName={editRow?.event.artist_name ?? ''}
        suggestedDate={editRow?.event.event_at ?? null}
        initialHostedAt={editRow?.hosted_at ?? null}
        initialTicketUrl={editRow?.ticket_url ?? null}
        initialDetails={
          editRow
            ? {
                artistName: editRow.event.artist_name,
                venueName: editRow.event.venue_name,
                latitude: editRow.event.latitude,
                longitude: editRow.event.longitude,
              }
            : null
        }
        onSubmit={async (hostedAt, ticketUrl, details) => {
          if (!editRow) return
          if (details) {
            await updateHostedEvent(editRow.event_id, details, hostedAt, ticketUrl)
            setNotice('Event updated.')
          } else {
            await saveClaimDetails(editRow.event_id, hostedAt, ticketUrl)
            setNotice('Details saved.')
          }
          await load()
        }}
        onClose={() => setEditRow(null)}
      />

      <DropRequestSheet
        visible={dropRow !== null}
        eventName={dropRow?.event.artist_name ?? ''}
        onSubmit={async (reason) => {
          if (!dropRow) return
          await requestClaimDrop(dropRow.event_id, reason)
          setNotice('Request sent. You stay the host until an admin approves it.')
          await load()
        }}
        onClose={() => setDropRow(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: 18, marginBottom: 18, gap: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { color: AfterhoursTheme.textPrimary, fontSize: 15, fontWeight: '900', letterSpacing: 0.8 },
  headingCount: {
    color: AfterhoursTheme.textDark,
    backgroundColor: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    overflow: 'hidden',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(212,255,0,0.08)',
  },
  noticeText: { flex: 1, color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '700' },
  error: { color: '#FF8888', fontSize: 12, fontWeight: '700' },
  empty: { color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 17 },
  card: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    gap: 8,
  },
  cardPending: { borderColor: 'rgba(255,201,77,0.4)' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  cardTitle: { color: AfterhoursTheme.textPrimary, fontSize: 15, fontWeight: '900' },
  cardMeta: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 2 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '700' },
  tba: { color: '#FFC94D', letterSpacing: 0.5 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,201,77,0.1)',
  },
  statusPillDeclined: { backgroundColor: 'rgba(255,136,136,0.1)' },
  statusPillText: { color: '#FFC94D', fontSize: 10, fontWeight: '900', letterSpacing: 0.5, flexShrink: 1 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  droppedBlock: { gap: 8, marginTop: 4 },
  droppedHeading: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  droppedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: AfterhoursTheme.border,
  },
  droppedIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFC94D',
  },
  droppedName: { color: AfterhoursTheme.textSecondary, fontSize: 13, fontWeight: '800' },
  droppedMeta: { color: AfterhoursTheme.textMuted, fontSize: 11, marginTop: 2 },
  actionPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
  },
  actionPrimaryText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  actionGhost: {
    paddingHorizontal: 14,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,136,136,0.45)',
  },
  actionGhostText: { color: '#FF8888', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
})
