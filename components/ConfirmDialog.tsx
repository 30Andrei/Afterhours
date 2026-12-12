import { Feather } from '@expo/vector-icons'
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

type ConfirmDialogProps = {
  visible: boolean
  icon?: React.ComponentProps<typeof Feather>['name']
  title: string
  message: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

/** Centered in-app confirmation (Alert.alert is a no-op on web). */
export function ConfirmDialog({
  visible,
  icon = 'alert-circle',
  title,
  message,
  confirmLabel,
  cancelLabel = 'CANCEL',
  destructive,
  busy,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [mounted, setMounted] = useState(visible)
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (visible) {
      setMounted(true)
      Animated.spring(progress, {
        toValue: 1,
        damping: 18,
        stiffness: 240,
        useNativeDriver: true,
      }).start()
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 160, useNativeDriver: true }).start(() =>
        setMounted(false)
      )
    }
  }, [visible, mounted, progress])

  if (!mounted) return null

  const accent = destructive ? '#FF8888' : AfterhoursTheme.lime

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={onCancel}>
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={busy ? undefined : onCancel} />
        <Animated.View
          style={[
            styles.dialog,
            {
              opacity: progress,
              transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
            },
          ]}>
          <View style={[styles.iconWrap, { borderColor: accent }]}>
            <Feather name={icon} size={22} color={accent} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            disabled={busy}
            onPress={onConfirm}
            style={({ pressed }) => [
              styles.confirm,
              destructive ? styles.confirmDestructive : styles.confirmPrimary,
              pressed && styles.pressed,
            ]}>
            {busy ? (
              <ActivityIndicator color={destructive ? '#FF8888' : AfterhoursTheme.textDark} />
            ) : (
              <Text style={[styles.confirmText, destructive && styles.confirmTextDestructive]}>
                {confirmLabel}
              </Text>
            )}
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={onCancel}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'stretch',
    padding: 22,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  iconWrap: {
    alignSelf: 'center',
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  message: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  error: { color: '#FF8888', fontSize: 12, lineHeight: 17, textAlign: 'center', marginBottom: 12 },
  confirm: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  confirmPrimary: { backgroundColor: AfterhoursTheme.lime },
  confirmDestructive: {
    borderWidth: 1,
    borderColor: 'rgba(255, 136, 136, 0.5)',
    backgroundColor: 'rgba(255, 136, 136, 0.1)',
  },
  confirmText: { color: AfterhoursTheme.textDark, fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  confirmTextDestructive: { color: '#FF8888' },
  cancel: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  cancelText: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  pressed: { opacity: 0.75 },
})
