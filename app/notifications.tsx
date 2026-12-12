import { Feather } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { SocialAvatar } from '@/components/social/SocialAvatar'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { socialDisplayName } from '@/lib/follows'
import { useUserLocation } from '@/hooks/useUserLocation'
import { useNotifications, type NotificationRecord } from '@/lib/notifications'
import { haptics } from '@/lib/haptics'

function formatNotificationDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

const SOCIAL_COPY = {
  new_follower: { action: ' started following you', badge: 'user-plus' },
  following_created_event: { action: ' created an event', badge: 'plus' },
  following_going: { action: ' is going to', badge: 'check' },
} as const

function NotificationCard({
  notification,
  onPress,
}: {
  notification: NotificationRecord
  onPress: () => void
}) {
  const eventName = notification.event?.artist_name ?? 'an event'
  const venueName = notification.event?.venue_name
  const date = formatNotificationDate(notification.created_at)
  const social =
    notification.type === 'new_follower' ||
    notification.type === 'following_created_event' ||
    notification.type === 'following_going'
      ? SOCIAL_COPY[notification.type]
      : null
  const isPoints = notification.type === 'event_points'
  const isDropApproved = notification.type === 'drop_approved'
  const isDropRejected = notification.type === 'drop_rejected'
  const isBusinessThreshold = notification.type === 'business_threshold_reached'
  const isHappening = notification.type === 'event_happening'
  const isExpired = notification.type === 'event_expired'
  const actorName = notification.actor ? socialDisplayName(notification.actor) : 'Someone'

  let detail: string
  if (notification.type === 'new_follower') {
    detail = `Tap to see their profile · ${date}`
  } else if (social) {
    detail = venueName ? `${venueName} · ${date}` : date
  } else if (isDropApproved) {
    detail = `An admin approved your request · ${date}`
  } else if (isDropRejected) {
    detail = `An admin declined your request · ${date}`
  } else if (isHappening) {
    detail = `A venue is hosting it · ${date}`
  } else if (isExpired) {
    detail = `No venue claimed it in 30 days · ${date}`
  } else if (isPoints) {
    detail = eventName
  } else {
    detail = venueName ? `${venueName} · ${date}` : date
  }

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.notificationCard,
        notification.read_at === null && styles.unreadCard,
        pressed && styles.pressed,
      ]}>
      {social ? (
        <View>
          <SocialAvatar
            path={notification.actor?.avatar_path ?? null}
            business={notification.actor?.account_type === 'business'}
            size={48}
          />
          <View style={styles.followBadge}>
            <Feather name={social.badge} size={10} color={AfterhoursTheme.textDark} />
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.icon,
            isDropApproved && styles.iconDropApproved,
            isDropRejected && styles.iconDropRejected,
            isExpired && styles.iconExpired,
          ]}>
          <Feather
            name={
              isDropApproved
               
                ? 'log-out'
               
                : isDropRejected
                 
                  ? 'shield'
                  : isBusinessThreshold
                    ? 'trending-up'
                   
                  : isHappening
                    ? 'zap'
                    : isExpired
                      ? 'rotate-ccw'
                      : isPoints
                     
                        ? 'award'
                     
                        : 'map-pin'
            }
            size={18}
            color={AfterhoursTheme.textDark}
          />
        </View>
      )}
      <View style={styles.notificationCopy}>
        {social ? (
          <Text style={styles.followTitle}>
            <Text style={styles.followName}>{actorName}</Text>
            {social.action}
            {notification.type === 'following_going' ? (
              <Text style={styles.followEvent}>{` ${eventName}`}</Text>
            ) : null}
          </Text>
        ) : (
          <Text style={styles.notificationTitle}>
            {isDropApproved
              ? `Drop approved: you’re no longer hosting ${eventName}`
              : isDropRejected
                ? `Drop declined: you’re still hosting ${eventName}`
                : isBusinessThreshold
                  ? `${eventName} reached ${notification.points ?? 50}+ interested people`
                  : isHappening
                  ? `It’s happening: ${eventName}`
                  : isExpired
                    ? `${notification.points ?? 0} points back from ${eventName}`
                    : isPoints
                        ? `${notification.points ?? 0} points added to your event`
                        : `New event near you: ${eventName}`}
          </Text>
        )}
        {notification.type === 'following_created_event' ? (
          <Text style={styles.followEventLine}>{eventName}</Text>
        ) : null}
        <Text style={styles.notificationDetail}>{detail}</Text>
      </View>
      {notification.read_at === null ? <View style={styles.unreadDot} /> : null}
    </Pressable>
  )
}

