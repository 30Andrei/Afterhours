import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Animated,
  BackHandler,
  Easing,
  type LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { haptics } from '@/lib/haptics'
import {
  measureTutorialTarget,
  resetTutorialScroll,
  scrollTutorialTargetTo,
  setTutorialTargetScale,
  type TutorialRect,
} from '@/lib/tutorial-targets'

const NATIVE = Platform.OS !== 'web'
const DIM_COLOR = 'rgba(4, 4, 4, 0.84)'
const RING_RADIUS = 14
const ROUTE_SETTLE_MS = 320
const SCROLL_SETTLE_MS = 380
/** Gap between the spotlight and the card. */
const CARD_GAP = 14
const DEFAULT_CARD_HEIGHT = 200
/** Height of the compact card, used to size a shrunk target before the card is laid out. */
const COMPACT_CARD_HEIGHT = 190
/** Extra breathing room left between a shrunk target and the card. */
const SHRINK_MARGIN = 14
/** Never shrink a target below this, it would stop looking like itself. */
const MIN_TARGET_SCALE = 0.55

type Padding = { top: number; right: number; bottom: number; left: number }

type TutorialStep = {
  key: string
  eyebrow: string
  title: string
  body: string
  /** TutorialTarget id to spotlight. No target = centered card. */
  target?: string
  /** Screen to show before spotlighting. */
  route?: string
  /** Registered ScrollView to scroll so a tall target fits next to the card. */
  scroll?: string
  padding?: Padding
  /** Smaller card, for steps whose target leaves little room. */
  compact?: boolean
  /** Shrink the (scalable) target while it's spotlighted so it fits above the card. */
  shrinkToFit?: boolean
}

const pad = (all: number): Padding => ({ top: all, right: all, bottom: all, left: all })
// Tab icons are wrapped, so widen the hole to cover the whole button including its label.
const TAB_PADDING: Padding = { top: 8, right: 18, bottom: 22, left: 18 }

function buildSteps(isBusiness: boolean, signedIn: boolean): TutorialStep[] {
  const steps: TutorialStep[] = [
    {
      key: 'welcome',
      route: '/(tabs)',
      eyebrow: 'WELCOME TO AFTERHOURS',
      title: 'THE CROWD RUNS THE NIGHT',
      body: 'Here, people decide which parties happen. Here’s a 30-second tour of the essentials.',
    },
    {
      key: 'bell',
      target: 'header-bell',
      route: '/(tabs)',
      eyebrow: 'NOTIFICATIONS',
      title: 'STAY IN THE LOOP',
      body: 'New events nearby, new followers and the nights your friends are going to.',
      padding: pad(8),
    },
    {
      key: 'top5',
      target: 'home-top5',
      route: '/(tabs)',
      scroll: 'home-scroll',
      eyebrow: 'HOME',
      title: 'TOP 5 RIGHT NOW',
      body: 'The most hyped events near you. Swipe to browse, tap one to open it.',
      // Hug the cards themselves: skip the carousel's top spacing and the dots below it.
      padding: { top: -20, right: 0, bottom: -34, left: 0 },
      compact: true,
      shrinkToFit: true,
    },
    {
      key: 'explore',
      target: 'tab-explore',
      route: '/(tabs)/explore',
      eyebrow: 'EXPLORE',
      title: 'EVERY EVENT AROUND YOU',
      body: 'All upcoming events within 100 km, in one list.',
      padding: TAB_PADDING,
    },
    {
      key: 'search',
      target: 'explore-search',
      eyebrow: 'SEARCH',
      title: 'FIND ANYTHING',
      body: 'Events, artists, people and venues. Filters live in there too.',
      padding: pad(5),
    },
  ]

  if (isBusiness) {
    steps.push({
      key: 'dashboard',
      target: 'tab-business',
      eyebrow: 'DASHBOARD',
      title: 'REAL DEMAND, IN NUMBERS',
      body: 'See the most wanted events in your cities and claim the ones worth hosting.',
      padding: TAB_PADDING,
    })
  } else {
    steps.push(
      {
        key: 'create',
        target: 'tab-create',
        eyebrow: 'CREATE',
        title: 'PROPOSE A NIGHT',
        body: 'Pick an artist, a venue and a date. It costs 100 points, the crowd does the rest.',
        padding: pad(6),
      },
      {
        key: 'my-events',
        target: 'tab-my-events',
        eyebrow: 'MY EVENTS',
        title: 'YOUR NIGHTS',
        body: 'Events you backed with points and the ones you created, all in one place.',
        padding: TAB_PADDING,
      }
    )
  }

  steps.push(
    {
      key: 'profile',
      target: 'tab-profile',
      route: '/(tabs)/profile',
      eyebrow: 'PROFILE',
      title: signedIn ? 'YOUR POINTS & RANK' : 'JOIN THE CROWD',
      body: signedIn
        ? 'Your balance, daily bonus, rank and settings.'
        : 'Sign in here to vote, collect points and propose events.',
      padding: TAB_PADDING,
    },
    isBusiness
      ? {
          key: 'done',
          route: '/(tabs)',
          eyebrow: 'YOU’RE SET',
          title: 'READY TO HOST',
          body: 'When an event hits your threshold, open it and tap CLAIM to make it official.',
        }
      : {
          key: 'done',
          route: '/(tabs)',
          eyebrow: 'YOU’RE SET',
          title: 'POINTS ARE YOUR VOICE',
          body: 'Open an event, tap I’M GOING, then HYPE IT UP to push it into the Top 5.',
        }
  )

  return steps
}

