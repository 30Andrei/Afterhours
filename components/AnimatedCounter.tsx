import React, { useEffect, useRef, useState } from 'react'
import { Animated, Easing, type StyleProp, type TextStyle } from 'react-native'

/**
 * Number that counts up/down to `value` and gives a small pop whenever it changes
 * after the first render.
 */
export function AnimatedCounter({
  value,
  style,
  duration = 900,
}: {
  value: number
  style?: StyleProp<TextStyle>
  duration?: number
}) {
  const [display, setDisplay] = useState(value)
  const current = useRef(new Animated.Value(value)).current
  const pop = useRef(new Animated.Value(1)).current
  const firstRender = useRef(true)

  useEffect(() => {
    const id = current.addListener(({ value: next }) => setDisplay(Math.round(next)))
    return () => current.removeListener(id)
  }, [current])

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      current.setValue(value)
      setDisplay(value)
      return
    }
    Animated.timing(current, {
      toValue: value,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start()
    pop.setValue(1)
    Animated.sequence([
      Animated.spring(pop, { toValue: 1.18, damping: 8, stiffness: 260, useNativeDriver: true }),
      Animated.spring(pop, { toValue: 1, damping: 10, stiffness: 180, useNativeDriver: true }),
    ]).start()
  }, [value, duration, current, pop])

  return (
    <Animated.Text style={[style, { transform: [{ scale: pop }] }]}>
      {display.toLocaleString('en-US')}
    </Animated.Text>
  )
}
