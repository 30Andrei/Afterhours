import React, { useEffect, useRef } from 'react'
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { haptics } from '@/lib/haptics'

const USE_NATIVE_DRIVER = Platform.OS !== 'web'
const SIZE = 132
const STROKE = 9

// Check mark drawn in a 64×64 box: start → joint → end.
const BOX = 64
const START = { x: 12, y: 34 }
const JOINT = { x: 27, y: 48 }
const END = { x: 53, y: 18 }

function leg(from: { x: number; y: number }, to: { x: number; y: number }, extra = 0) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  return {
    left: from.x,
    top: from.y - STROKE / 2,
    // a bit longer so the two strokes overlap cleanly at the joint
    width: Math.sqrt(dx * dx + dy * dy) + extra,
    angle: `${(Math.atan2(dy, dx) * 180) / Math.PI}deg`,
  }
}

const SHORT_LEG = leg(START, JOINT, STROKE / 2)
const LONG_LEG = leg(JOINT, END)

/**
 * Payment-style confirmation: a spinning ring while `state` is 'processing', then the ring
 * fills, the check is drawn stroke by stroke and a ripple goes out ('success').
 */
export function TrustCheck({ state }: { state: 'processing' | 'success' }) {
  const spin = useRef(new Animated.Value(0)).current
  const spinnerOpacity = useRef(new Animated.Value(1)).current
  const fill = useRef(new Animated.Value(0)).current
  const shortLeg = useRef(new Animated.Value(0)).current
  const longLeg = useRef(new Animated.Value(0)).current
  const ripple = useRef(new Animated.Value(0)).current
  const ripple2 = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (state !== 'processing') return
    spin.setValue(0)
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    )
    loop.start()
    return () => loop.stop()
  }, [spin, state])

  useEffect(() => {
    if (state !== 'success') return
    fill.setValue(0)
    shortLeg.setValue(0)
    longLeg.setValue(0)
    ripple.setValue(0)
    ripple2.setValue(0)

    const hapticTimer = setTimeout(() => haptics.success(), 160)

    Animated.sequence([
      Animated.parallel([
        Animated.timing(spinnerOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.spring(fill, {
          toValue: 1,
          friction: 6,
          tension: 90,
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
      Animated.timing(shortLeg, {
        toValue: 1,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.parallel([
        Animated.timing(longLeg, {
          toValue: 1,
          duration: 230,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(ripple, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(ripple2, {
          toValue: 1,
          duration: 1100,
          delay: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    ]).start()

    return () => clearTimeout(hapticTimer)
  }, [fill, longLeg, ripple, ripple2, shortLeg, spinnerOpacity, state])

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })

  return (
    <View style={styles.area} accessibilityRole="image" accessibilityLabel={state === 'success' ? 'Done' : 'Working'}>
      {[ripple, ripple2].map((value, index) => (
        <Animated.View
          key={index}
          pointerEvents="none"
          style={[
            styles.ripple,
            {
              opacity: value.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
              transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 2.1] }) }],
            },
          ]}
        />
      ))}

      <Animated.View style={[styles.track, { opacity: spinnerOpacity }]} />
      <Animated.View
        style={[styles.spinner, { opacity: spinnerOpacity, transform: [{ rotate }] }]}
      />

      <Animated.View
        style={[
          styles.fill,
          {
            opacity: fill.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
            transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          },
        ]}>
        <View style={styles.checkBox}>
          <Animated.View
            style={[
              styles.stroke,
              {
                left: SHORT_LEG.left,
                top: SHORT_LEG.top,
                width: SHORT_LEG.width,
                transform: [{ rotate: SHORT_LEG.angle }, { scaleX: shortLeg }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.stroke,
              {
                left: LONG_LEG.left,
                top: LONG_LEG.top,
                width: LONG_LEG.width,
                transform: [{ rotate: LONG_LEG.angle }, { scaleX: longLeg }],
              },
            ]}
          />
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  area: {
    width: SIZE * 2,
    height: SIZE * 1.7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ripple: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
    borderColor: AfterhoursTheme.lime,
  },
  track: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 5,
    borderColor: 'rgba(212,255,0,0.14)',
  },
  spinner: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 5,
    borderColor: 'transparent',
    borderTopColor: AfterhoursTheme.lime,
    borderRightColor: AfterhoursTheme.lime,
  },
  fill: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    shadowColor: AfterhoursTheme.lime,
    shadowOpacity: 0.55,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  checkBox: { width: BOX, height: BOX },
  stroke: {
    position: 'absolute',
    height: STROKE,
    borderRadius: STROKE / 2,
    backgroundColor: AfterhoursTheme.textDark,
    // Rotate and draw from the stroke's starting point.
    transformOrigin: 'left center',
  },
})