/** Reading time for a step before it advances on its own. */
function autoAdvanceMs(step: TutorialStep) {
  const words = `${step.title} ${step.body}`.split(/\s+/).length
  return Math.min(9000, Math.max(4500, 2200 + words * 260))
}

type Hole = { x: number; y: number; width: number; height: number; visible: number }

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const sameRect = (a: TutorialRect, b: TutorialRect) =>
  Math.abs(a.x - b.x) < 1 &&
  Math.abs(a.y - b.y) < 1 &&
  Math.abs(a.width - b.width) < 1 &&
  Math.abs(a.height - b.height) < 1

/**
 * Measures a target once it has stopped moving. Right after a tab switch or a scroll the
 * screen is still moving, and a single early measurement lands the spotlight in the wrong place.
 */
async function findSettledTarget(id: string): Promise<TutorialRect | null> {
  let previous: TutorialRect | null = null
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const rect = await measureTutorialTarget(id)
    if (rect && previous && sameRect(rect, previous)) return rect
    previous = rect
    await wait(70)
  }
  return previous
}

export function TutorialOverlay({ onFinish }: { onFinish: () => void }) {
  const { isBusiness, session } = useAuth()
  const window = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const steps = useMemo(() => buildSteps(isBusiness, Boolean(session)), [isBusiness, session])

  const rootRef = useRef<React.ComponentRef<typeof View>>(null)
  const rootSize = useRef({ width: window.width, height: window.height })
  const cardHeight = useRef(DEFAULT_CARD_HEIGHT)

  const centerHole = useCallback((): Hole => {
    const { width, height } = rootSize.current
    return { x: width / 2, y: height / 2, width: 0, height: 0, visible: 0 }
  }, [])

  const [index, setIndex] = useState(0)
  // Where the hole is headed; used to place the card. The drawn hole follows the animated values.
  const [hole, setHole] = useState<Hole>(centerHole)

  // Spotlight geometry lives in animated values, so each step glides from wherever the hole
  // currently is. (Swapping interpolation ranges per step made it jump for a frame.)
  const holeX = useRef(new Animated.Value(window.width / 2)).current
  const holeY = useRef(new Animated.Value(window.height / 2)).current
  const holeW = useRef(new Animated.Value(0)).current
  const holeH = useRef(new Animated.Value(0)).current
  const holeVisible = useRef(new Animated.Value(0)).current
  const screenW = useRef(new Animated.Value(window.width)).current
  const screenH = useRef(new Animated.Value(window.height)).current

  const rootOpacity = useRef(new Animated.Value(0)).current
  const cardAnim = useRef(new Animated.Value(0)).current
  const pulse = useRef(new Animated.Value(0)).current
  const autoProgress = useRef(new Animated.Value(0)).current
  const autoAnimation = useRef<Animated.CompositeAnimation | null>(null)
  const busy = useRef(true)
  const lastRoute = useRef<string | null>(null)
  const scrolledContainer = useRef<string | null>(null)
  const shrunkTarget = useRef<string | null>(null)
  const finished = useRef(false)
  const nextRef = useRef<() => void>(() => {})

  const step = steps[index]
  const isLast = index === steps.length - 1

  const stopAutoAdvance = () => {
    autoAnimation.current?.stop()
    autoAnimation.current = null
  }

  const startAutoAdvance = (forStep: TutorialStep) => {
    stopAutoAdvance()
    autoProgress.setValue(0)
    const animation = Animated.timing(autoProgress, {
      toValue: 1,
      duration: autoAdvanceMs(forStep),
      easing: Easing.linear,
      useNativeDriver: NATIVE,
    })
    autoAnimation.current = animation
    animation.start(({ finished: completed }) => {
      if (completed && autoAnimation.current === animation) nextRef.current()
    })
  }

  /** Window position of the overlay itself, so target coordinates line up with what we draw. */
  const measureRootOffset = () =>
    new Promise<{ x: number; y: number }>((resolve) => {
      const node = rootRef.current
      if (!node) {
        resolve({ x: 0, y: 0 })
        return
      }
      node.measureInWindow((x, y) => resolve({ x: x || 0, y: y || 0 }))
    })

  /** Turns a measured target into the hole we draw, leaving room for the card. */
  const toHole = (rect: TutorialRect, offset: { x: number; y: number }, padding: Padding): Hole => {
    const { width: rootWidth, height: rootHeight } = rootSize.current
    let x = rect.x - offset.x - padding.left
    let y = rect.y - offset.y - padding.top
    let width = rect.width + padding.left + padding.right
    let height = rect.height + padding.top + padding.bottom

    // Keep the hole on screen.
    if (x < 4) {
      width -= 4 - x
      x = 4
    }
    if (x + width > rootWidth - 4) width = rootWidth - 4 - x
    if (y < insets.top) {
      height -= insets.top - y
      y = insets.top
    }

    // Still no room for the card on either side: trim the hole's bottom so the card never
    // covers the highlighted area.
    const safeTop = insets.top + 8
    const safeBottom = rootHeight - insets.bottom - 8
    const need = cardHeight.current + CARD_GAP * 2
    if (y - safeTop < need && safeBottom - (y + height) < need) {
      const cardTop = safeBottom - cardHeight.current
      height = Math.max(48, cardTop - CARD_GAP - y)
    }

    return { x, y, width, height, visible: 1 }
  }

  const animateHole = (target: Hole, duration = 440) =>
    new Promise<void>((resolve) => {
      const config = {
        duration,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: false, // position and size are layout props
      }
      Animated.parallel([
        Animated.timing(holeX, { ...config, toValue: target.x }),
        Animated.timing(holeY, { ...config, toValue: target.y }),
        Animated.timing(holeW, { ...config, toValue: target.width }),
        Animated.timing(holeH, { ...config, toValue: target.height }),
        Animated.timing(holeVisible, { ...config, toValue: target.visible }),
      ]).start(() => resolve())
    })

  const hideCard = () =>
    new Promise<void>((resolve) =>
      Animated.parallel([
        Animated.timing(cardAnim, {
          toValue: 0,
          duration: 150,
          easing: Easing.in(Easing.quad),
          useNativeDriver: NATIVE,
        }),
        // The timer bar completes instead of freezing where it was tapped.
        Animated.timing(autoProgress, {
          toValue: 1,
          duration: 150,
          easing: Easing.out(Easing.quad),
          useNativeDriver: NATIVE,
        }),
      ]).start(() => resolve())
    )

  /** Navigates/scrolls if needed, measures the settled target and glides the spotlight onto it. */
  const presentStep = async (nextIndex: number) => {
    const next = steps[nextIndex]

    if (shrunkTarget.current && shrunkTarget.current !== next.target) {
      void setTutorialTargetScale(shrunkTarget.current, 1)
      shrunkTarget.current = null
    }

    if (scrolledContainer.current && scrolledContainer.current !== next.scroll) {
      resetTutorialScroll(scrolledContainer.current)
      scrolledContainer.current = null
    }

    if (next.route && next.route !== lastRoute.current) {
      // Close the spotlight before the screen changes underneath it, so it never sits over
      // the wrong content; it reopens on the new screen.
      await animateHole(centerHole(), 220)
      if (finished.current) return
      lastRoute.current = next.route
      router.navigate(next.route as never)
      await wait(ROUTE_SETTLE_MS)
    }

    let target: Hole = centerHole()
    if (next.target) {
      if (next.scroll) {
        // Land the hole (not the padded wrapper) just under the status bar.
        const topPadding = (next.padding ?? pad(8)).top
        const scrolled = await scrollTutorialTargetTo(
          next.scroll,
          next.target,
          insets.top + 8 + topPadding
        )
        if (scrolled) {
          scrolledContainer.current = next.scroll
          await wait(SCROLL_SETTLE_MS)
        }
      }
      const [rect, offset] = await Promise.all([
        findSettledTarget(next.target),
        measureRootOffset(),
      ])
      if (rect) {
        const padding = next.padding ?? pad(8)
        let scale = 1
        if (next.shrinkToFit) {
          // Fit hole + card between the status bar and the bottom of the screen.
          const holeTop = rect.y - offset.y - padding.top
          const holeHeight = rect.height + padding.top + padding.bottom
          const cardSpace =
            (next.compact ? COMPACT_CARD_HEIGHT : cardHeight.current) + CARD_GAP + SHRINK_MARGIN
          const bottomLimit = rootSize.current.height - insets.bottom - 8 - cardSpace
          scale = Math.min(1, Math.max(MIN_TARGET_SCALE, (bottomLimit - holeTop) / holeHeight))
        }
        if (scale < 1 && next.target) {
          shrunkTarget.current = next.target
          void setTutorialTargetScale(next.target, scale)
          // The target shrinks from its top center: same top, narrower and shorter.
          const scaledRect = {
            x: rect.x + (rect.width * (1 - scale)) / 2,
            y: rect.y,
            width: rect.width * scale,
            height: rect.height * scale,
          }
          const scaledPadding = {
            top: padding.top * scale,
            right: padding.right * scale,
            bottom: padding.bottom * scale,
            left: padding.left * scale,
          }
          target = toHole(scaledRect, offset, scaledPadding)
        } else {
          target = toHole(rect, offset, padding)
        }
      }
    }
    if (finished.current) return

    setIndex(nextIndex)
    setHole(target)
    autoProgress.setValue(0)
    await animateHole(target)
    if (finished.current) return

    busy.current = false
    // Timer starts with the card's entrance, so the bar is fresh the moment it appears.
    startAutoAdvance(next)
    Animated.spring(cardAnim, {
      toValue: 1,
      damping: 17,
      stiffness: 190,
      mass: 0.9,
      useNativeDriver: NATIVE,
    }).start()
  }

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    autoAnimation.current?.stop()
    // Fade the whole overlay (spotlight included) out first; only then put the app back, so
    // nothing moves under a spotlight that is still on screen.
    Animated.parallel([
      Animated.timing(rootOpacity, {
        toValue: 0,
        duration: 240,
        easing: Easing.out(Easing.quad),
        useNativeDriver: NATIVE,
      }),
      Animated.timing(cardAnim, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.quad),
        useNativeDriver: NATIVE,
      }),
    ]).start(() => {
      if (scrolledContainer.current) resetTutorialScroll(scrolledContainer.current)
      if (shrunkTarget.current) void setTutorialTargetScale(shrunkTarget.current, 1)
      // Always end on Home, whether finished or skipped.
      if (lastRoute.current !== '/(tabs)') router.navigate('/(tabs)' as never)
      onFinish()
    })
  }, [onFinish, rootOpacity])

  const handleNext = async () => {
    if (busy.current || finished.current) return
    busy.current = true
    stopAutoAdvance()
    if (isLast) {
      haptics.success()
      finish()
      return
    }
    haptics.selection()
    await hideCard()
    await presentStep(index + 1)
  }
  nextRef.current = () => void handleNext()

  const handleSkip = () => {
    if (finished.current) return
    haptics.light()
    finish()
  }

  // Entrance + first step.
  useEffect(() => {
    Animated.timing(rootOpacity, {
      toValue: 1,
      duration: 240,
      easing: Easing.out(Easing.quad),
      useNativeDriver: NATIVE,
    }).start()
    void presentStep(0)

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1100,
          easing: Easing.out(Easing.quad),
          useNativeDriver: NATIVE,
        }),
        Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: NATIVE }),
      ])
    )
    loop.start()
    return () => {
      loop.stop()
      autoAnimation.current?.stop()
    }
    // Runs once: later steps are driven by NEXT, taps and the auto-advance timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Android back button skips the tour instead of navigating underneath it.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      finish()
      return true
    })
    return () => subscription.remove()
  }, [finish])

  const handleRootLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    rootSize.current = { width, height }
    screenW.setValue(width)
    screenH.setValue(height)
  }

  // ---- Four dim panels around the hole ----
  const holeRight = Animated.add(holeX, holeW)
  const holeBottom = Animated.add(holeY, holeH)
  const topPanel = { left: 0, right: 0, top: 0, height: holeY }
  const bottomPanel = {
    left: 0,
    right: 0,
    top: holeBottom,
    height: Animated.subtract(screenH, holeBottom),
  }
  const leftPanel = { left: 0, top: holeY, height: holeH, width: holeX }
  const rightPanel = {
    top: holeY,
    height: holeH,
    left: holeRight,
    width: Animated.subtract(screenW, holeRight),
  }
  const ringStyle = { left: holeX, top: holeY, width: holeW, height: holeH, opacity: holeVisible }

  // ---- Card placement: on the side of the spotlight with more room, never over it ----
  const H = rootSize.current.height
  const hasTarget = hole.visible > 0
  const safeTop = insets.top + 8
  const safeBottom = H - insets.bottom - 8
  const placeAbove = hasTarget && hole.y - safeTop > safeBottom - (hole.y + hole.height)
  const cardPosition = !hasTarget
    ? null
    : placeAbove
      ? { bottom: Math.max(H - hole.y + CARD_GAP, insets.bottom + 8) }
      : { top: Math.max(hole.y + hole.height + CARD_GAP, safeTop) }

  const cardStyle = {
    opacity: cardAnim,
    transform: [
      {
        translateY: cardAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [placeAbove ? 14 : -14, 0],
        }),
      },
      { scale: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  }

  return (
    <Animated.View
      ref={rootRef}
      onLayout={handleRootLayout}
      style={[styles.root, { opacity: rootOpacity }]}>
      {/* Tapping anywhere moves on, like NEXT. Buttons inside the card take their own taps. */}
      <Pressable
        style={styles.fill}
        onPress={() => void handleNext()}
        accessibilityRole="button"
        accessibilityLabel={isLast ? 'Finish the tour' : 'Next tip'}>
        <Animated.View pointerEvents="none" style={[styles.dim, topPanel]} />
        <Animated.View pointerEvents="none" style={[styles.dim, bottomPanel]} />
        <Animated.View pointerEvents="none" style={[styles.dim, leftPanel]} />
        <Animated.View pointerEvents="none" style={[styles.dim, rightPanel]} />

        {/* Lime ring + soft pulse around the hole */}
        <Animated.View pointerEvents="none" style={[styles.ringBox, ringStyle]}>
          <View style={styles.ring} />
          <Animated.View
            style={[
              styles.ring,
              styles.ringPulse,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                transform: [
                  { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) },
                ],
              },
            ]}
          />
        </Animated.View>

        <View
          pointerEvents="box-none"
          style={[styles.fill, !hasTarget && styles.cardLayerCentered]}>
          <Animated.View
            onLayout={(event) => {
              cardHeight.current = event.nativeEvent.layout.height
            }}
            style={[
              styles.card,
              step.compact && styles.cardCompact,
              hasTarget && styles.cardFloating,
              cardPosition,
              cardStyle,
            ]}>
            <View style={styles.cardHeader}>
              <Text style={styles.eyebrow}>{step.eyebrow}</Text>
              {!isLast ? (
                <Pressable
                  onPress={handleSkip}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Skip the tour"
                  style={({ pressed }) => [styles.skipButton, pressed && styles.pressed]}>
                  <Text style={styles.skipText}>SKIP</Text>
                </Pressable>
              ) : null}
            </View>

            <Text style={[styles.title, step.compact && styles.titleCompact]}>{step.title}</Text>
            <Text style={[styles.body, step.compact && styles.bodyCompact]}>{step.body}</Text>

            <View style={[styles.footer, step.compact && styles.footerCompact]}>
              <View style={styles.dots}>
                {steps.map((item, dotIndex) => (
                  <View
                    key={item.key}
                    style={[
                      styles.dot,
                      dotIndex === index && styles.dotActive,
                      dotIndex < index && styles.dotDone,
                    ]}
                  />
                ))}
              </View>
              <Pressable
                onPress={() => void handleNext()}
                accessibilityRole="button"
                accessibilityLabel={isLast ? 'Finish the tour' : 'Next tip'}
                style={({ pressed }) => [styles.nextButton, pressed && styles.nextButtonPressed]}>
                <Text style={styles.nextText}>
                  {isLast ? 'LET’S GO' : index === 0 ? 'SHOW ME' : 'NEXT'}
                </Text>
                <Feather
                  name={isLast ? 'check' : 'arrow-right'}
                  size={15}
                  color={AfterhoursTheme.textDark}
                />
              </Pressable>
            </View>

            {/* Taught once on the intro card; later cards stay compact. */}
            {index === 0 ? <Text style={styles.hint}>Tap anywhere to continue</Text> : null}

            {/* Auto-advance timer */}
            <View style={styles.timerTrack}>
              <Animated.View style={[styles.timerFill, { transform: [{ scaleX: autoProgress }] }]} />
            </View>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 2000,
    elevation: 2000,
  },
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dim: {
    position: 'absolute',
    backgroundColor: DIM_COLOR,
  },
  ringBox: {
    position: 'absolute',
  },
  ring: {
    position: 'absolute',
    top: -2,
    right: -2,
    bottom: -2,
    left: -2,
    borderRadius: RING_RADIUS,
    borderWidth: 2,
    borderColor: AfterhoursTheme.lime,
  },
  ringPulse: {
    borderWidth: 3,
  },
  cardLayerCentered: {
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.28)',
    paddingTop: 18,
    paddingHorizontal: 20,
    paddingBottom: 18,
    overflow: 'hidden',
    shadowColor: AfterhoursTheme.lime,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  cardCompact: {
    paddingTop: 14,
    paddingBottom: 14,
  },
  titleCompact: { fontSize: 18, marginBottom: 3 },
  bodyCompact: { fontSize: 13, lineHeight: 18 },
  footerCompact: { marginTop: 10 },
  cardFloating: {
    position: 'absolute',
    left: 16,
    right: 16,
    width: undefined,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  eyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.6,
  },
  skipButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  skipText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  pressed: { opacity: 0.7 },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginBottom: 5,
  },
  body: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 14,
    lineHeight: 20,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    gap: 12,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  dotDone: {
    backgroundColor: 'rgba(212, 255, 0, 0.45)',
  },
  dotActive: {
    width: 18,
    backgroundColor: AfterhoursTheme.lime,
  },
  nextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  nextButtonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  nextText: {
    color: AfterhoursTheme.textDark,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  hint: {
    color: AfterhoursTheme.textMuted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textAlign: 'center',
    marginTop: 12,
  },
  timerTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  timerFill: {
    height: 3,
    width: '100%',
    backgroundColor: AfterhoursTheme.lime,
    transformOrigin: 'left',
  },
})
