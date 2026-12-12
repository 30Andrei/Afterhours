import { Feather } from '@expo/vector-icons'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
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
import { haptics } from '@/lib/haptics'
import { describeError } from '@/lib/hosting'

const MIN_LENGTH = 20

/** A business asks an admin to let it drop a claimed event. */
export function DropRequestSheet({
  visible,
  eventName,
  onSubmit,
  onClose,
}: {
  visible: boolean
  eventName: string
  onSubmit: (reason: string) => Promise<void>
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    setReason('')
    setError(null)
  }, [visible])

  const length = reason.trim().length
  const ready = length >= MIN_LENGTH

  const close = () => {
    if (!busy) onClose()
  }

  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(reason)
      haptics.success()
      onClose()
    } catch (caught) {
      haptics.error()
      setError(describeError(caught, 'Could not send the request.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.wrap}
        pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={styles.headerIcon}>
              <Feather name="log-out" size={16} color="#FF8888" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>ASK TO DROP THIS EVENT</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {eventName}
              </Text>
            </View>
            <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
              <Feather name="x" size={20} color={AfterhoursTheme.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.body}>
            People are counting on this night, so dropping it isn’t instant. Tell the admins what
            happened — they’ll review it and you stay the host until they approve.
          </Text>

          <TextInput
            value={reason}
            onChangeText={(text) => {
              setReason(text)
              setError(null)
            }}
            placeholder="Why can't your organization host this event?"
            placeholderTextColor={AfterhoursTheme.textMuted}
            multiline
            maxLength={1000}
            style={styles.input}
          />
          <Text style={[styles.counter, ready && { color: AfterhoursTheme.lime }]}>
            {ready ? `${length}/1000` : `${MIN_LENGTH - length} more characters`}
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() => void submit()}
            disabled={!ready || busy}
            style={({ pressed }) => [
              styles.submit,
              (!ready || busy) && styles.submitDisabled,
              pressed && { opacity: 0.85 },
            ]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>SEND REQUEST</Text>}
          </Pressable>
        </View>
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
  wrap: { flex: 1, justifyContent: 'flex-end' },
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,136,136,0.12)',
  },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 16, fontWeight: '900', letterSpacing: 0.5 },
  subtitle: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 2 },
  body: { color: AfterhoursTheme.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 14 },
  input: {
    marginTop: 14,
    minHeight: 110,
    maxHeight: 200,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  counter: { color: AfterhoursTheme.textMuted, fontSize: 11, marginTop: 6, textAlign: 'right' },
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
})
