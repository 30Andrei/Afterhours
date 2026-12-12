import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { SocialAvatar } from '@/components/social/SocialAvatar'
import { AfterhoursTheme } from '@/constants/Colors'
import {
  fetchFriendsGoing,
  socialDisplayName,
  useFriendsGoingCount,
  type SocialProfile,
} from '@/lib/follows'
import { haptics } from '@/lib/haptics'

type SheetTarget = { eventId: string; eventName: string }

const FriendsGoingContext = createContext<((target: SheetTarget) => void) | null>(null)

export function friendsGoingLabel(count: number) {
  return `${count} ${count === 1 ? 'friend' : 'friends'} going`
}

/** Hosts the single "friends going" sheet that any card or page can open. */
export function FriendsGoingProvider({ children }: { children: React.ReactNode }) {
  const [target, setTarget] = useState<SheetTarget | null>(null)
  const open = useCallback((next: SheetTarget) => {
    haptics.light()
    setTarget(next)
  }, [])

  return (
    <FriendsGoingContext.Provider value={open}>
      {children}
      <FriendsGoingSheet target={target} onClosed={() => setTarget(null)} />
    </FriendsGoingContext.Provider>
  )
}

export function useOpenFriendsGoing() {
  const open = useContext(FriendsGoingContext)
  if (!open) throw new Error('useOpenFriendsGoing must be used inside FriendsGoingProvider')
  return open
}

type BadgeVariant = 'row' | 'pill' | 'card'

/**
 * "3 friends going" line. Renders nothing until at least one person the user follows
 * is going. Tapping opens the list of who.
 *  - row:  inline meta row, for list cards
 *  - pill: dark floating pill, for the hero carousel artwork
 *  - card: full-width tappable row, for the event details page
 */
export function FriendsGoingBadge({
  eventId,
  eventName,
  variant = 'row',
  style,
}: {
  eventId: string
  eventName: string
  variant?: BadgeVariant
  style?: StyleProp<ViewStyle>
}) {
  const count = useFriendsGoingCount(eventId)
  const open = useOpenFriendsGoing()
  if (count < 1) return null

  const label = friendsGoingLabel(count)
  const onPress = () => open({ eventId, eventName })
  const a11y = {
    accessibilityRole: 'button' as const,
    accessibilityLabel: `${label}. See who`,
    hitSlop: 6,
  }

  if (variant === 'pill') {
    return (
      <Pressable {...a11y} onPress={onPress} style={({ pressed }) => [styles.pill, pressed && styles.pressed, style]}>
        <Feather name="users" size={12} color={AfterhoursTheme.lime} />
        <Text style={styles.pillText}>{label.toUpperCase()}</Text>
      </Pressable>
    )
  }

  if (variant === 'card') {
    return (
      <Pressable {...a11y} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}>
        <View style={styles.cardIcon}>
          <Feather name="users" size={15} color={AfterhoursTheme.lime} />
        </View>
        <View style={styles.cardText}>
          <Text style={styles.cardLabel}>FRIENDS GOING</Text>
          <Text style={styles.cardValue}>{label}</Text>
        </View>
        <Text style={styles.cardLink}>SEE WHO</Text>
        <Feather name="chevron-right" size={16} color={AfterhoursTheme.lime} />
      </Pressable>
    )
  }

  return (
    <Pressable {...a11y} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}>
      <Feather name="users" size={13} color={AfterhoursTheme.lime} />
      <Text style={styles.rowText} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

const SHEET_OFFSET = 600

