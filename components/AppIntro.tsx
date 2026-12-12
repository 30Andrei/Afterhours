import React, { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native'

/** Same width as the native splash image (app.json → expo-splash-screen imageWidth). */
export const INTRO_LOGO_WIDTH = 260
const LOGO_ASPECT = 3796 / 1024
const USE_NATIVE_DRIVER = Platform.OS !== 'web'

/**
 * Launch transition: the logo sits alone in the middle (matching the native splash), then
 * grows and fades while the dark backdrop dissolves, revealing the app underneath.
 * The app renders below from the start, so it is ready when the intro finishes.
 */
export function AppIntro({ onReady }: { onReady?: () => void }) {
  const [done, setDone] = useState(false)
  const logoScale = useRef(new Animated.Value(1)).current
  const logoOpacity = useRef(new Animated.Value(1)).current
  const backdropOpacity = useRef(new Animated.Value(1)).current
  const started = useRef(false)
  const laidOut = useRef(false)
  const imageLoaded = useRef(false)

  // The animation (and hiding the native splash) waits for both layout and the logo bitmap.
  // On a slow connection (dev server, web) the image can arrive late; starting earlier made the
  // logo pop in halfway through the zoom.
  const tryStart = () => {
    if (laidOut.current && imageLoaded.current) start()
  }

  const start = () => {
    if (started.current) return
    started.current = true
    onReady?.()

    if (!imageLoaded.current) {
      // Fallback: the logo never loaded in time. Skip it rather than let it appear mid-animation.
      logoOpacity.setValue(0)
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 500,
        easing: Easing.out(Easing.quad),
        useNativeDriver: USE_NATIVE_DRIVER,
      }).start(() => setDone(true))
      return
    }

    Animated.sequence([
      // Brief hold so the hand-off from the native splash is invisible.
      Animated.delay(450),
      Animated.parallel([
        Animated.timing(logoScale, {
          toValue: 9,
          duration: 900,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(logoOpacity, {
          toValue: 0,
          duration: 700,
          delay: 150,
          easing: Easing.in(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 600,
          delay: 350,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
      ]),
    ]).start(() => setDone(true))
  }

  // Safety net: never leave the overlay (or the native splash) up if the logo never loads.
  useEffect(() => {
    const timer = setTimeout(start, 6000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (done) return null

  return (
    <View style={styles.root} pointerEvents="none" onLayout={() => {
        laidOut.current = true
        tryStart()
      }}>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
      <Animated.Image
        source={require('@/assets/images/logo.png')}
        resizeMode="contain"
        fadeDuration={0}
        onLoad={() => {
          imageLoaded.current = true
          tryStart()
        }}
        onError={() => start()}
        style={[
          styles.logo,
          { opacity: logoOpacity, transform: [{ scale: logoScale }] },
        ]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0A0A0A',
  },
  logo: {
    width: INTRO_LOGO_WIDTH,
    height: INTRO_LOGO_WIDTH / LOGO_ASPECT,
  },
})
