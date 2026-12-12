import { Feather } from '@expo/vector-icons'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AfterhoursTheme } from '@/constants/Colors'
import { haptics } from '@/lib/haptics'

type Step = 'amount' | 'confirm' | 'success'

type HypeSheetProps = {
  visible: boolean
  eventName: string
  availablePoints: number
  alreadyInvested: number
  /** Commits the investment. Resolves with the remaining balance, rejects with a readable error. */
  onConfirm: (amount: number) => Promise<number>
  /** Called once the sheet has fully slid away. `investedAmount` is set when points were invested. */
  onClosed: (investedAmount: number | null) => void
}

const QUICK_AMOUNTS = [10, 50, 100] as const
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'] as const
const MAX_DIGITS = 9
const SUCCESS_HOLD_MS = 2000
const SHEET_OFFSET = 700

const formatPoints = (value: number) => value.toLocaleString('en-US')

export function HypeSheet({
  visible,
  eventName,
  availablePoints,
  alreadyInvested,
  onConfirm,
  onClosed,
}: HypeSheetProps) {
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(visible)
  const [step, setStep] = useState<Step>('amount')
  const [rawAmount, setRawAmount] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [balanceAfter, setBalanceAfter] = useState(0)

  const sheetY = useRef(new Animated.Value(SHEET_OFFSET)).current
  const backdrop = useRef(new Animated.Value(0)).current
  const shake = useRef(new Animated.Value(0)).current
  const amountPop = useRef(new Animated.Value(1)).current
  const stepFade = useRef(new Animated.Value(1)).current
  const success = useRef(new Animated.Value(0)).current
  const ring = useRef(new Animated.Value(0)).current
  const investedRef = useRef<number | null>(null)
  const closingRef = useRef(false)
  const successTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const amount = rawAmount ? Number(rawAmount) : 0
  const exceedsBalance = amount > availablePoints
  const validAmount = Number.isSafeInteger(amount) && amount >= 1 && !exceedsBalance

  // Open: reset state and slide in
  useEffect(() => {
    if (!visible) return
    setMounted(true)
    setStep('amount')
    setRawAmount('')
    setError(null)
    setSending(false)
    investedRef.current = null
    closingRef.current = false
    sheetY.setValue(SHEET_OFFSET)
    backdrop.setValue(0)
    stepFade.setValue(1)
    success.setValue(0)
    ring.setValue(0)
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(sheetY, {
        toValue: 0,
        damping: 22,
        stiffness: 210,
        mass: 0.9,
        useNativeDriver: true,
      }),
    ]).start()
  }, [visible, backdrop, ring, sheetY, stepFade, success])

  useEffect(
    () => () => {
      if (successTimer.current) clearTimeout(successTimer.current)
    },
    []
  )

  const close = useCallback(() => {
    if (closingRef.current) return
    closingRef.current = true
    if (successTimer.current) clearTimeout(successTimer.current)
    Animated.parallel([
      Animated.timing(backdrop, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.timing(sheetY, {
        toValue: SHEET_OFFSET,
        duration: 320,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      setMounted(false)
      onClosed(investedRef.current)
    })
  }, [backdrop, onClosed, sheetY])

  const requestClose = () => {
    if (sending) return
    haptics.light()
    close()
  }

  const goToStep = (next: Step) => {
    Animated.timing(stepFade, { toValue: 0, duration: 110, useNativeDriver: true }).start(() => {
      setStep(next)
      Animated.timing(stepFade, { toValue: 1, duration: 180, useNativeDriver: true }).start()
    })
  }

  const runShake = () => {
    shake.setValue(0)
    Animated.sequence([
      Animated.timing(shake, { toValue: 1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: -1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 1, duration: 50, useNativeDriver: true }),
      Animated.timing(shake, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start()
  }

  const popAmount = () => {
    amountPop.setValue(0.94)
    Animated.spring(amountPop, {
      toValue: 1,
      damping: 9,
      stiffness: 320,
      useNativeDriver: true,
    }).start()
  }

  const updateAmount = (next: string) => {
    const normalized = next.replace(/^0+/, '')
    if (normalized.length > MAX_DIGITS) {
      haptics.error()
      runShake()
      return
    }
    setError(null)
    setRawAmount(normalized)
    popAmount()
    if (normalized && Number(normalized) > availablePoints && !(Number(rawAmount) > availablePoints)) {
      haptics.error()
      runShake()
    } else {
      haptics.selection()
    }
  }

  const handleKey = (key: (typeof KEYPAD)[number]) => {
    if (key === '') return
    if (key === 'back') {
      if (!rawAmount) return
      updateAmount(rawAmount.slice(0, -1))
      return
    }
    updateAmount(rawAmount + key)
  }

  const handleContinue = () => {
    if (!validAmount) {
      haptics.error()
      runShake()
      return
    }
    haptics.medium()
    setError(null)
    goToStep('confirm')
  }

  const handleConfirm = async () => {
    if (sending || !validAmount) return
    haptics.heavy()
    setSending(true)
    setError(null)
    try {
      const remaining = await onConfirm(amount)
      investedRef.current = amount
      setBalanceAfter(remaining)
      setSending(false)
      goToStep('success')
      haptics.success()
      success.setValue(0)
      ring.setValue(0)
      Animated.parallel([
        Animated.spring(success, {
          toValue: 1,
          damping: 11,
          stiffness: 170,
          useNativeDriver: true,
        }),
        Animated.timing(ring, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start()
      successTimer.current = setTimeout(close, SUCCESS_HOLD_MS)
    } catch (caught) {
      setSending(false)
      haptics.error()
      setError(caught instanceof Error ? caught.message : 'Could not invest your points. Try again.')
    }
  }

  if (!mounted) return null

  const shakeX = shake.interpolate({ inputRange: [-1, 1], outputRange: [-10, 10] })
  const afterBalance = Math.max(0, availablePoints - amount)

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={requestClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={step === 'success' ? close : requestClose}
            accessibilityLabel="Close"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: Math.max(insets.bottom, 16) + 8, transform: [{ translateY: sheetY }] },
          ]}>
          <View style={styles.handle} />

          <Animated.View style={{ opacity: stepFade }}>
            {step === 'amount' ? (
              <>
                <View style={styles.header}>
                  <View style={styles.headerText}>
                    <Text style={styles.eyebrow}>HYPE IT UP</Text>
                    <Text style={styles.headerTitle} numberOfLines={1}>
                      {eventName}
                    </Text>
                  </View>
                  <Pressable onPress={requestClose} style={styles.closeButton} hitSlop={10}>
                    <Feather name="x" size={18} color={AfterhoursTheme.textPrimary} />
                  </Pressable>
                </View>

                <Animated.View
                  style={[
                    styles.amountBlock,
                    { transform: [{ translateX: shakeX }, { scale: amountPop }] },
                  ]}>
                  <View style={styles.amountRow}>
                    <Text
                      style={[
                        styles.amountValue,
                        !rawAmount && styles.amountPlaceholder,
                        exceedsBalance && styles.amountError,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit>
                      {rawAmount ? formatPoints(amount) : '0'}
                    </Text>
                    <Text style={[styles.amountUnit, exceedsBalance && styles.amountError]}>PTS</Text>
                  </View>
                  <View style={[styles.balancePill, exceedsBalance && styles.balancePillError]}>
                    <Feather
                      name={exceedsBalance ? 'alert-circle' : 'credit-card'}
                      size={12}
                      color={exceedsBalance ? '#FF8888' : AfterhoursTheme.textSecondary}
                    />
                    <Text style={[styles.balancePillText, exceedsBalance && styles.amountError]}>
                      {exceedsBalance
                        ? `Only ${formatPoints(availablePoints)} pts available`
                        : amount > 0
                          ? `${formatPoints(afterBalance)} pts left after this`
                          : `Balance: ${formatPoints(availablePoints)} pts`}
                    </Text>
                  </View>
                </Animated.View>

                <View style={styles.quickRow}>
                  {QUICK_AMOUNTS.map((value) => {
                    const disabled = value > availablePoints
                    return (
                      <Pressable
                        key={value}
                        disabled={disabled}
                        onPress={() => updateAmount(String(value))}
                        style={({ pressed }) => [
                          styles.quickChip,
                          amount === value && styles.quickChipActive,
                          disabled && styles.quickChipDisabled,
                          pressed && styles.pressed,
                        ]}>
                        <Text style={[styles.quickChipText, amount === value && styles.quickChipTextActive]}>
                          {value}
                        </Text>
                      </Pressable>
                    )
                  })}
                  <Pressable
                    disabled={availablePoints < 1}
                    onPress={() => updateAmount(String(availablePoints))}
                    style={({ pressed }) => [
                      styles.quickChip,
                      amount === availablePoints && availablePoints > 0 && styles.quickChipActive,
                      availablePoints < 1 && styles.quickChipDisabled,
                      pressed && styles.pressed,
                    ]}>
                    <Text
                      style={[
                        styles.quickChipText,
                        amount === availablePoints && availablePoints > 0 && styles.quickChipTextActive,
                      ]}>
                      MAX
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.keypad}>
                  {KEYPAD.map((key, index) => (
                    <Pressable
                      key={`${key}-${index}`}
                      disabled={key === ''}
                      onPress={() => handleKey(key)}
                      onLongPress={key === 'back' ? () => updateAmount('') : undefined}
                      accessibilityLabel={key === 'back' ? 'Delete digit' : key || undefined}
                      style={({ pressed }) => [styles.key, pressed && key !== '' && styles.keyPressed]}>
                      {key === 'back' ? (
                        <Feather name="delete" size={22} color={AfterhoursTheme.textPrimary} />
                      ) : (
                        <Text style={styles.keyText}>{key}</Text>
                      )}
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  onPress={handleContinue}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    !validAmount && styles.primaryButtonDisabled,
                    pressed && validAmount && styles.primaryButtonPressed,
                  ]}>
                  <Feather name="zap" size={16} color={AfterhoursTheme.textDark} />
                  <Text style={styles.primaryButtonText}>
                    {validAmount ? `HYPE WITH ${formatPoints(amount)} PTS` : 'CHOOSE AN AMOUNT'}
                  </Text>
                </Pressable>
              </>
            ) : null}

            {step === 'confirm' ? (
              <View style={styles.confirmWrap}>
                <View style={styles.confirmIcon}>
                  <Feather name="zap" size={28} color={AfterhoursTheme.textDark} />
                </View>
                <Text style={styles.confirmEyebrow}>ARE YOU SURE?</Text>
                <Text style={styles.confirmAmount}>{formatPoints(amount)} PTS</Text>
                <Text style={styles.confirmTarget} numberOfLines={2}>
                  into {eventName}
                </Text>

                <View style={styles.receipt}>
                  <ReceiptRow
                    label="Your balance"
                    from={formatPoints(availablePoints)}
                    to={formatPoints(afterBalance)}
                  />
                  <View style={styles.receiptDivider} />
                  <ReceiptRow
                    label="Your hype on this event"
                    from={formatPoints(alreadyInvested)}
                    to={formatPoints(alreadyInvested + amount)}
                    highlight
                  />
                </View>

                <View style={styles.warning}>
                  <Feather name="info" size={13} color={AfterhoursTheme.textSecondary} />
                  <Text style={styles.warningText}>
                    Points are final. They stay on the event even if you can’t make it.
                  </Text>
                </View>

                {error ? <Text style={styles.errorText}>{error}</Text> : null}

                <Pressable
                  disabled={sending}
                  onPress={() => void handleConfirm()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    sending && styles.primaryButtonDisabled,
                    pressed && !sending && styles.primaryButtonPressed,
                  ]}>
                  {sending ? (
                    <ActivityIndicator color={AfterhoursTheme.textDark} />
                  ) : (
                    <Text style={styles.primaryButtonText}>YES, HYPE IT</Text>
                  )}
                </Pressable>
                <Pressable
                  disabled={sending}
                  onPress={() => {
                    haptics.light()
                    setError(null)
                    goToStep('amount')
                  }}
                  style={({ pressed }) => [styles.ghostButton, pressed && styles.pressed]}>
                  <Text style={styles.ghostButtonText}>BACK</Text>
                </Pressable>
              </View>
            ) : null}

            {step === 'success' ? (
              <Pressable onPress={close} style={styles.successWrap} accessibilityLiveRegion="polite">
                <View style={styles.successBadgeArea}>
                  <Animated.View
                    style={[
                      styles.successRing,
                      {
                        opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
                        transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 2.3] }) }],
                      },
                    ]}
                  />
                  <Animated.View
                    style={[
                      styles.successRing,
                      {
                        opacity: ring.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.5, 0] }),
                        transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.7] }) }],
                      },
                    ]}
                  />
                  <Animated.View
                    style={[
                      styles.successBadge,
                      {
                        transform: [
                          { scale: success.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) },
                          {
                            rotate: success.interpolate({
                              inputRange: [0, 1],
                              outputRange: ['-25deg', '0deg'],
                            }),
                          },
                        ],
                      },
                    ]}>
                    <Feather name="check" size={46} color={AfterhoursTheme.textDark} />
                  </Animated.View>
                </View>

                <Animated.View
                  style={{
                    alignItems: 'center',
                    opacity: success,
                    transform: [
                      { translateY: success.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
                    ],
                  }}>
                  <Text style={styles.successAmount}>+{formatPoints(investedRef.current ?? amount)} PTS</Text>
                  <Text style={styles.successTitle}>HYPE SENT</Text>
                  <Text style={styles.successHint} numberOfLines={2}>
                    {eventName} just got louder. {formatPoints(balanceAfter)} pts left in your balance.
                  </Text>
                </Animated.View>
              </Pressable>
            ) : null}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  )
}

