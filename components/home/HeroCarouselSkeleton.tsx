import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import {
  CARD_MEDIA_HEIGHT,
  DOTS_MARGIN_TOP,
  LIST_VERTICAL_PADDING,
  PERSPECTIVE,
  SIDE_ROTATION,
  useHeroCarouselLayout,
} from './heroCarouselLayout';

const SKELETON_DOTS = 5;

/** Opacity value that pulses forever while the skeleton is mounted. */
function usePulse() {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return pulse;
}

function Bone({ pulse, style }: { pulse: Animated.Value; style: StyleProp<ViewStyle> }) {
  return <Animated.View style={[styles.bone, style, { opacity: pulse }]} />;
}

function SkeletonCard({ width, pulse }: { width: number; pulse: Animated.Value }) {
  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.media}>
        <Bone pulse={pulse} style={StyleSheet.absoluteFill} />
        <View style={[styles.pill, styles.pillLeft]} />
        <View style={[styles.pill, styles.pillRight]} />
      </View>
      <View style={styles.footer}>
        <View style={styles.infoColumn}>
          <Bone pulse={pulse} style={styles.titleBone} />
          <Bone pulse={pulse} style={styles.subtitleBone} />
        </View>
        <Bone pulse={pulse} style={styles.buttonBone} />
      </View>
    </View>
  );
}

/**
 * Placeholder shown while the hero events load. Mirrors the carousel geometry (center card
 * plus tilted neighbours and the pagination dots) so the page keeps its structure.
 */
export function HeroCarouselSkeleton() {
  const { cardWidth, snapInterval, sideInset } = useHeroCarouselLayout();
  const pulse = usePulse();

  const slot = (position: -1 | 0 | 1) => (
    <View
      key={position}
      style={{
        width: snapInterval,
        alignItems: 'center',
        zIndex: position === 0 ? 2 : 1,
        opacity: position === 0 ? 1 : 0.4,
        transform: [
          { perspective: PERSPECTIVE },
          { translateX: cardWidth * 0.03 * position },
          { rotateY: `${SIDE_ROTATION * position}deg` },
          { scale: position === 0 ? 1 : 0.9 },
        ],
      }}>
      <SkeletonCard width={cardWidth} pulse={pulse} />
    </View>
  );

  return (
    <View
      style={styles.section}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading events">
      <View style={styles.viewport}>
        <View
          style={[
            styles.row,
            { marginLeft: sideInset - snapInterval, paddingVertical: LIST_VERTICAL_PADDING },
          ]}>
          {slot(-1)}
          {slot(0)}
          {slot(1)}
        </View>
      </View>

      <View style={styles.dotsRow}>
        {Array.from({ length: SKELETON_DOTS }, (_, index) => (
          <Bone
            key={index}
            pulse={pulse}
            style={[styles.dot, { width: index === 0 ? 20 : 6 }]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 4,
  },
  viewport: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
  },
  bone: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  // Matches HeroEventCard's card/footer metrics so heights line up
  card: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  media: {
    height: CARD_MEDIA_HEIGHT,
    width: '100%',
  },
  pill: {
    position: 'absolute',
    top: 12,
    height: 26,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 10, 10, 0.6)',
  },
  pillLeft: { left: 12, width: 92 },
  pillRight: { right: 12, width: 96 },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
    gap: 12,
  },
  infoColumn: {
    flex: 1,
  },
  titleBone: {
    height: 28,
    width: '75%',
    borderRadius: 6,
  },
  subtitleBone: {
    height: 15,
    width: '55%',
    borderRadius: 4,
    marginTop: 4,
  },
  buttonBone: {
    width: 112,
    height: 38,
    borderRadius: 10,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: DOTS_MARGIN_TOP,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
});