function FriendsGoingSheet({ target, onClosed }: { target: SheetTarget | null; onClosed: () => void }) {
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState<SheetTarget | null>(null)
  const [friends, setFriends] = useState<SocialProfile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sheetY = useRef(new Animated.Value(SHEET_OFFSET)).current
  const backdrop = useRef(new Animated.Value(0)).current
  const closing = useRef(false)

  const load = useCallback(async (eventId: string) => {
    setLoading(true)
    setError(null)
    try {
      setFriends(await fetchFriendsGoing(eventId))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load who is going.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!target) return
    closing.current = false
    setShown(target)
    setFriends([])
    setMounted(true)
    void load(target.eventId)
    sheetY.setValue(SHEET_OFFSET)
    backdrop.setValue(0)
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(sheetY, { toValue: 0, damping: 22, stiffness: 220, useNativeDriver: true }),
    ]).start()
  }, [target, backdrop, load, sheetY])

  const close = useCallback(
    (after?: () => void) => {
      if (closing.current) return
      closing.current = true
      Animated.parallel([
        Animated.timing(backdrop, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(sheetY, {
          toValue: SHEET_OFFSET,
          duration: 240,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(() => {
        setMounted(false)
        onClosed()
        after?.()
      })
    },
    [backdrop, onClosed, sheetY]
  )

  if (!mounted || !shown) return null

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY: sheetY }] },
          ]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.eyebrow}>FRIENDS GOING</Text>
              <Text style={styles.title} numberOfLines={1}>
                {shown.eventName}
              </Text>
            </View>
            <Pressable onPress={() => close()} style={styles.closeButton} hitSlop={10} accessibilityLabel="Close">
              <Feather name="x" size={18} color={AfterhoursTheme.textPrimary} />
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator color={AfterhoursTheme.lime} style={styles.state} />
          ) : error ? (
            <View style={styles.state}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void load(shown.eventId)}>
                <Text style={styles.retry}>TRY AGAIN</Text>
              </Pressable>
            </View>
          ) : friends.length === 0 ? (
            <Text style={[styles.empty, styles.state]}>
              Nobody you follow is going yet.
            </Text>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
              {friends.map((friend) => (
                <Pressable
                  key={friend.id}
                  onPress={() => {
                    haptics.light()
                    close(() =>
                      router.push({ pathname: '/profile/[id]', params: { id: friend.id } })
                    )
                  }}
                  style={({ pressed }) => [styles.person, pressed && styles.personPressed]}>
                  <SocialAvatar
                    path={friend.avatar_path}
                    size={42}
                    business={friend.account_type === 'business'}
                  />
                  <View style={styles.personText}>
                    <Text style={styles.personName} numberOfLines={1}>
                      {socialDisplayName(friend)}
                    </Text>
                    {friend.account_type === 'business' ? (
                      <Text style={styles.personMeta} numberOfLines={1}>
                        @{friend.username}
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.goingTag}>
                    <Feather name="check" size={11} color={AfterhoursTheme.textDark} />
                    <Text style={styles.goingTagText}>GOING</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  // row
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start' },
  rowText: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '800' },
  // pill
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10, 10, 10, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillText: { color: AfterhoursTheme.textPrimary, fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  // card
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.25)',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardIcon: { width: 30, alignItems: 'center' },
  cardText: { flex: 1, gap: 2 },
  cardLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  cardValue: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '700' },
  cardLink: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  // sheet
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '75%',
    alignSelf: 'center',
    backgroundColor: AfterhoursTheme.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: AfterhoursTheme.border,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#3A3A3D',
    marginBottom: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  headerText: { flex: 1, gap: 2 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 17, fontWeight: '900', textTransform: 'uppercase' },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  state: { paddingVertical: 34, alignItems: 'center', gap: 10 },
  empty: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center' },
  errorText: { color: '#FF8888', fontSize: 12, textAlign: 'center' },
  retry: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900' },
  list: { flexGrow: 0 },
  listContent: { paddingBottom: 6 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 14,
  },
  personPressed: { backgroundColor: AfterhoursTheme.surfaceElevated },
  personText: { flex: 1, gap: 2 },
  personName: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  personMeta: { color: AfterhoursTheme.textSecondary, fontSize: 12 },
  goingTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  goingTagText: { color: AfterhoursTheme.textDark, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
})
