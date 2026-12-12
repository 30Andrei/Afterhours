import { Feather } from '@expo/vector-icons'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { EventDateTimeField } from '@/components/events/EventDateTimeField'
import { EventMapPicker } from '@/components/events/EventMapPicker'
import { AfterhoursTheme } from '@/constants/Colors'
import { haptics } from '@/lib/haptics'
import {
  DATE_TBA_LABEL,
  describeError,
  formatHostedDate,
  normalizeTicketUrl,
  TICKETS_TBA_LABEL,
  type HostedEventDetails,
} from '@/lib/hosting'
import { TrustCheck } from '@/components/business/TrustCheck'

const SUCCESS_HOLD_MS = 3400

type Choice = 'set' | 'tba'

type Change = { label: string; from: string; to: string }

/**
 * Claim confirmation + host details (date and ticket link, either can stay "dropping soon").
 * mode 'claim' also asks the business to confirm, because dropping a claim later needs an admin.
 */
export function ClaimEventSheet({
  visible,
  mode,
  eventName,
  suggestedDate,
  initialHostedAt,
  initialTicketUrl,
  initialDetails,
  onSubmit,
  onClose,
}: {
  visible: boolean
  mode: 'claim' | 'edit'
  eventName: string
  /** The date users proposed; used as the starting value for the picker. */
  suggestedDate: string | null
  initialHostedAt?: string | null
  initialTicketUrl?: string | null
  /** Edit mode: current artist / venue / location, which the host can change too. */
  initialDetails?: HostedEventDetails | null
  onSubmit: (
    hostedAt: Date | null,
    ticketUrl: string | null,
    details?: HostedEventDetails
  ) => Promise<void>
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const [dateChoice, setDateChoice] = useState<Choice>('tba')
  const [date, setDate] = useState(() => new Date())
  const [ticketChoice, setTicketChoice] = useState<Choice>('tba')
  const [ticketUrl, setTicketUrl] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [artist, setArtist] = useState('')
  const [venue, setVenue] = useState('')
  const [coordinate, setCoordinate] = useState<{ latitude: number; longitude: number } | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  // Edit mode: the list of changes waiting for the host's confirmation.
  const [pendingChanges, setPendingChanges] = useState<Change[] | null>(null)
  const editsDetails = mode === 'edit' && !!initialDetails
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Claim mode only: form → processing (ring spins while the server works) → success (check).
  const [phase, setPhase] = useState<'form' | 'processing' | 'success'>('form')
  const [claimed, setClaimed] = useState<{ hostedAt: Date | null; ticketUrl: string | null } | null>(null)
  const successText = useRef(new Animated.Value(0)).current
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!visible) {
      if (closeTimer.current) clearTimeout(closeTimer.current)
      return
    }
    setPhase('form')
    setClaimed(null)
    const startDate = initialHostedAt ?? suggestedDate
    const parsed = startDate ? new Date(startDate) : null
    setDate(parsed && parsed.getTime() > Date.now() ? parsed : new Date(Date.now() + 7 * 86400000))
    setDateChoice(initialHostedAt ? 'set' : mode === 'claim' && suggestedDate ? 'set' : 'tba')
    setTicketUrl(initialTicketUrl ?? '')
    setTicketChoice(initialTicketUrl ? 'set' : 'tba')
    setConfirmed(false)
    setError(null)
    setArtist(initialDetails?.artistName ?? '')
    setVenue(initialDetails?.venueName ?? '')
    setCoordinate(
      initialDetails ? { latitude: initialDetails.latitude, longitude: initialDetails.longitude } : null
    )
    setMapOpen(false)
    setPendingChanges(null)
    // initialDetails is rebuilt by the parent on every render: only reset when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHostedAt, initialTicketUrl, mode, suggestedDate, visible])

  const close = () => {
    if (busy) return
    if (closeTimer.current) clearTimeout(closeTimer.current)
    onClose()
  }

  const submit = async (alreadyConfirmed = false) => {
    if (busy) return
    if (mode === 'claim' && !confirmed) {
      haptics.warning()
      setError('Confirm that your organization is hosting this one.')
      return
    }
    let url: string | null = null
    try {
      url = ticketChoice === 'set' ? normalizeTicketUrl(ticketUrl) : null
      if (ticketChoice === 'set' && !url) throw new Error('Paste the ticket link or pick “Dropping soon”.')
      if (dateChoice === 'set' && date.getTime() < Date.now()) {
        throw new Error('Pick a date in the future.')
      }
    } catch (caught) {
      haptics.error()
      setError(describeError(caught, 'Check the details.'))
      return
    }

    const hostedAt = dateChoice === 'set' ? date : null

    let details: HostedEventDetails | undefined
    if (editsDetails && initialDetails && coordinate) {
      const cleanArtist = artist.trim()
      const cleanVenue = venue.trim()
      if (cleanArtist.length < 2 || cleanArtist.length > 100) {
        haptics.error()
        setError('Artist name must be 2–100 characters.')
        return
      }
      if (cleanVenue.length < 2 || cleanVenue.length > 120) {
        haptics.error()
        setError('Venue name must be 2–120 characters.')
        return
      }
      details = {
        artistName: cleanArtist,
        venueName: cleanVenue,
        latitude: coordinate.latitude,
        longitude: coordinate.longitude,
      }

      if (!alreadyConfirmed) {
        const changes = describeChanges(initialDetails, details, initialHostedAt ?? null, hostedAt)
        const ticketChanged = (initialTicketUrl ?? null) !== url
        if (changes.length === 0 && !ticketChanged) {
          onClose()
          return
        }
        if (changes.length > 0) {
          // Ask before changing the event.
          haptics.warning()
          setError(null)
          setPendingChanges(changes)
          return
        }
      }
    }

    setBusy(true)
    setError(null)
    if (mode === 'claim') setPhase('processing')
    try {
      await onSubmit(hostedAt, url, details)
      if (mode === 'claim') {
        // TrustCheck plays the success haptic in sync with the check.
        setClaimed({ hostedAt, ticketUrl: url })
        setPhase('success')
        successText.setValue(0)
        Animated.timing(successText, {
          toValue: 1,
          duration: 420,
          delay: 520,
          useNativeDriver: Platform.OS !== 'web',
        }).start()
        closeTimer.current = setTimeout(onClose, SUCCESS_HOLD_MS)
      } else {
        haptics.success()
        onClose()
      }
    } catch (caught) {
      haptics.error()
      setPhase('form')
      setPendingChanges(null)
      setError(describeError(caught, 'Something went wrong.'))
    } finally {
      setBusy(false)
    }
  }

  const finish = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    onClose()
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
          {phase !== 'form' ? (
            <View style={styles.resultWrap} accessibilityLiveRegion="polite">
              <TrustCheck state={phase === 'success' ? 'success' : 'processing'} />
              {phase === 'processing' ? (
                <>
                  <Text style={styles.resultTitle}>LOCKING IT IN…</Text>
                  <Text style={styles.resultSubtitle} numberOfLines={2}>
                    {eventName}
                  </Text>
                </>
              ) : (
                <Animated.View
                  style={[
                    styles.resultText,
                    {
                      opacity: successText,
                      transform: [
                        {
                          translateY: successText.interpolate({
                            inputRange: [0, 1],
                            outputRange: [14, 0],
                          }),
                        },
                      ],
                    },
                  ]}>
                  <Text style={styles.resultTitle}>IT’S YOURS</Text>
                  <Text style={styles.resultSubtitle} numberOfLines={2}>
                    You’re officially hosting {eventName}
                  </Text>
                  <View style={styles.receipt}>
                    <View style={styles.receiptRow}>
                      <Feather
                        name={claimed?.hostedAt ? 'calendar' : 'clock'}
                        size={14}
                        color={claimed?.hostedAt ? AfterhoursTheme.lime : '#FFC94D'}
                      />
                      <Text style={[styles.receiptText, !claimed?.hostedAt && styles.receiptTba]}>
                        {claimed?.hostedAt
                          ? formatHostedDate(claimed.hostedAt.toISOString())
                          : DATE_TBA_LABEL}
                      </Text>
                    </View>
                    <View style={styles.receiptDivider} />
                    <View style={styles.receiptRow}>
                      <Feather
                        name={claimed?.ticketUrl ? 'tag' : 'clock'}
                        size={14}
                        color={claimed?.ticketUrl ? AfterhoursTheme.lime : '#FFC94D'}
                      />
                      <Text
                        style={[styles.receiptText, !claimed?.ticketUrl && styles.receiptTba]}
                        numberOfLines={1}>
                        {claimed?.ticketUrl ? 'Ticket link is live' : TICKETS_TBA_LABEL}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={finish}
                    style={({ pressed }) => [styles.doneButton, pressed && { opacity: 0.85 }]}>
                    <Text style={styles.doneText}>DONE</Text>
                  </Pressable>
                </Animated.View>
              )}
            </View>
          ) : pendingChanges ? (
            <View>
              <View style={styles.headerRow}>
                <View style={styles.headerIcon}>
                  <Feather name="alert-circle" size={16} color={AfterhoursTheme.lime} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>CONFIRM CHANGES</Text>
                  <Text style={styles.subtitle} numberOfLines={1}>
                    {eventName}
                  </Text>
                </View>
              </View>

              <View style={styles.changeList}>
                {pendingChanges.map((change) => (
                  <View key={change.label} style={styles.changeRow}>
                    <Text style={styles.changeLabel}>{change.label}</Text>
                    <Text style={styles.changeFrom} numberOfLines={1}>
                      {change.from}
                    </Text>
                    <View style={styles.changeToRow}>
                      <Feather name="arrow-right" size={13} color={AfterhoursTheme.lime} />
                      <Text style={styles.changeTo} numberOfLines={2}>
                        {change.to}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <Pressable
                onPress={() => void submit(true)}
                disabled={busy}
                style={({ pressed }) => [
                  styles.submit,
                  busy && styles.submitDisabled,
                  pressed && { opacity: 0.85 },
                ]}>
                {busy ? (
                  <ActivityIndicator color={AfterhoursTheme.textDark} />
                ) : (
                  <Text style={styles.submitText}>CONFIRM CHANGES</Text>
                )}
              </Pressable>
              <Pressable
                onPress={() => {
                  if (busy) return
                  haptics.selection()
                  setPendingChanges(null)
                }}
                style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.7 }]}>
                <Text style={styles.backText}>GO BACK</Text>
              </Pressable>
            </View>
          ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.headerRow}>
              <View style={styles.headerIcon}>
                <Feather name={mode === 'claim' ? 'flag' : 'edit-3'} size={16} color={AfterhoursTheme.lime} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{mode === 'claim' ? 'CLAIM THIS NIGHT?' : 'EVENT DETAILS'}</Text>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {eventName}
                </Text>
              </View>
              <Pressable onPress={close} hitSlop={10} accessibilityLabel="Close">
                <Feather name="x" size={20} color={AfterhoursTheme.textSecondary} />
              </Pressable>
            </View>

            {editsDetails ? (
              <>
                <Text style={styles.sectionLabel}>ARTIST</Text>
                <View style={styles.inputRow}>
                  <Feather name="mic" size={16} color={AfterhoursTheme.lime} />
                  <TextInput
                    value={artist}
                    onChangeText={(text) => {
                      setArtist(text)
                      setError(null)
                    }}
                    placeholder="Artist name"
                    placeholderTextColor={AfterhoursTheme.textMuted}
                    maxLength={100}
                    style={styles.input}
                  />
                </View>

                <Text style={styles.sectionLabel}>VENUE</Text>
                <View style={styles.inputRow}>
                  <Feather name="map-pin" size={16} color={AfterhoursTheme.lime} />
                  <TextInput
                    value={venue}
                    onChangeText={(text) => {
                      setVenue(text)
                      setError(null)
                    }}
                    placeholder="Venue name"
                    placeholderTextColor={AfterhoursTheme.textMuted}
                    maxLength={120}
                    style={styles.input}
                  />
                </View>
                <Pressable
                  onPress={() => {
                    haptics.selection()
                    setMapOpen((open) => !open)
                  }}
                  style={({ pressed }) => [styles.mapToggle, pressed && { opacity: 0.7 }]}>
                  <Feather name={mapOpen ? 'chevron-up' : 'navigation'} size={13} color={AfterhoursTheme.lime} />
                  <Text style={styles.mapToggleText}>
                    {mapOpen ? 'HIDE MAP' : 'MOVE THE PIN ON THE MAP'}
                  </Text>
                </Pressable>
                {mapOpen ? (
                  <>
                    <Text style={styles.tbaHint}>Tap the map to place the pin at the new venue.</Text>
                    <View style={[styles.mapWrap, styles.fieldGap]}>
                      <EventMapPicker onSelect={setCoordinate} />
                    </View>
                    {coordinate &&
                    initialDetails &&
                    locationMoved(initialDetails, coordinate) ? (
                      <Text style={styles.pinText}>
                        New pin: {coordinate.latitude.toFixed(5)}, {coordinate.longitude.toFixed(5)}
                      </Text>
                    ) : null}
                  </>
                ) : null}
              </>
            ) : null}

            <Text style={styles.sectionLabel}>WHEN IS IT GOING DOWN?</Text>
            <ChoiceToggle
              value={dateChoice}
              setLabel="SET THE DATE"
              tbaLabel="DROPPING SOON"
              onChange={setDateChoice}
            />
            {dateChoice === 'set' ? (
              <View style={styles.fieldGap}>
                <EventDateTimeField value={date} onChange={setDate} />
              </View>
            ) : (
              <Text style={styles.tbaHint}>
                People will see “Date dropping soon” until you lock it in.
              </Text>
            )}

            <Text style={styles.sectionLabel}>TICKETS</Text>
            <ChoiceToggle
              value={ticketChoice}
              setLabel="ADD LINK"
              tbaLabel="DROPPING SOON"
              onChange={setTicketChoice}
            />
            {ticketChoice === 'set' ? (
              <View style={[styles.inputRow, styles.fieldGap]}>
                <Feather name="link" size={16} color={AfterhoursTheme.lime} />
                <TextInput
                  value={ticketUrl}
                  onChangeText={(text) => {
                    setTicketUrl(text)
                    setError(null)
                  }}
                  placeholder="iabilet.ro/your-event"
                  placeholderTextColor={AfterhoursTheme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={styles.input}
                />
              </View>
            ) : (
              <Text style={styles.tbaHint}>
                The ticket button shows “Tickets dropping soon” until you add the link.
              </Text>
            )}

            {mode === 'claim' ? (
              <>
                <View style={styles.warning}>
                  <Feather name="alert-triangle" size={15} color="#FFC94D" />
                  <Text style={styles.warningText}>
                    Once you claim it, it’s on you. Dropping it later needs a written request that an
                    admin has to approve.
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    haptics.selection()
                    setConfirmed((current) => !current)
                    setError(null)
                  }}
                  style={styles.confirmRow}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: confirmed }}>
                  <View style={[styles.checkbox, confirmed && styles.checkboxOn]}>
                    {confirmed ? <Feather name="check" size={14} color={AfterhoursTheme.textDark} /> : null}
                  </View>
                  <Text style={styles.confirmText}>Yes, we’re hosting this one.</Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.tbaHint}>You can come back and update these anytime.</Text>
            )}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              onPress={() => void submit()}
              disabled={busy || (mode === 'claim' && !confirmed)}
              style={({ pressed }) => [
                styles.submit,
                (busy || (mode === 'claim' && !confirmed)) && styles.submitDisabled,
                pressed && { opacity: 0.85 },
              ]}>
              {busy ? (
                <ActivityIndicator color={AfterhoursTheme.textDark} />
              ) : (
                <Text style={styles.submitText}>
                  {mode === 'claim' ? 'CLAIM IT' : editsDetails ? 'REVIEW CHANGES' : 'SAVE DETAILS'}
                </Text>
              )}
            </Pressable>
          </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function locationMoved(
  before: { latitude: number; longitude: number },
  after: { latitude: number; longitude: number }
) {
  return (
    Math.abs(before.latitude - after.latitude) > 0.00001 ||
    Math.abs(before.longitude - after.longitude) > 0.00001
  )
}

