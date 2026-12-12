import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import React, { useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { ProfileRankCard } from '@/components/profile/ProfileRankCard'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { followProfile, unfollowProfile, type FollowListKind } from '@/lib/follows'
import { haptics } from '@/lib/haptics'

/**
 * Follow / Following toggle. Hidden on your own profile and for business accounts
 * (businesses can be followed but don't follow). Signed-out users are sent to sign in.
 */
export function FollowButton({
  profileId,
  following,
  onChange,
  onError,
  compact = false,
}: {
  profileId: string
  following: boolean
  /** Called with the new state once it is saved (and optimistically before). */
  onChange: (following: boolean) => void
  onError?: (message: string) => void
  compact?: boolean
}) {
  const { session, isBusiness } = useAuth()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  const viewerId = session?.user.id ?? null

  if (isBusiness || viewerId === profileId) return null

  const handlePress = async () => {
    if (!viewerId) {
      haptics.light()
      router.push('/(tabs)/profile')
      return
    }
    if (lock.current) return
    lock.current = true
    setBusy(true)
    const next = !following
    if (next) haptics.success()
    else haptics.light()
    onChange(next)
    try {
      if (next) await followProfile(profileId, viewerId)
      else await unfollowProfile(profileId, viewerId)
    } catch (caught) {
      haptics.error()
      onChange(!next)
      onError?.(caught instanceof Error ? caught.message : 'Could not update follow.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: following, busy }}
      accessibilityLabel={following ? 'Following. Tap to unfollow' : 'Follow'}
      disabled={busy}
      onPress={() => void handlePress()}
      style={({ pressed }) => [
        compact ? styles.compact : styles.button,
        following ? styles.following : styles.follow,
        pressed && styles.pressed,
      ]}>
      {busy && compact ? (
        <ActivityIndicator size="small" color={following ? AfterhoursTheme.lime : AfterhoursTheme.textDark} />
      ) : (
        <>
          <Feather
            name={following ? 'user-check' : 'user-plus'}
            size={compact ? 12 : 14}
            color={following ? AfterhoursTheme.lime : AfterhoursTheme.textDark}
          />
          <Text style={[compact ? styles.compactText : styles.text, following ? styles.followingText : styles.followText]}>
            {!viewerId ? 'FOLLOW' : following ? 'FOLLOWING' : 'FOLLOW'}
          </Text>
        </>
      )}
    </Pressable>
  )
}

/** Followers / Following counts. Each opens the matching list. */
export function FollowStats({
  profileId,
  followers,
  following,
  showFollowing = true,
  bare = false,
  pointsSpent,
}: {
  profileId: string
  followers: number | null
  following: number | null
  /** Business accounts don't follow anyone, so their "following" is hidden. */
  showFollowing?: boolean
  /** Drop the box styling, for use inside another card. */
  bare?: boolean
  /** When provided for the logged-in user's own profile, renders ProfileRankCard underneath. */
  pointsSpent?: number
}) {
  const { session, isBusiness } = useAuth()
  const showRank = session?.user.id === profileId && !isBusiness && typeof pointsSpent === 'number'

  const open = (tab: FollowListKind) => {
    haptics.selection()
    router.push({ pathname: '/follows/[id]', params: { id: profileId, tab } })
  }

  return (
    <View style={[styles.statsCard, bare && styles.statsBare]}>
      {/* Inside another card without the rank below, the card's own padding is the bottom gap. */}
      <View style={[styles.statsRow, bare && !showRank && styles.statsRowBareEnd]}>
        <StatItem label="FOLLOWERS" value={followers} onPress={() => open('followers')} />
        {showFollowing ? (
          <>
            <View style={styles.statDivider} />
            <StatItem label="FOLLOWING" value={following} onPress={() => open('following')} />
          </>
        ) : null}
      </View>
      {showRank ? (
        <>
          <View style={styles.rankDivider} />
          <ProfileRankCard pointsSpent={pointsSpent} embedded />
        </>
      ) : null}
    </View>
  )
}

function StatItem({ label, value, onPress }: { label: string; value: number | null; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value ?? 0} ${label.toLowerCase()}`}
      onPress={onPress}
      style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
      <Text style={styles.statValue}>{value === null ? '–' : value.toLocaleString('en-US')}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  button: {
    minHeight: 42,
    minWidth: 150,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
  },
  compact: {
    minHeight: 32,
    minWidth: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  follow: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  following: { backgroundColor: 'transparent', borderColor: 'rgba(212, 255, 0, 0.45)' },
  text: { fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  compactText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  followText: { color: AfterhoursTheme.textDark },
  followingText: { color: AfterhoursTheme.lime },
  statsCard: {
    alignSelf: 'stretch',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    overflow: 'hidden',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  statsRowBareEnd: { paddingBottom: 0, paddingTop: 14 },
  rankDivider: {
    height: 1,
    alignSelf: 'stretch',
    backgroundColor: AfterhoursTheme.border,
  },
  statsBare: { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', paddingVertical: 0 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 2 },
  statValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 19,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
    // letterSpacing also adds space after the last letter; balance it so the label is centered
    paddingLeft: 0.8,
    textAlign: 'center',
  },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: AfterhoursTheme.border },
})
