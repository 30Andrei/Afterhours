import { Feather } from '@expo/vector-icons'
import React, { useEffect, useRef, useState } from 'react'
import { Animated, StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

export function EventSuccessToast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true)
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    Animated.spring(progress, {
      toValue: 1,
      damping: 16,
      stiffness: 180,
      useNativeDriver: true,
    }).start()

    const timer = setTimeout(() => {
      Animated.timing(progress, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setVisible(false)
      })
    }, 2800)

    return () => {
      clearTimeout(timer)
      progress.stopAnimation()
    }
  }, [progress])

  if (!visible) return null

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
          ],
        },
      ]}>
      <View style={styles.icon}>
        <Feather name="check" size={16} color={AfterhoursTheme.textDark} />
      </View>
      <Text style={styles.message}>{message}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.55)',
    backgroundColor: 'rgba(212, 255, 0, 0.12)',
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  message: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
})