/** Human-readable list of what the host is about to change (same rules as the server). */
function describeChanges(
  before: HostedEventDetails,
  after: HostedEventDetails,
  hostedAtBefore: string | null,
  hostedAtAfter: Date | null
): Change[] {
  const changes: Change[] = []
  const beforeTime = hostedAtBefore ? Date.parse(hostedAtBefore) : null
  const afterTime = hostedAtAfter ? hostedAtAfter.getTime() : null
  if (beforeTime !== afterTime) {
    changes.push({
      label: 'DATE',
      from: formatHostedDate(hostedAtBefore),
      to: formatHostedDate(hostedAtAfter ? hostedAtAfter.toISOString() : null),
    })
  }
  if (before.venueName !== after.venueName) {
    changes.push({ label: 'VENUE', from: before.venueName, to: after.venueName })
  } else if (locationMoved(before, after)) {
    changes.push({ label: 'LOCATION', from: 'Previous pin', to: 'New pin on the map' })
  }
  if (before.artistName !== after.artistName) {
    changes.push({ label: 'ARTIST', from: before.artistName, to: after.artistName })
  }
  return changes
}

function ChoiceToggle({
  value,
  setLabel,
  tbaLabel,
  onChange,
}: {
  value: Choice
  setLabel: string
  tbaLabel: string
  onChange: (value: Choice) => void
}) {
  return (
    <View style={styles.toggle}>
      {(['set', 'tba'] as const).map((item) => {
        const active = value === item
        return (
          <Pressable
            key={item}
            onPress={() => {
              if (active) return
              haptics.selection()
              onChange(item)
            }}
            style={[styles.toggleItem, active && styles.toggleItemActive]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}>
            <Feather
              name={item === 'set' ? 'check-circle' : 'clock'}
              size={13}
              color={active ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
            />
            <Text style={[styles.toggleText, active && styles.toggleTextActive]}>
              {item === 'set' ? setLabel : tbaLabel}
            </Text>
          </Pressable>
        )
      })}
    </View>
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
    maxHeight: '92%',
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,255,0,0.1)',
  },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 17, fontWeight: '900', letterSpacing: 0.5 },
  subtitle: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 2 },
  sectionLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 8,
  },
  toggle: { flexDirection: 'row', gap: 8 },
  toggleItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  toggleItemActive: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  toggleText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  toggleTextActive: { color: AfterhoursTheme.textDark },
  fieldGap: { marginTop: 10 },
  tbaHint: { color: AfterhoursTheme.textMuted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  inputRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
  input: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 14, height: 46 },
  warning: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,201,77,0.35)',
    backgroundColor: 'rgba(255,201,77,0.08)',
  },
  warningText: { flex: 1, color: '#FFE3A3', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  confirmText: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  error: { color: '#FF8888', fontSize: 12, fontWeight: '700', marginTop: 12 },
  submit: {
    marginTop: 16,
    marginBottom: 4,
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  submitDisabled: { opacity: 0.4 },
  mapToggle: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10, alignSelf: 'flex-start' },
  mapToggleText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  mapWrap: { height: 220, borderRadius: 14, overflow: 'hidden' },
  pinText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '700', marginTop: 6 },
  changeList: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 14,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  changeRow: {
    padding: 12,
    gap: 3,
    borderBottomWidth: 1,
    borderBottomColor: AfterhoursTheme.border,
  },
  changeLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  changeFrom: {
    color: AfterhoursTheme.textMuted,
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  changeToRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  changeTo: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  backButton: { alignItems: 'center', paddingVertical: 14 },
  backText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  resultWrap: { alignItems: 'center', paddingTop: 4, paddingBottom: 8 },
  resultText: { alignItems: 'center', alignSelf: 'stretch' },
  resultTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 1,
    marginTop: -6,
  },
  resultSubtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 12,
  },
  receipt: {
    alignSelf: 'stretch',
    marginTop: 20,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  receiptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  receiptDivider: { height: 1, backgroundColor: AfterhoursTheme.border, marginVertical: 11 },
  receiptText: { flex: 1, color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '800' },
  receiptTba: { color: '#FFC94D', letterSpacing: 0.5 },
  doneButton: {
    alignSelf: 'stretch',
    marginTop: 16,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  doneText: { color: AfterhoursTheme.textDark, fontSize: 15, fontWeight: '900', letterSpacing: 1 },
  submitText: { color: AfterhoursTheme.textDark, fontSize: 15, fontWeight: '900', letterSpacing: 0.8 },
})
