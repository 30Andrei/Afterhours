import React, { useMemo, useRef } from 'react'
import { PanResponder, StyleSheet, View } from 'react-native'

import { haptics } from '@/lib/haptics'

/** Distance (px) or flick speed needed before a horizontal swipe switches tab. */
const SWIPE_DISTANCE = 70
const SWIPE_VELOCITY = 0.45
/** Horizontal movement before this area claims the gesture from scroll views and buttons. */
const CLAIM_DISTANCE = 18

type TabSwipeAreaProps = {
  children: React.ReactNode
  /** Tab route names in footer order (visible tabs only). */
  order: readonly string[]
  routeName: string
  onNavigate: (routeName: string) => void
}

/**
 * Wraps a tab screen so a horizontal swipe moves to the neighbouring footer tab.
 * Vertical scrolling, horizontal carousels and sliders keep their own gestures: this
 * only claims a touch once it is clearly horizontal.
 */
export function TabSwipeArea({ children, order, routeName, onNavigate }: TabSwipeAreaProps) {
  const latest = useRef({ order, routeName, onNavigate })
  latest.current = { order, routeName, onNavigate }

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy }) =>
          Math.abs(dx) > CLAIM_DISTANCE && Math.abs(dx) > Math.abs(dy) * 2,
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_event, { dx, dy, vx }) => {
          if (Math.abs(dy) > Math.abs(dx)) return
          const farEnough = Math.abs(dx) > SWIPE_DISTANCE
          const fastEnough = Math.abs(vx) > SWIPE_VELOCITY && Math.abs(dx) > CLAIM_DISTANCE * 2
          if (!farEnough && !fastEnough) return

          const { order: tabs, routeName: current, onNavigate: navigate } = latest.current
          const index = tabs.indexOf(current)
          if (index === -1) return
          // Swipe left (finger moves left) reveals the next tab
          const target = tabs[dx < 0 ? index + 1 : index - 1]
          if (!target) {
            haptics.light()
            return
          }
          haptics.selection()
          navigate(target)
        },
      }),
    []
  )

  return (
    <View style={styles.fill} {...responder.panHandlers}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
})