export default function NotificationsScreen() {
  const { session } = useAuth()
  const { coordinate, isLoading: locationLoading, permissionDenied, refreshLocation } =
    useUserLocation()
  const {
    notifications,
    loading,
    error,
    reload,
    markRead,
    markAllRead,
  } = useNotifications(session?.user.id ?? null, coordinate)
  const [refreshing, setRefreshing] = useState(false)

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload])
  )

  const handleRefresh = useCallback(async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await reload()
    } finally {
      setRefreshing(false)
    }
  }, [refreshing, reload])

  const handleNotificationPress = (notification: NotificationRecord) => {
    haptics.light()
    void markRead(notification.id)
    if (notification.type === 'new_follower') {
      if (notification.actor_id) {
        router.push({ pathname: '/profile/[id]', params: { id: notification.actor_id } })
      }
      return
    }
    if (!notification.event_id) return
    router.push({
      pathname: '/event/[id]',
      params: { id: notification.event_id },
    })
  }

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Feather name="arrow-left" size={24} color={AfterhoursTheme.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>NOTIFICATIONS</Text>
          <Pressable
            onPress={() => {
              haptics.success()
              void markAllRead()
            }}
            disabled={notifications.every((notification) => notification.read_at !== null)}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications read">
            <Text
              style={[
                styles.markAll,
                notifications.every((notification) => notification.read_at !== null) &&
                  styles.disabled,
              ]}>
              MARK ALL
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }>
          {!session ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>SIGN IN TO SEE NOTIFICATIONS</Text>
              <Pressable onPress={() => router.push('/(tabs)/profile')}>
                <Text style={styles.link}>OPEN PROFILE</Text>
              </Pressable>
            </View>
          ) : loading && notifications.length === 0 ? (
            <ActivityIndicator size="large" color={AfterhoursTheme.lime} />
          ) : (
            <>
              {error ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorTitle}>NOTIFICATIONS UNAVAILABLE</Text>
                  <Text style={styles.emptyDetail}>{error}</Text>
                </View>
              ) : null}

              {permissionDenied || (!locationLoading && !coordinate) ? (
                <Pressable
                  onPress={() => void refreshLocation()}
                  style={styles.locationNotice}>
                  <Text style={styles.locationNoticeText}>
                    Allow location access to see events created near you.
                  </Text>
                  <Text style={styles.link}>ENABLE LOCATION</Text>
                </Pressable>
              ) : null}

              {!error && notifications.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>NO NOTIFICATIONS YET</Text>
                  <Text style={styles.emptyDetail}>
                    New events near you, points on your events, new followers and what the people you follow are up to will appear here.
                  </Text>
                </View>
              ) : !error ? (
                notifications.map((notification) => (
                  <NotificationCard
                    key={notification.id}
                    notification={notification}
                    onPress={() => handleNotificationPress(notification)}
                  />
                ))
              ) : null}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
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
    paddingBottom: 16,
  },
  headerTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  markAll: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
  },
  disabled: { opacity: 0.45 },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 30,
    gap: 12,
  },
  notificationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  unreadCard: {
    borderColor: 'rgba(190,255,0,0.35)',
  },
  pressed: { opacity: 0.75 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDropApproved: { backgroundColor: '#FFC94D' },
  iconDropRejected: { backgroundColor: '#FF8888' },
  iconExpired: { backgroundColor: AfterhoursTheme.textSecondary },
  notificationCopy: { flex: 1 },
  followBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    borderWidth: 2,
    borderColor: '#0A0A0A',
  },
  followTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
  },
  followName: { color: AfterhoursTheme.lime, fontWeight: '900' },
  followEvent: { fontWeight: '900' },
  followEventLine: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '900',
    marginTop: 2,
  },
  notificationTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 13,
    fontWeight: '900',
  },
  notificationDetail: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    marginTop: 4,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: AfterhoursTheme.lime,
  },
  locationNotice: {
    padding: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(190,255,0,0.08)',
    gap: 8,
  },
  locationNoticeText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
  },
  link: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 50,
    gap: 10,
  },
  emptyTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },
  emptyDetail: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  errorTitle: {
    color: '#FF6B6B',
    fontSize: 14,
    fontWeight: '900',
  },
  errorBanner: {
    padding: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,107,107,0.08)',
    gap: 6,
  },
})
