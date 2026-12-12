import { Feather } from '@expo/vector-icons'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AfterhoursTheme } from '@/constants/Colors'
import { REPORT_REASONS, type ReportReason } from '@/lib/admin'
import { haptics } from '@/lib/haptics'
import { describeError } from '@/lib/hosting'

const USE_NATIVE_DRIVER = Platform.OS !== 'web'

/** Bottom sheet for reporting an event: pick a reason, optional note, send. */
export function ReportSheet({
  visible,
  eventName,
  onSubmit,
  onClose,
}: {
  visible: boolean
  eventName: string
  onSubmit: (reason: ReportReason, details: string) => Promise<void>
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(visible)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const progress = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (visible) {
      setMounted(true)
      setReason(null)
      setDetails('')
      setError(null)
      setSent(false)
      Animated.timing(progress, { toValue: 1, duration: 240, useNativeDriver: USE_NATIVE_DRIVER }).start()
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: 200, useNativeDriver: USE_NATIVE_DRIVER }).start(
        () => setMounted(false)
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const close = () => {
    if (busy) return
    onClose()
  }

  const submit = async () => {
    if (!reason || busy) return
    if (reason === 'other' && !details.trim()) {
      setError('Tell us briefly what is wrong.')
      haptics.error()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSubmit(reason, details)
      haptics.success()
      setSent(true)
      setTimeout(onClose, 1600)
    } catch (caught) {
      haptics.error()
      setError(describeError(caught, 'Could not send the report.'))
    } finally {
      setBusy(false)
    }
  }

  if (!mounted) return null

  return (
    <Modal transparent visible animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
      </Animated.View>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.sheetWrap}
        pointerEvents="box-none">
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            {
              transform: [
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [500, 0] }) },
              ],
            },
          ]}>
          <View style={styles.handle} />

          {sent ? (
            <View style={styles.sentState}>
              <View style={styles.sentIcon}>
                <Feather name="check" size={26} color={AfterhoursTheme.textDark} />
              </View>
              <Text style={styles.title}>THANKS FOR TELLING US</Text>
              <Text style={styles.subtitle}>An admin will review this event.</Text>
            </View>
          ) : (
            <>
              <View style={styles.headerRow}>
                <View style={styles.headerIcon}>
                  <Feather name="flag" size={16} color="#FF8888" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>REPORT EVENT</Text>
                  <Text style={styles.subtitle} numberOfLines={1}>
                    {eventName}
                  </Text>
                </View>
                <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
                  <Feather name="x" size={20} color={AfterhoursTheme.textSecondary} />
                </Pressable>
              </View>

              <Text style={styles.question}>What is wrong with this event?</Text>
              <View style={styles.reasons}>
                {REPORT_REASONS.map((item) => {
                  const selected = reason === item.value
                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => {
                        haptics.selection()
                        setReason(item.value)
                        setError(null)
                      }}
                      style={[styles.reason, selected && styles.reasonSelected]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}>
                      <View style={[styles.radio, selected && styles.radioSelected]}>
                        {selected ? <View style={styles.radioDot} /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.reasonLabel}>{item.label}</Text>
                        <Text style={styles.reasonHint}>{item.hint}</Text>
                      </View>
                    </Pressable>
                  )
                })}
              </View>

              <TextInput
                value={details}
                onChangeText={setDetails}
                placeholder={reason === 'other' ? 'Describe the problem' : 'Add details (optional)'}
                placeholderTextColor={AfterhoursTheme.textMuted}
                maxLength={500}
                multiline
                style={styles.input}
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable
                onPress={() => void submit()}
                disabled={!reason || busy}
                style={({ pressed }) => [
                  styles.submit,
                  (!reason || busy) && styles.submitDisabled,
                  pressed && { opacity: 0.85 },
                ]}>
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitText}>SEND REPORT</Text>
                )}
              </Pressable>
            </>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 14,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,136,136,0.12)',
  },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900', letterSpacing: 0.6 },
  subtitle: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 2 },
  question: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '800', marginBottom: 10 },
  reasons: { gap: 8 },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  reasonSelected: { borderColor: '#FF8888', backgroundColor: 'rgba(255,136,136,0.08)' },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: '#FF8888' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF8888' },
  reasonLabel: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  reasonHint: { color: AfterhoursTheme.textSecondary, fontSize: 11, marginTop: 2 },
  input: {
    marginTop: 12,
    minHeight: 64,
    maxHeight: 120,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    color: AfterhoursTheme.textPrimary,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  error: { color: '#FF8888', fontSize: 12, fontWeight: '700', marginTop: 10 },
  submit: {
    marginTop: 14,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E5484D',
  },
  submitDisabled: { opacity: 0.4 },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  sentState: { alignItems: 'center', paddingVertical: 28, gap: 6 },
  sentIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    marginBottom: 8,
  },
})
