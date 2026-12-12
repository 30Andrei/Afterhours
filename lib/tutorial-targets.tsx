import React, { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Animated,
  Dimensions,
  Platform,
  ScrollView,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

export type TutorialRect = { x: number; y: number; width: number; height: number }

type TargetNode = React.ComponentRef<typeof View>
type ScrollNode = React.ComponentRef<typeof ScrollView>
type MeasurableNode = {
  measureInWindow: (cb: (x: number, y: number, width: number, height: number) => void) => void
  measureLayout: (
    relativeTo: unknown,
    onSuccess: (x: number, y: number, width: number, height: number) => void,
    onFail?: () => void
  ) => void
}

// Screens mark the areas the tour talks about with <TutorialTarget id="...">.
// The same id can be mounted more than once (e.g. the header bell exists on several tabs), so
// each id keeps every instance and the tour picks the one actually on screen.
const registry = new Map<string, Set<React.RefObject<TargetNode | null>>>()
// Several ScrollViews can share an id (e.g. a screen's own list inside a layout-level wrapper);
// the tour scrolls whichever one actually scrolls.
const scrollRegistry = new Map<string, Set<React.RefObject<ScrollNode | null>>>()

function measureNode(node: TargetNode | null): Promise<TutorialRect | null> {
  return new Promise((resolve) => {
    if (!node) {
      resolve(null)
      return
    }
    node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }))
  })
}

async function findVisibleTarget(id: string) {
  const refs = registry.get(id)
  if (!refs || refs.size === 0) return null

  const { width: screenWidth, height: screenHeight } = Dimensions.get('window')
  const list = [...refs]
  const frames = await Promise.all(list.map((ref) => measureNode(ref.current)))
  const index = frames.findIndex(
    (frame) =>
      frame !== null &&
      frame.width > 0 &&
      frame.height > 0 &&
      frame.x >= -1 &&
      frame.x + frame.width <= screenWidth + 1 &&
      frame.y + frame.height > 0 &&
      frame.y < screenHeight
  )
  if (index < 0) return null
  return { node: list[index].current, rect: frames[index] as TutorialRect }
}

/** Finds the on-screen instance of a target, or null if none is visible right now. */
export async function measureTutorialTarget(id: string): Promise<TutorialRect | null> {
  return (await findVisibleTarget(id))?.rect ?? null
}

type ScrollHandle = ScrollNode & {
  getInnerViewRef?: () => unknown
  getNativeScrollRef?: () => unknown
}

/** Offset that puts the target's top at `windowTop` inside one scroll view, or null. */
async function computeScrollOffset(
  scroll: ScrollHandle,
  targetNode: TargetNode,
  windowTop: number
): Promise<number | null> {
  const content = scroll.getInnerViewRef?.()
  const scrollHost = scroll.getNativeScrollRef?.() as MeasurableNode | null | undefined
  if (!content || !scrollHost) return null

  const [contentY, scrollTop] = await Promise.all([
    new Promise<number | null>((resolve) =>
      (targetNode as unknown as MeasurableNode).measureLayout(
        content,
        (_x, y) => resolve(y),
        () => resolve(null)
      )
    ),
    new Promise<number>((resolve) => scrollHost.measureInWindow((_x, y) => resolve(y))),
  ])
  if (contentY === null) return null
  return Math.max(0, contentY - (windowTop - scrollTop))
}

/**
 * Scrolls the registered ScrollView(s) so the target's top lands at `windowTop`.
 * Returns true if anything was asked to scroll.
 */
export async function scrollTutorialTargetTo(
  scrollId: string,
  targetId: string,
  windowTop: number
): Promise<boolean> {
  const scrolls = [...(scrollRegistry.get(scrollId) ?? [])]
    .map((ref) => ref.current as ScrollHandle | null)
    .filter((scroll): scroll is ScrollHandle => scroll !== null)
  const found = await findVisibleTarget(targetId)
  if (scrolls.length === 0 || !found?.node) return false

  // Measure everything first, then scroll, so one scroll can't skew the other measurements.
  const offsets = await Promise.all(
    scrolls.map((scroll) => computeScrollOffset(scroll, found.node as TargetNode, windowTop))
  )
  let scrolled = false
  offsets.forEach((offset, i) => {
    if (offset === null) return
    scrolls[i].scrollTo({ y: offset, animated: true })
    scrolled = true
  })
  return scrolled
}

/** Scrolls the registered ScrollView(s) back to the top. */
export function resetTutorialScroll(scrollId: string) {
  scrollRegistry.get(scrollId)?.forEach((ref) => ref.current?.scrollTo({ y: 0, animated: true }))
}

/** Lets the tour scroll this ScrollView. Attach the returned ref to it. */
export function useTutorialScroll(id: string) {
  const ref = useRef<ScrollNode | null>(null)
  useEffect(() => {
    let refs = scrollRegistry.get(id)
    if (!refs) {
      refs = new Set()
      scrollRegistry.set(id, refs)
    }
    refs.add(ref)
    return () => {
      refs.delete(ref)
    }
  }, [id])
  return ref
}

// Targets that may be shrunk while the tour spotlights them (e.g. the tall Top 5 carousel).
const scaleRegistry = new Map<string, Set<Animated.Value>>()

/**
 * Shrinks (or restores, with 1) a scalable target. It scales from its top center, so its
 * layout frame (what the tour measures) stays put and only the drawing gets smaller.
 */
export function setTutorialTargetScale(id: string, scale: number): Promise<void> {
  const values = [...(scaleRegistry.get(id) ?? [])]
  if (values.length === 0) return Promise.resolve()
  return new Promise((resolve) =>
    Animated.parallel(
      values.map((value) =>
        Animated.spring(value, {
          toValue: scale,
          damping: 20,
          stiffness: 180,
          mass: 0.9,
          useNativeDriver: Platform.OS !== 'web',
        })
      )
    ).start(() => resolve())
  )
}

/** Marks an area the tutorial can spotlight. Renders a plain View around its children. */
export function TutorialTarget({
  id,
  style,
  scalable = false,
  children,
}: {
  id: string
  style?: StyleProp<ViewStyle>
  /** Let the tour shrink this target so it fits next to the explanation card. */
  scalable?: boolean
  children: ReactNode
}) {
  const ref = useRef<TargetNode | null>(null)
  const scale = useRef(new Animated.Value(1)).current
  const [contentHeight, setContentHeight] = useState(0)

  useEffect(() => {
    let refs = registry.get(id)
    if (!refs) {
      refs = new Set()
      registry.set(id, refs)
    }
    refs.add(ref)
    return () => {
      refs.delete(ref)
    }
  }, [id])

  useEffect(() => {
    if (!scalable) return
    let values = scaleRegistry.get(id)
    if (!values) {
      values = new Set()
      scaleRegistry.set(id, values)
    }
    values.add(scale)
    return () => {
      values.delete(scale)
      scale.setValue(1)
    }
  }, [id, scalable, scale])

  return (
    // collapsable={false}: Android would otherwise flatten the View away and it couldn't be measured.
    <View ref={ref} collapsable={false} style={style}>
      {scalable ? (
        <Animated.View
          onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
          style={{
            // Scale from the top edge. Done with an explicit lift instead of transformOrigin,
            // which isn't honoured everywhere: scaling around the center moves the top down by
            // (1 - scale) * height / 2, so we move it back up by exactly that.
            transform: [
              {
                translateY: scale.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-contentHeight / 2, 0],
                }),
              },
              { scale },
            ],
          }}>
          {children}
        </Animated.View>
      ) : (
        children
      )}
    </View>
  )
}
