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
import { adjustUserPoints, adminErrorMessage } from '@/lib/admin'
import { haptics } from '@/lib/haptics'

const QUICK_AMOUNTS = [10, 50, 100, 500]

/** Admin-only: give or remove points from a user. */
export function AdminPointsSheet({
  visible,
  profileId,
  displayName,
  currentPoints,
  onClose,
  onUpdated,
}: {
  visible: boolean
  profileId: string
  displayName: string
  currentPoints: number
  onClose: () => void
  onUpdated: (nextPoints: number) => void
}) {
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState<'add' | 'remove'>('add')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    setMode('add')
    setAmount('')
    setReason('')
    setError(null)
  }, [visible])

  const value = Number.parseInt(amount, 10)
  const valid = Number.isFinite(value) && value > 0 && value <= 1000000
  const preview = valid
    ? mode === 'add'
      ? currentPoints + value
      : Math.max(0, currentPoints - value)
    : currentPoints

  const submit = async () => {
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      const next = await adjustUserPoints(profileId, mode === 'add' ? value : -value, reason)
      haptics.success()
      onUpdated(next ?? preview)
      onClose()
    } catch (caught) {
      haptics.error()
      setError(adminErrorMessage(caught, 'Could not update points.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={() => {
        if (!busy) onClose()
      }}>
      <Pressable
        style={styles.backdrop}
        onPress={() => {
          if (!busy) onClose()
        }}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.wrap}
        pointerEvents="box-none">
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>ADMIN · POINTS</Text>
              <Text style={styles.title} numberOfLines={1}>
                {displayName}
              </Text>
            </View>
            <Pressable onPress={onClose} disabled={busy} hitSlop={10} accessibilityLabel="Close">
              <Feather name="x" size={20} color={AfterhoursTheme.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.balanceRow}>
            <View>
              <Text style={styles.balanceLabel}>NOW</Text>
              <Text style={styles.balanceValue}>{currentPoints.toLocaleString('en-US')}</Text>
            </View>
            <Feather name="arrow-right" size={18} color={AfterhoursTheme.textMuted} />
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.balanceLabel}>AFTER</Text>
              <Text
                style={[
                  styles.balanceValue,
                  valid && { color: mode === 'add' ? AfterhoursTheme.lime : '#FF8888' },
                ]}>
                {preview.toLocaleString('en-US')}
              </Text>
            </View>
          </View>

          <View style={styles.segment}>
            {(['add', 'remove'] as const).map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  haptics.selection()
                  setMode(item)
                }}
                style={[
                  styles.segmentItem,
                  mode === item && (item === 'add' ? styles.segmentAdd : styles.segmentRemove),
                ]}>
                <Feather
                  name={item === 'add' ? 'plus' : 'minus'}
                  size={14}
                  color={mode === item ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
                />
                <Text style={[styles.segmentText, mode === item && styles.segmentTextActive]}>
                  {item === 'add' ? 'GIVE POINTS' : 'REMOVE POINTS'}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={amount}
            onChangeText={(text) => setAmount(text.replace(/[^0-9]/g, '').slice(0, 7))}
            keyboardType="number-pad"
            placeholder="Amount"
            placeholderTextColor={AfterhoursTheme.textMuted}
            style={[styles.input, styles.amountInput]}
          />
          <View style={styles.chips}>
            {QUICK_AMOUNTS.map((quick) => (
              <Pressable
                key={quick}
                onPress={() => {
                  haptics.selection()
                  setAmount(String(quick))
                }}
                style={styles.chip}>
                <Text style={styles.chipText}>{quick}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Reason (optional, saved in the admin log)"
            placeholderTextColor={AfterhoursTheme.textMuted}
            maxLength={200}
            style={styles.input}
          />

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() => void submit()}
            disabled={!valid || busy}
            style={({ pressed }) => [
              styles.submit,
              mode === 'remove' && styles.submitRemove,
              (!valid || busy) && styles.disabled,
              pressed && { opacity: 0.85 },
            ]}>
            {busy ? (
              <ActivityIndicator color={mode === 'add' ? AfterhoursTheme.textDark : '#FFFFFF'} />
            ) : (
              <Text style={[styles.submitText, mode === 'remove' && { color: '#FFFFFF' }]}>
                {mode === 'add' ? `GIVE ${valid ? value : ''} POINTS` : `REMOVE ${valid ? value : ''} POINTS`}
              </Text>
            )}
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
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 2 },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  balanceLabel: { color: AfterhoursTheme.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  balanceValue: { color: AfterhoursTheme.textPrimary, fontSize: 26, fontWeight: '900', marginTop: 2 },
  segment: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  segmentAdd: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  segmentRemove: { backgroundColor: '#FF8888', borderColor: '#FF8888' },
  segmentText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  segmentTextActive: { color: AfterhoursTheme.textDark },
  input: {
    marginTop: 12,
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
  },
  amountInput: { height: 56, fontSize: 24, fontWeight: '900' },
  chips: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  chipText: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '800' },
  error: { color: '#FF8888', fontSize: 12, fontWeight: '700', marginTop: 10 },
  submit: {
    marginTop: 14,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  submitRemove: { backgroundColor: '#E5484D' },
  disabled: { opacity: 0.4 },
  submitText: { color: AfterhoursTheme.textDark, fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
})
