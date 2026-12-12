import React, { useRef, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { getProfilePointRank } from '@/lib/profile-ranks'

type ProfileRankCardProps =
  | { pointsSpent: number; display?: 'full' | 'compact'; embedded?: boolean }
  | { display: 'business' }

export function ProfileRankCard(props: ProfileRankCardProps) {
  if (props.display === 'business') {
    return (
      <View style={[styles.badge, styles.businessBadge]}>
        <Text style={[styles.badgeText, styles.businessBadgeText]}>Business Account</Text>
      </View>
    )
  }

  const rank = getProfilePointRank(props.pointsSpent)
  if (props.display === 'compact') return <CompactRankBadge rank={rank} />

  const progressPercent = Math.round(rank.progress * 100)

  return (
    <View
      style={[styles.card, props.embedded && styles.cardEmbedded]}
      accessibilityLabel={`${rank.name}, ${rank.totalPointsSpent.toLocaleString('en-US')} points spent`}>
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: rank.badgeBackground }]}>
          <Text style={[styles.badgeText, { color: rank.badgeColor }]}>{rank.name}</Text>
        </View>
        <Text style={[styles.totalPoints, { color: rank.badgeColor }]}>
          {rank.totalPointsSpent.toLocaleString('en-US')} PTS
        </Text>
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityLabel={`${rank.name} rank progress`}
        accessibilityValue={{ min: 0, max: 100, now: progressPercent }}
        style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${progressPercent}%`, backgroundColor: rank.badgeColor },
          ]}
        />
      </View>

      <View style={styles.footer}>
        <Text style={styles.range}>{rank.range}</Text>
        <Text style={[styles.nextRank, { color: rank.badgeColor }]}>
          {rank.pointsToNextRank === null
            ? 'TOP RANK'
            : `${rank.pointsToNextRank.toLocaleString('en-US')} PTS TO NEXT`}
        </Text>
      </View>
    </View>
  )
}

function CompactRankBadge({ rank }: { rank: ReturnType<typeof getProfilePointRank> }) {
  const [rangeVisible, setRangeVisible] = useState(false)
  const [bubblePosition, setBubblePosition] = useState({ left: 8, top: 8 })
  const anchorRef = useRef<React.ElementRef<typeof View> | null>(null)
  const { width: screenWidth } = useWindowDimensions()

  const showRange = () => {
    anchorRef.current?.measureInWindow((x, y, width, height) => {
      const bubbleWidth = 128
      setBubblePosition({
        left: Math.max(8, Math.min(x + width / 2 - bubbleWidth / 2, screenWidth - bubbleWidth - 8)),
        top: y + height + 8,
      })
      setRangeVisible(true)
    })
  }

  return (
    <>
      <View ref={anchorRef} collapsable={false} style={styles.compactContainer}>
        <Pressable
          onPress={showRange}
          accessibilityRole="button"
          accessibilityLabel={`${rank.name}. Tap to see the points range.`}
          style={[styles.badge, { backgroundColor: rank.badgeBackground }]}>
          <Text style={[styles.badgeText, { color: rank.badgeColor }]}>{rank.name}</Text>
        </Pressable>
      </View>
      <Modal
        transparent
        visible={rangeVisible}
        animationType="fade"
        onRequestClose={() => setRangeVisible(false)}
        statusBarTranslucent>
        <View style={styles.modalLayer}>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityLabel="Dismiss points range"
            onPress={() => setRangeVisible(false)}
          />
          <View pointerEvents="none" style={[styles.rangeBubble, bubblePosition]}>
            <View style={styles.rangeBubbleTail} />
            <Text style={styles.rangeBubbleText}>{rank.range}</Text>
          </View>
        </View>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.3)',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  cardEmbedded: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  totalPoints: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 7,
    overflow: 'hidden',
    marginTop: 13,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.border,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 8,
  },
  range: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '700' },
  nextRank: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  compactContainer: {
    position: 'relative',
    alignSelf: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  businessBadge: {
    backgroundColor: '#001629',
  },
  businessBadgeText: { color: '#2196F3' },
  modalLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
  },
  rangeBubble: {
    position: 'absolute',
    width: 128,
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#333333',
    backgroundColor: '#1A1A1A',
  },
  rangeBubbleTail: {
    position: 'absolute',
    top: -4,
    left: '50%',
    marginLeft: -4,
    width: 9,
    height: 9,
    borderLeftWidth: 1,
    borderTopWidth: 1,
    borderColor: '#333333',
    backgroundColor: '#1A1A1A',
    transform: [{ rotate: '45deg' }],
  },
  rangeBubbleText: {
    color: '#E5E5E5',
    fontSize: 11,
    fontWeight: '700',
  },
})
