import { useCallback, useEffect, useId, useMemo, useState } from 'react'

import { distanceInKilometers, EVENT_SEARCH_RADIUS_KM, type MapCoordinate } from '@/lib/events'
import { supabase } from '@/lib/supabase'

let nextNotificationsChannelId = 0

export type NotificationType = 'event_created' | 'event_points'

export type NotificationEvent = {
  id: string
  artist_name: string
  venue_name: string
  latitude: number
  longitude: number
}

export type NotificationRecord = {
  id: string
  recipient_id: string
  type: NotificationType
  event_id: string
  actor_id: string | null
  points: number | null
  created_at: string
  read_at: string | null
  event: NotificationEvent | null
}

type NotificationRow = Omit<NotificationRecord, 'event'>

export async function fetchNotifications(userId: string): Promise<NotificationRecord[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw error

  const rows = (data ?? []) as NotificationRow[]
  const eventIds = [...new Set(rows.map((row) => row.event_id))]
  if (eventIds.length === 0) return []

  const { data: eventData, error: eventError } = await supabase
    .from('events')
    .select('id, artist_name, venue_name, latitude, longitude')
    .in('id', eventIds)

  if (eventError) throw eventError

  const eventsById = new Map(
    ((eventData ?? []) as NotificationEvent[]).map((event) => [event.id, event])
  )

  return rows.map((row) => ({
    ...row,
    event: eventsById.get(row.event_id) ?? null,
  }))
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('recipient_id', userId)

  if (error) throw error
}

export async function markNotificationsRead(userId: string, notificationIds: string[]) {
  if (notificationIds.length === 0) return

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .in('id', notificationIds)
    .eq('recipient_id', userId)

  if (error) throw error
}

export function useNotifications(userId: string | null, coordinate: MapCoordinate | null) {
  const instanceId = useId().replace(/:/g, '')
  const [notifications, setNotifications] = useState<NotificationRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!userId) {
      setNotifications([])
      setLoading(false)
      setError(null)
      return
    }

    setLoading(true)
    try {
      setNotifications(await fetchNotifications(userId))
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load notifications.')
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!userId) return
    const channelId = ++nextNotificationsChannelId

    const channel = supabase
      .channel(`notifications-${userId}-${instanceId}-${channelId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          void load()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [instanceId, load, userId])

  const visibleNotifications = useMemo(
    () =>
      notifications.filter((notification) => {
        if (notification.type === 'event_points') return true
        if (!coordinate || !notification.event) return false

        return (
          distanceInKilometers(coordinate, {
            latitude: notification.event.latitude,
            longitude: notification.event.longitude,
          }) <= EVENT_SEARCH_RADIUS_KM
        )
      }),
    [coordinate, notifications]
  )

  const markRead = useCallback(
    async (notificationId: string) => {
      if (!userId) return

      const readAt = new Date().toISOString()
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === notificationId
            ? { ...notification, read_at: readAt }
            : notification
        )
      )

      try {
        await markNotificationRead(userId, notificationId)
        setError(null)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not mark notification read.')
        await load()
      }
    },
    [load, userId]
  )

  const markAllRead = useCallback(async () => {
    if (!userId) return

    const unreadIds = visibleNotifications
      .filter((notification) => notification.read_at === null)
      .map((notification) => notification.id)
    if (unreadIds.length === 0) return

    const readAt = new Date().toISOString()
    setNotifications((current) =>
      current.map((notification) =>
        unreadIds.includes(notification.id) ? { ...notification, read_at: readAt } : notification
      )
    )

    try {
      await markNotificationsRead(userId, unreadIds)
      setError(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not mark notifications read.')
      await load()
    }
  }, [load, userId, visibleNotifications])

  const unreadCount = visibleNotifications.filter(
    (notification) => notification.read_at === null
  ).length

  return {
    notifications: visibleNotifications,
    unreadCount,
    loading,
    error,
    reload: load,
    markRead,
    markAllRead,
  }
}
