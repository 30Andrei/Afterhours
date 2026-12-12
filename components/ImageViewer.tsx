import { Feather } from '@expo/vector-icons'
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AfterhoursTheme } from '@/constants/Colors'
import { haptics } from '@/lib/haptics'

type ViewerImage = { uri: string; title?: string }

const ImageViewerContext = createContext<((image: ViewerImage) => void) | null>(null)

const MIN_SCALE = 1
const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 260
const TAP_SLOP = 8
const DISMISS_DISTANCE = 130
const DISMISS_VELOCITY = 1.1

/** Hosts one full-screen photo viewer that any screen can open. */
export function ImageViewerProvider({ children }: { children: React.ReactNode }) {
  const [image, setImage] = useState<ViewerImage | null>(null)
  const open = useCallback((next: ViewerImage) => {
    haptics.light()
    setImage(next)
  }, [])

  return (
    <ImageViewerContext.Provider value={open}>
      {children}
      {image ? <ImageViewerModal image={image} onClosed={() => setImage(null)} /> : null}
    </ImageViewerContext.Provider>
  )
}

export function useImageViewer() {
  const open = useContext(ImageViewerContext)
  if (!open) throw new Error('useImageViewer must be used inside ImageViewerProvider')
  return open
}

function touchDistance(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches
  if (!a || !b) return 0
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY)
}

/**
 * Instagram-style photo viewer built on PanResponder:
 * pinch to zoom, drag to move when zoomed, double tap to zoom in/out,
 * swipe up or down to close.
 */
function ImageViewerModal({ image, onClosed }: { image: ViewerImage; onClosed: () => void }) {
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const size = Math.min(width, height)

  const appear = useRef(new Animated.Value(0)).current
  const scale = useRef(new Animated.Value(1)).current
  const translateX = useRef(new Animated.Value(0)).current
  const translateY = useRef(new Animated.Value(0)).current
  const dismissY = useRef(new Animated.Value(0)).current

  // Plain mirrors of the animated values, for gesture math
  const current = useRef({ scale: 1, x: 0, y: 0 })
  const gesture = useRef({
    pinching: false,
    pinched: false,
    startDistance: 0,
    startScale: 1,
    baseDx: 0,
    baseDy: 0,
    dismissing: false,
    lastTap: 0,
  })
  const closing = useRef(false)

  React.useEffect(() => {
    Animated.spring(appear, { toValue: 1, damping: 20, stiffness: 220, useNativeDriver: true }).start()
  }, [appear])

  const close = useCallback(
    (direction = 0) => {
      if (closing.current) return
      closing.current = true
      Animated.parallel([
        Animated.timing(appear, { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(dismissY, {
          toValue: direction === 0 ? 0 : direction * height * 0.6,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start(onClosed)
    },
    [appear, dismissY, height, onClosed]
  )

  const bounds = useCallback(
    (nextScale: number) => ({
      x: Math.max(0, (size * nextScale - width) / 2),
      y: Math.max(0, (size * nextScale - height) / 2),
    }),
    [height, size, width]
  )

  const animateTo = useCallback(
    (next: { scale: number; x: number; y: number }) => {
      current.current = next
      Animated.parallel([
        Animated.spring(scale, { toValue: next.scale, damping: 18, stiffness: 200, useNativeDriver: true }),
        Animated.spring(translateX, { toValue: next.x, damping: 18, stiffness: 200, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: next.y, damping: 18, stiffness: 200, useNativeDriver: true }),
      ]).start()
    },
    [scale, translateX, translateY]
  )

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const g = gesture.current
          g.pinching = false
          g.pinched = false
          // Continue from where a zoomed photo was left
          g.baseDx = -current.current.x
          g.baseDy = -current.current.y
          g.dismissing = false
        },
        onPanResponderMove: (event, { dx, dy }) => {
          const g = gesture.current
          const touches = event.nativeEvent.touches.length

          if (touches >= 2) {
            const distance = touchDistance(event)
            if (!g.pinching) {
              g.pinching = true
              g.pinched = true
              g.startDistance = distance || 1
              g.startScale = current.current.scale
              dismissY.setValue(0)
            }
            const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE * 0.7, (g.startScale * distance) / g.startDistance))
            current.current.scale = next
            scale.setValue(next)
            return
          }

          // Back to one finger after a pinch: continue panning from here
          if (g.pinching) {
            g.pinching = false
            g.baseDx = dx - current.current.x
            g.baseDy = dy - current.current.y
          }

          if (current.current.scale > 1.01) {
            const limit = bounds(current.current.scale)
            const x = Math.max(-limit.x, Math.min(limit.x, dx - g.baseDx))
            const y = Math.max(-limit.y, Math.min(limit.y, dy - g.baseDy))
            current.current.x = x
            current.current.y = y
            translateX.setValue(x)
            translateY.setValue(y)
          } else if (!g.pinched) {
            g.dismissing = true
            dismissY.setValue(dy)
          }
        },
        onPanResponderRelease: (_event, { dx, dy, vy }) => {
          const g = gesture.current
          const now = Date.now()

          // Tap / double tap
          if (!g.pinched && Math.abs(dx) < TAP_SLOP && Math.abs(dy) < TAP_SLOP) {
            if (now - g.lastTap < DOUBLE_TAP_MS) {
              g.lastTap = 0
              haptics.selection()
              if (current.current.scale > 1.01) animateTo({ scale: 1, x: 0, y: 0 })
              else animateTo({ scale: DOUBLE_TAP_SCALE, x: 0, y: 0 })
            } else {
              g.lastTap = now
            }
            return
          }

          if (g.dismissing) {
            if (Math.abs(dy) > DISMISS_DISTANCE || Math.abs(vy) > DISMISS_VELOCITY) {
              close(dy > 0 ? 1 : -1)
            } else {
              Animated.spring(dismissY, { toValue: 0, damping: 18, stiffness: 220, useNativeDriver: true }).start()
            }
            return
          }

          // Settle zoom inside limits
          const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.current.scale))
          if (nextScale <= 1.01) {
            animateTo({ scale: 1, x: 0, y: 0 })
          } else {
            const limit = bounds(nextScale)
            animateTo({
              scale: nextScale,
              x: Math.max(-limit.x, Math.min(limit.x, current.current.x)),
              y: Math.max(-limit.y, Math.min(limit.y, current.current.y)),
            })
          }
        },
      }),
    [animateTo, bounds, close, dismissY, scale, translateX, translateY]
  )

  const backdropOpacity = Animated.multiply(
    appear,
    dismissY.interpolate({ inputRange: [-300, 0, 300], outputRange: [0.25, 1, 0.25], extrapolate: 'clamp' })
  )

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />

        <Animated.View
          {...responder.panHandlers}
          style={[
            styles.stage,
            {
              opacity: appear,
              transform: [
                { translateY: dismissY },
                { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
              ],
            },
          ]}>
          <Animated.View
            style={{
              transform: [{ translateX }, { translateY }, { scale }],
            }}>
            <Image
              source={{ uri: image.uri }}
              style={{ width: size, height: size }}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
          </Animated.View>
        </Animated.View>

        <Animated.View
          pointerEvents="box-none"
          style={[styles.topBar, { paddingTop: insets.top + 10, opacity: appear }]}>
          <Text style={styles.title} numberOfLines={1}>
            {image.title ?? ''}
          </Text>
          <Pressable
            onPress={() => {
              haptics.light()
              close()
            }}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            style={styles.closeButton}>
            <Feather name="x" size={20} color={AfterhoursTheme.textPrimary} />
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
  },
  title: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 15, fontWeight: '900' },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
})
