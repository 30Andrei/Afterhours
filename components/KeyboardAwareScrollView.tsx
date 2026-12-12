import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import {
  Keyboard,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  TextInput,
  View,
} from 'react-native'

/** Space kept between the focused input and the top of the keyboard. */
const INPUT_GAP = 24

type Frame = { x: number; y: number; width: number; height: number }
type ScrollViewRef = React.ComponentRef<typeof ScrollView>

function measure(node: { measureInWindow?: unknown } | null | undefined): Promise<Frame | null> {
  return new Promise((resolve) => {
    if (!node || typeof node.measureInWindow !== 'function') {
      resolve(null)
      return
    }
    ;(node.measureInWindow as (cb: (x: number, y: number, w: number, h: number) => void) => void)(
      (x, y, width, height) => resolve({ x, y, width, height })
    )
  })
}

/**
 * ScrollView that stays usable while the keyboard is open, on iOS and Android.
 *
 * The app is edge-to-edge on Android, so the window no longer shrinks when the keyboard opens
 * and inputs near the bottom end up hidden. This wrapper:
 *  1. pads its own bottom by exactly the part the keyboard covers (measured in window
 *     coordinates, so it is correct inside tabs, under headers, and gives 0 if the OS already
 *     resized the window), and
 *  2. scrolls the focused input just above the keyboard.
 * Both are undone when the keyboard hides, so nothing stays pushed up.
 */
export const KeyboardAwareScrollView = forwardRef<ScrollViewRef, ScrollViewProps>(
  function KeyboardAwareScrollView(
    { onScroll, scrollEventThrottle, keyboardShouldPersistTaps = 'handled', ...props },
    ref
  ) {
    const wrapperRef = useRef<React.ComponentRef<typeof View>>(null)
    const scrollRef = useRef<ScrollViewRef>(null)
    const scrollY = useRef(0)
    const [keyboardPadding, setKeyboardPadding] = useState(0)

    useImperativeHandle(ref, () => scrollRef.current as ScrollViewRef, [])

    useEffect(() => {
      if (Platform.OS === 'web') return

      let alive = true
      let scrollTimer: ReturnType<typeof setTimeout> | null = null

      const revealFocusedInput = async (keyboardTop: number) => {
        const input = TextInput.State.currentlyFocusedInput() as unknown as {
          measureInWindow?: unknown
        } | null
        const scroll = scrollRef.current as unknown as {
          getNativeScrollRef?: () => { measureInWindow?: unknown } | null
        } | null
        const [inputFrame, scrollFrame] = await Promise.all([
          measure(input),
          measure(scroll?.getNativeScrollRef?.() ?? null),
        ])
        if (!alive || !inputFrame || !scrollFrame || scrollFrame.width === 0) return

        // Only react to inputs that live inside this scroll view (other screens stay mounted).
        const insideHorizontally =
          inputFrame.x >= scrollFrame.x - 1 &&
          inputFrame.x + inputFrame.width <= scrollFrame.x + scrollFrame.width + 1
        const insideVertically =
          inputFrame.y >= scrollFrame.y - inputFrame.height &&
          inputFrame.y <= scrollFrame.y + scrollFrame.height
        if (!insideHorizontally || !insideVertically) return

        const visibleBottom = Math.min(keyboardTop, scrollFrame.y + scrollFrame.height)
        let delta = inputFrame.y + inputFrame.height + INPUT_GAP - visibleBottom
        // Never push the top of a tall (multiline) input out of view.
        delta = Math.min(delta, inputFrame.y - scrollFrame.y - 8)
        if (delta <= 0) return

        scrollRef.current?.scrollTo({ y: scrollY.current + delta, animated: true })
      }

      const handleShow = async (event: KeyboardEvent) => {
        const keyboardTop = event.endCoordinates.screenY
        // The wrapper keeps its size when padding changes (padding is inside it), so this
        // measurement is stable across repeated show events.
        const frame = await measure(wrapperRef.current as unknown as { measureInWindow?: unknown } | null)
        if (!alive) return
        const overlap = frame && frame.height > 0 ? frame.y + frame.height - keyboardTop : 0
        setKeyboardPadding(Math.max(0, Math.round(overlap)))

        if (scrollTimer) clearTimeout(scrollTimer)
        // Wait a frame or two for the padding to lay out, then reveal the input.
        scrollTimer = setTimeout(() => void revealFocusedInput(keyboardTop), 90)
      }

      const handleHide = () => {
        if (scrollTimer) clearTimeout(scrollTimer)
        setKeyboardPadding(0)
      }

      const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
      const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
      const subscriptions = [
        Keyboard.addListener(showEvent, (event) => void handleShow(event)),
        Keyboard.addListener(hideEvent, handleHide),
      ]

      return () => {
        alive = false
        if (scrollTimer) clearTimeout(scrollTimer)
        subscriptions.forEach((subscription) => subscription.remove())
      }
    }, [])

    const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = event.nativeEvent.contentOffset.y
      onScroll?.(event)
    }

    return (
      <View ref={wrapperRef} style={[styles.wrapper, { paddingBottom: keyboardPadding }]}>
        <ScrollView
          ref={scrollRef}
          {...props}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          scrollEventThrottle={scrollEventThrottle ?? 16}
          onScroll={handleScroll}
        />
      </View>
    )
  }
)

const styles = StyleSheet.create({
  wrapper: { flex: 1 },
})