function ReceiptRow({
  label,
  from,
  to,
  highlight,
}: {
  label: string
  from: string
  to: string
  highlight?: boolean
}) {
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptLabel}>{label}</Text>
      <View style={styles.receiptValues}>
        <Text style={styles.receiptFrom}>{from}</Text>
        <Feather name="arrow-right" size={12} color={AfterhoursTheme.textMuted} />
        <Text style={[styles.receiptTo, highlight && styles.receiptToHighlight]}>{to}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0, 0, 0, 0.72)' },
  sheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: AfterhoursTheme.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: AfterhoursTheme.border,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#3A3A3D',
    marginBottom: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, gap: 2 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  headerTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 17,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  amountBlock: { alignItems: 'center', paddingTop: 22, paddingBottom: 16, gap: 12 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, maxWidth: '100%' },
  amountValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 68,
    fontWeight: '900',
    letterSpacing: -2,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  amountPlaceholder: { color: '#3A3A3D' },
  amountUnit: { color: AfterhoursTheme.lime, fontSize: 20, fontWeight: '900', letterSpacing: 0.5 },
  amountError: { color: '#FF8888' },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  balancePillError: { backgroundColor: 'rgba(255, 136, 136, 0.1)' },
  balancePillText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  quickChip: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  quickChipActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.12)' },
  quickChipDisabled: { opacity: 0.35 },
  quickChipText: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '900' },
  quickChipTextActive: { color: AfterhoursTheme.lime },
  keypad: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 },
  key: {
    width: '33.333%',
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  keyPressed: { backgroundColor: AfterhoursTheme.surfaceElevated },
  keyText: { color: AfterhoursTheme.textPrimary, fontSize: 26, fontWeight: '700' },
  primaryButton: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 18,
    backgroundColor: AfterhoursTheme.lime,
  },
  primaryButtonPressed: { backgroundColor: AfterhoursTheme.limePressed, transform: [{ scale: 0.98 }] },
  primaryButtonDisabled: { opacity: 0.4 },
  primaryButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  ghostButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  ghostButtonText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  pressed: { opacity: 0.7 },
  confirmWrap: { alignItems: 'stretch', paddingTop: 8 },
  confirmIcon: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    marginBottom: 14,
  },
  confirmEyebrow: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  confirmAmount: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 46,
    fontWeight: '900',
    letterSpacing: -1,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  confirmTarget: {
    color: AfterhoursTheme.lime,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    textTransform: 'uppercase',
    marginTop: 2,
  },
  receipt: {
    marginTop: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    paddingHorizontal: 14,
  },
  receiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    gap: 10,
  },
  receiptDivider: { height: 1, backgroundColor: AfterhoursTheme.border },
  receiptLabel: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  receiptValues: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  receiptFrom: { color: AfterhoursTheme.textMuted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  receiptTo: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  receiptToHighlight: { color: AfterhoursTheme.lime },
  warning: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 14, marginBottom: 16 },
  warningText: { flex: 1, color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 17 },
  errorText: { color: '#FF8888', fontSize: 12, lineHeight: 17, marginBottom: 12, textAlign: 'center' },
  successWrap: { alignItems: 'center', paddingTop: 26, paddingBottom: 30 },
  successBadgeArea: { width: 170, height: 170, alignItems: 'center', justifyContent: 'center' },
  successRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: AfterhoursTheme.lime,
  },
  successBadge: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  successAmount: {
    color: AfterhoursTheme.lime,
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
    marginTop: 8,
  },
  successTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.4,
    marginTop: 4,
  },
  successHint: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 12,
  },
})
