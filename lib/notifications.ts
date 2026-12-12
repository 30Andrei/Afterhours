import { useCallback, useEffect, useId, useMemo, useState } from 'react'

import { distanceInKilometers, EVENT_SEARCH_RADIUS_KM, type MapCoordinate } from '@/lib/events'
import { supabase } from '@/lib/supabase'

let nextNotificationsChannelId = 0

export type NotificationType =
  | 'event_created'
  | 'event_points'
  | 'new_follower'
  | 'following_created_event'
  | 'following_going'
  | 'drop_approved'
  | 'drop_rejected'
  /** A venue claimed an event you opted in to. */
  | 'event_happening'
  /** An event you backed expired unclaimed; `points` is the 25% refund. */
  | 'event_expired'
  | 'business_threshold_reached'

/** Notifications about someone you follow (or who follows you); the actor is shown. */
const SOCIAL_TYPES: ReadonlySet<NotificationType> = new Set([
  'new_follower',
  'following_created_event',
  'following_going',
])

export function isSocialNotification(type: NotificationType) {
  return SOCIAL_TYPES.has(type)
}

export type NotificationEvent = {
  id: string
  artist_name: string
  venue_name: string
  latitude: number
  longitude: number
}

export type NotificationActor = {
  id: string
  username: string
  avatar_path: string | null
  account_type: 'user' | 'business' | null
  organization_name: string | null
}

export type NotificationRecord = {
  id: string
  recipient_id: string
  type: NotificationType
  /** Null for follower notifications. */
  event_id: string | null
  actor_id: string | null
  points: number | null
  created_at: string
  read_at: string | null
  event: NotificationEvent | null
  /** Who followed you, or the followed person who created / joined the event. */
  actor: NotificationActor | null
}

type NotificationRow = Omit<NotificationRecord, 'event' | 'actor'>

export async function fetchNotifications(userId: string): Promise<NotificationRecord[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) throw error

  const rows = (data ?? []) as NotificationRow[]
  if (rows.length === 0) return []

  const eventIds = [
    ...new Set(rows.map((row) => row.event_id).filter((id): id is string => id !== null)),
  ]
  const actorIds = [
    ...new Set(
      rows
        .filter((row) => isSocialNotification(row.type))
        .map((row) => row.actor_id)
        .filter((id): id is string => id !== null)
    ),
  ]

  const [eventResult, actorResult] = await Promise.all([
    eventIds.length > 0
      ? supabase
          .from('events')
          .select('id, artist_name, venue_name, latitude, longitude')
          .in('id', eventIds)
      : Promise.resolve({ data: [], error: null }),
    actorIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, username, avatar_path, account_type, organization_name')
          .in('id', actorIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (eventResult.error) throw eventResult.error
  if (actorResult.error) throw actorResult.error

  const eventsById = new Map(
    ((eventResult.data ?? []) as NotificationEvent[]).map((event) => [event.id, event])
  )
  const actorsById = new Map(
    ((actorResult.data ?? []) as NotificationActor[]).map((actor) => [actor.id, actor])
  )

  return rows.map((row) => ({
    ...row,
    event: row.event_id ? eventsById.get(row.event_id) ?? null : null,
    actor: row.actor_id && isSocialNotification(row.type) ? actorsById.get(row.actor_id) ?? null : null,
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
        // Activity from people you follow is always relevant, wherever the event is.
        if (
          notification.type === 'event_points' ||
          notification.type === 'drop_approved' ||
          notification.type === 'drop_rejected' ||
          notification.type === 'business_threshold_reached' ||
          notification.type === 'event_happening' ||
          notification.type === 'event_expired' ||
          isSocialNotification(notification.type)
        ) {
          return true
        }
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
