import { Feather } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { EventSuccessToast } from '@/components/events/EventSuccessToast'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { eventMatchesSelectedCities, resolveEventCity } from '@/lib/cities'
import {
  formatEventDate,
  type EventQuestion,
  type EventRecord,
} from '@/lib/events'
import { supabase } from '@/lib/supabase'
import { LogoHeader } from '@/components/LogoHeader'

const budgetOptions = [
  { value: 'under_50', label: 'Under 50 RON' },
  { value: '50_100', label: '50–100 RON' },
  { value: '100_200', label: '100–200 RON' },
  { value: 'over_200', label: 'Over 200 RON' },
] as const

const arrivalTimeOptions = [
  { value: '17:30:00', label: 'Before 18:00' },
  { value: '19:00:00', label: '18:00–20:00' },
  { value: '21:00:00', label: '20:00–22:00' },
  { value: '23:30:00', label: 'After 22:00' },
] as const

const peopleOptions = ['Just me', '2 people', '3–4 people', '5 or more'] as const
type BudgetValue = (typeof budgetOptions)[number]['value']

type EventRsvp = {
  budget: string
  answers: Record<string, string>
  arrival_time: string | null
  vitp_tickets: boolean | null
  unforgettable: string | null
}

type DemandSummary = {
  total_rsvps: number
  budget_counts: Record<string, number>
  claimed_by_me?: boolean
  claimed_org_name?: string | null
}

type EventCreator = {
  username: string
  avatar_path: string | null
}

function getPublicArtwork(path: string) {
  return supabase.storage.from('event-artists').getPublicUrl(path).data.publicUrl
}

export default function EventDetailsScreen() {
  const { id, created } = useLocalSearchParams<{ id?: string | string[]; created?: string | string[] }>()
  const eventId = Array.isArray(id) ? id[0] : id
  const createdParam = Array.isArray(created) ? created[0] : created
  const {
    session,
    profile,
    isBusiness,
    activityCities,
    businessVoteThreshold,
    refreshProfile,
  } = useAuth()
  const [event, setEvent] = useState<EventRecord | null>(null)
  const [creator, setCreator] = useState<EventCreator | null>(null)
  const [creatorLoading, setCreatorLoading] = useState(false)
  const [creatorError, setCreatorError] = useState<string | null>(null)
  const [creatorAvatarUrl, setCreatorAvatarUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [rsvp, setRsvp] = useState<EventRsvp | null>(null)
  const [pointsSpent, setPointsSpent] = useState(0)
  const [demandSummary, setDemandSummary] = useState<DemandSummary | null>(null)
  const [claimedLocally, setClaimedLocally] = useState(false)
  const [showRsvpForm, setShowRsvpForm] = useState(false)
  const [budget, setBudget] = useState<BudgetValue | ''>('')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [arrivalTime, setArrivalTime] = useState('')
  const [vitpTickets, setVitpTickets] = useState<boolean | null>(null)
  const [unforgettable, setUnforgettable] = useState('')
  const [pointsToSpend, setPointsToSpend] = useState('1')
  const [balanceOverride, setBalanceOverride] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)
  const [successToast, setSuccessToast] = useState<{ id: number; message: string } | null>(null)
  const successToastId = useRef(0)
  const actionLock = useRef(false)
  const scrollViewRef = useRef<ScrollViewInstance | null>(null)
  const investmentInputFocused = useRef(false)
  const availablePoints = balanceOverride ?? profile?.points ?? 0
  const investmentAmount = Number(pointsToSpend)
  const canInvest =
    Number.isSafeInteger(investmentAmount) &&
    investmentAmount >= 1 &&
    investmentAmount <= availablePoints
  const investmentPreview =
    availablePoints === 0
      ? 'NO POINTS AVAILABLE'
      : !pointsToSpend.trim() || !Number.isSafeInteger(investmentAmount) || investmentAmount < 1
        ? 'ENTER A WHOLE NUMBER'
        : investmentAmount > availablePoints
          ? `${availablePoints.toLocaleString('en-US')} POINTS AVAILABLE`
          : `${(availablePoints - investmentAmount).toLocaleString('en-US')} POINTS LEFT`

  const showSuccessToast = useCallback((message: string) => {
    successToastId.current += 1
    setSuccessToast({ id: successToastId.current, message })
  }, [])

  const loadEvent = useCallback(async (showLoading = true) => {
    if (!eventId) {
      setEvent(null)
      setLoading(false)
      return
    }

    if (showLoading) setLoading(true)
    try {
      const { data, error: eventError } = await supabase
        .from('events')
        .select("*")
        .eq('id', eventId)
        .maybeSingle()

      if (eventError) throw eventError
      if (!data) {
        setEvent(null)
        setFeedback('This event could not be found.')
        setIsError(true)
        return
      }

      const { data: genreData, error: genreError } = await supabase
        .from('genres')
        .select('genre')
        .eq('id', data.genre_id)
        .single()
      if (genreError) throw genreError

      setEvent({ ...data, genre: genreData.genre } as EventRecord)
      setFeedback(null)
      setIsError(false)
    } catch (caught) {
      setFeedback(caught instanceof Error ? caught.message : 'Unable to load this event.')
      setIsError(true)
      if (showLoading) setEvent(null)
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [eventId])

  useEffect(() => {
    let active = true
    const creatorId = event?.creator_id
    setCreator(null)
    setCreatorAvatarUrl(null)
    setCreatorError(null)

    if (!creatorId) {
      setCreatorLoading(false)
      return () => {
        active = false
      }
    }

    setCreatorLoading(true)
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('username, avatar_path')
          .eq('id', creatorId)
          .maybeSingle()
        if (!active) return
        if (error) {
          setCreatorError(`Unable to load the organizer account: ${error.message}`)
          return
        }
        if (!data) {
          setCreatorError('The organizer account is unavailable.')
          return
        }
        setCreator(data as EventCreator)
      } catch (caught) {
        if (active) {
          setCreatorError(
            `Unable to load the organizer account: ${
              caught instanceof Error ? caught.message : 'An unexpected error occurred.'
            }`
          )
        }
      } finally {
        if (active) setCreatorLoading(false)
      }
    })()

    return () => {
      active = false
    }
  }, [event?.creator_id])

  useEffect(() => {
    let active = true
    setCreatorAvatarUrl(null)
    if (!creator?.avatar_path) {
      return () => {
        active = false
      }
    }

    void supabase.storage
      .from('avatars')
      .createSignedUrl(creator.avatar_path, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('[EventDetailsScreen] Could not load organizer photo:', error.message)
          return
        }
        setCreatorAvatarUrl(data.signedUrl)
      })
      .catch((caught: Error) => {
        if (active) {
          console.error('[EventDetailsScreen] Could not load organizer photo:', caught.message)
        }
      })

    return () => {
      active = false
    }
  }, [creator?.avatar_path])

  const loadMyActivity = useCallback(async () => {
    if (!session?.user.id || !eventId) {
      setRsvp(null)
      setPointsSpent(0)
      setDemandSummary(null)
      return
    }

    if (isBusiness) {
      setRsvp(null)
      setPointsSpent(0)
      setDemandSummary(null)
      const { data: demandData, error: demandError } = await supabase.rpc(
        'get_event_demand_summary',
        { p_event_id: eventId }
      )
      if (demandError) throw demandError
      if (!demandData || typeof demandData !== 'object') {
        throw new Error('Could not load attendee information for this event.')
      }
      setDemandSummary(demandData as DemandSummary)
      return
    }

    const [rsvpResult, voteResult] = await Promise.all([
      supabase
        .from('event_rsvps')
        .select('budget, answers, arrival_time, vitp_tickets, unforgettable')
        .eq('event_id', eventId)
        .eq('user_id', session.user.id)
        .maybeSingle(),
      supabase
        .from('event_votes')
        .select('points_spent')
        .eq('event_id', eventId)
        .eq('user_id', session.user.id)
        .maybeSingle(),
    ])

    if (rsvpResult.error) throw rsvpResult.error
    if (voteResult.error) throw voteResult.error

    setRsvp((rsvpResult.data as EventRsvp | null) ?? null)
    setBudget(
      ((rsvpResult.data as EventRsvp | null)?.budget as
        | (typeof budgetOptions)[number]['value']
        | undefined) ?? 'under_50'
    )
    setAnswers((rsvpResult.data as EventRsvp | null)?.answers ?? {})
    setArrivalTime((rsvpResult.data as EventRsvp | null)?.arrival_time ?? '')
    setVitpTickets((rsvpResult.data as EventRsvp | null)?.vitp_tickets ?? null)
    setUnforgettable((rsvpResult.data as EventRsvp | null)?.unforgettable ?? '')
    setPointsSpent((voteResult.data as { points_spent: number } | null)?.points_spent ?? 0)
  }, [eventId, isBusiness, session?.user.id])

  useEffect(() => {
    void loadEvent()
  }, [loadEvent])

  useEffect(() => {
    if (createdParam === '1') showSuccessToast('Your event is live!')
  }, [createdParam, showSuccessToast])

  useEffect(() => {
    let active = true
    void loadMyActivity().catch((caught: Error) => {
      if (active) {
        setFeedback(`Unable to load your event activity: ${caught.message}`)
        setIsError(true)
      }
    })
    return () => {
      active = false
    }
  }, [loadMyActivity])

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', () => {
      if (investmentInputFocused.current) {
        scrollViewRef.current?.scrollToEnd({ animated: true })
      }
    })
    return () => subscription.remove()
  }, [])

  const setNotice = (message: string, error = false) => {
    setFeedback(message)
    setIsError(error)
  }

  const handleRefresh = async () => {
    if (refreshing || busy) return
    setRefreshing(true)
    const results = await Promise.allSettled([
      loadEvent(false),
      loadMyActivity(),
      refreshProfile(),
    ])
    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failedResult) {
      const message =
        failedResult.reason instanceof Error
          ? failedResult.reason.message
          : 'An unexpected error occurred.'
      console.error('[EventDetailsScreen] Could not refresh:', failedResult.reason)
      setNotice(`Could not refresh this event: ${message}`, true)
    }
    setRefreshing(false)
  }

  const handleRsvp = async () => {
    if (!event || !session) {
      setNotice('Sign in to join this event.', true)
      return
    }

    const submittedAnswers: Record<string, string> = {}
    const peopleAnswer = answers.people?.trim()
    if (!peopleAnswer || !peopleOptions.includes(peopleAnswer as (typeof peopleOptions)[number])) {
      setNotice('Choose how many people are coming with you.', true)
      return
    }
    for (const question of event.organizer_questions) {
      const answer = answers[question.id]?.trim()
      if (!answer) {
        setNotice('Answer every organizer question to continue.', true)
        return
      }
      if (question.type === 'choice' && !question.options?.includes(answer)) {
        setNotice('Choose one of the listed answers.', true)
        return
      }
      submittedAnswers[question.id] = answer
    }

    if (!budget) {
      setNotice('Choose your expected spend.', true)
      return
    }
    if (!arrivalTime) {
      setNotice('Choose your expected arrival time.', true)
      return
    }
    if (vitpTickets === null) {
      setNotice('Choose whether you are interested in VIP tickets.', true)
      return
    }
    if (!unforgettable.trim()) {
      setNotice('Tell the organizer what would make the event unforgettable.', true)
      return
    }

    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setFeedback(null)
    setSuccessToast(null)
    try {
      const { error } = await supabase.rpc('rsvp_to_event_details', {
        p_event_id: event.id,
        p_budget: budget,
        p_answers: submittedAnswers,
        p_people: peopleAnswer,
        p_arrival_time: arrivalTime,
        p_vitp_tickets: vitpTickets,
        p_unforgettable: unforgettable.trim(),
      })
      if (error) throw error

      setRsvp({
        budget,
        answers: { ...submittedAnswers, people: peopleAnswer },
        arrival_time: arrivalTime,
        vitp_tickets: vitpTickets,
        unforgettable: unforgettable.trim(),
      })
      setShowRsvpForm(false)
      setIsError(false)
      showSuccessToast('Your plans are saved. You can now invest points in this event.')
      try {
        await loadMyActivity()
      } catch (caught) {
        setNotice(
          `Your plans were saved, but your event status could not refresh: ${caught instanceof Error ? caught.message : 'unknown error'
          }`,
          true
        )
        return
      }
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not save your plans.', true)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  const handleSpendPoints = async () => {
    if (!event || !session || !profile) {
      setNotice('Sign in to spend points on this event.', true)
      return
    }

    const amount = investmentAmount
    if (!Number.isSafeInteger(amount) || amount < 1) {
      setNotice('Enter a whole number of at least one point.', true)
      return
    }
    if (amount > availablePoints) {
      setNotice('You do not have enough points.', true)
      return
    }

    if (actionLock.current) return
    actionLock.current = true
    setBusy(true)
    setFeedback(null)
    setSuccessToast(null)
    try {
      const { data: remainingPoints, error } = await supabase.rpc('spend_event_points', {
        p_event_id: event.id,
        p_points: amount,
      })
      if (error) throw error

      const confirmedBalance =
        typeof remainingPoints === 'number'
          ? remainingPoints
          : Math.max(0, availablePoints - amount)
      setBalanceOverride(confirmedBalance)
      setPointsSpent((current) => current + amount)
      setEvent((current) =>
        current ? { ...current, total_points: current.total_points + amount } : current
      )
      setPointsToSpend('1')
      setIsError(false)
      showSuccessToast(
        `You invested ${amount} point${amount === 1 ? '' : 's'}. ${confirmedBalance} points left.`
      )
      try {
        await Promise.all([refreshProfile(), loadEvent(false), loadMyActivity()])
        setBalanceOverride(null)
      } catch (caught) {
        setNotice(
          `Points were spent, but your event status could not refresh: ${caught instanceof Error ? caught.message : 'unknown error'
          }`,
          true
        )
        return
      }
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not spend points.', true)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  const handleOpenMap = async () => {
    if (!event) return

    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue_name)}`

    try {
      await Linking.openURL(url)
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not open the map.', true)
    }
  }

  const handleGetTickets = async () => {
    try {
      await Linking.openURL('https://iabilet.ro')
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not open iaBilet.ro.', true)
    }
  }

  const handleSignIn = () => {
    router.push('/(tabs)/profile')
  }

  const handleClaimOrganization = async () => {
    if (!event || !session || !isBusiness) return
    if (actionLock.current) return
    if (event.total_points < businessVoteThreshold) {
      setNotice(
        `This event needs at least ${businessVoteThreshold} points before your organization can claim it.`,
        true
      )
      return
    }

    actionLock.current = true
    setBusy(true)
    setFeedback(null)
    setSuccessToast(null)
    try {
      const { error } = await supabase.rpc('claim_event_for_organization', {
        p_event_id: event.id,
      })

      if (error) {
        if (error.message.toLowerCase().includes('could not find the function')) {
          throw new Error('Organization claiming is not available yet. Please try again later.')
        }
        throw error
      }

      setClaimedLocally(true)
      try {
        await loadMyActivity()
      } catch (caught) {
        setNotice(
          `Your claim was saved, but its status could not refresh: ${caught instanceof Error ? caught.message : 'unknown error'
          }`,
          true
        )
        return
      }
      showSuccessToast('Your organization has claimed this event.')
    } catch (caught) {
      setNotice(
        caught instanceof Error ? caught.message : 'Could not claim this event.',
        true
      )
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  const handleBack = () => {
    if (createdParam === '1') {
      try {
        router.dismissTo('/(tabs)/create')
      } catch {
        router.replace('/(tabs)/create')
      }
      return
    }
    if (router.canGoBack()) {
      router.back()
    } else {
      router.replace('/(tabs)')
    }
  }

  const planFieldsContent = event ? (
    <>
      <Text style={styles.actionHint}>
        Set your expected spend and answer the organizer’s questions.
      </Text>
      <Text style={styles.fieldLabel}>EXPECTED SPEND</Text>
      <View style={styles.budgetGrid}>
        {budgetOptions.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => setBudget(option.value)}
            style={[styles.budgetButton, budget === option.value && styles.budgetSelected]}>
            <Text
              style={[
                styles.budgetText,
                budget === option.value && styles.budgetTextSelected,
              ]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>EXPECTED ARRIVAL TIME</Text>
      <View style={styles.budgetGrid}>
        {arrivalTimeOptions.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => setArrivalTime(option.value)}
            style={[
              styles.budgetButton,
              arrivalTime === option.value && styles.budgetSelected,
            ]}>
            <Text
              style={[
                styles.budgetText,
                arrivalTime === option.value && styles.budgetTextSelected,
              ]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>INTERESTED IN VIP OR PREMIUM TICKETS?</Text>
      <View style={styles.choiceRow}>
        {[
          { value: true, label: 'YES' },
          { value: false, label: 'NO' },
        ].map((option) => (
          <Pressable
            key={option.label}
            onPress={() => setVitpTickets(option.value)}
            style={[
              styles.choiceButton,
              vitpTickets === option.value && styles.choiceButtonSelected,
            ]}>
            <Text
              style={[
                styles.choiceButtonText,
                vitpTickets === option.value && styles.choiceButtonTextSelected,
              ]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <QuestionAnswerField
        question={{
          id: 'people',
          prompt: 'How many people are you coming with?',
          type: 'choice',
          options: [...peopleOptions],
        }}
        value={answers.people ?? ''}
        onChange={(answer) =>
          setAnswers((current) => ({ ...current, people: answer }))
        }
      />

      <Text style={styles.fieldLabel}>WHAT WOULD MAKE THIS EVENT UNFORGETTABLE FOR YOU?</Text>
      <TextInput
        value={unforgettable}
        onChangeText={setUnforgettable}
        placeholder="Your answer"
        placeholderTextColor={AfterhoursTheme.textMuted}
        maxLength={1000}
        style={styles.answerInput}
      />

      {event.organizer_questions.map((question) => (
        <QuestionAnswerField
          key={question.id}
          question={question}
          value={answers[question.id] ?? ''}
          onChange={(answer) =>
            setAnswers((current) => ({ ...current, [question.id]: answer }))
          }
        />
      ))}
    </>
  ) : null

  const planFormContent = event ? (
    <>
      {planFieldsContent}

      <Pressable
        disabled={busy}
        onPress={handleRsvp}
        style={[styles.secondaryAction, busy && styles.disabled]}>
        {busy ? (
          <ActivityIndicator color={AfterhoursTheme.lime} />
        ) : (
          <Text style={styles.secondaryActionText}>
            {rsvp ? 'SAVE CHANGES' : 'SAVE MY PLANS'}
          </Text>
        )}
      </Pressable>
    </>
  ) : null

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <KeyboardAvoidingView
          style={styles.keyboardAvoiding}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            ref={scrollViewRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            alwaysBounceVertical
            keyboardShouldPersistTaps="handled"
            refreshControl={
              <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
            }>
            <View style={{marginHorizontal: 20, paddingVertical: 12}}>
              <LogoHeader/>
            </View>
            <View style={styles.phoneColumn}>
              <View style={styles.topBar}>
                <Pressable onPress={handleBack} style={styles.backButton}>
                  <Feather name="arrow-left" size={16} color={AfterhoursTheme.textPrimary} />
                  <Text style={styles.backText}>BACK</Text>
                </Pressable>
              </View>

              {loading ? (
                <View style={styles.state}>
                  <ActivityIndicator color={AfterhoursTheme.lime} />
                </View>
              ) : !event ? (
                <View style={styles.state}>
                  <Text style={styles.stateText}>
                    {feedback ?? 'This event could not be found.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.card}>
                  <View style={styles.mediaWrapper}>
                    <Image
                      source={{ uri: getPublicArtwork(event.artist_image_path) }}
                      style={styles.cover}
                      resizeMode="cover"
                    />
                    <LinearGradient
                      colors={[
                        'rgba(10, 10, 10, 0.1)',
                        'rgba(10, 10, 10, 0.28)',
                        AfterhoursTheme.surface,
                      ]}
                      locations={[0, 0.5, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.pointsBadge}>
                      <Feather name="star" size={13} color={AfterhoursTheme.lime} />
                      <Text style={styles.pointsBadgeText}>{event.total_points} POINTS</Text>
                    </View>
                  </View>

                  <View style={styles.body}>
                    <Text style={styles.artist}>{event.artist_name}</Text>
                    <Text style={styles.venue}>{event.venue_name}</Text>

                    <View style={styles.infoGrid}>
                      <InfoRow icon="music" label="GENRE" value={event.genre.toUpperCase()} />
                      <InfoRow icon="calendar" label="WHEN" value={formatEventDate(event.event_at)} />
                      <InfoRow icon="map-pin" label="WHERE" value={event.venue_name} />
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`View ${creator ? `@${creator.username}` : 'organizer'} profile`}
                      disabled={!creator}
                      onPress={() =>
                        router.push({
                          pathname: '/profile/[id]',
                          params: { id: event.creator_id },
                        })
                      }
                      style={({ pressed }) => [
                        styles.organizerCard,
                        pressed && styles.organizerCardPressed,
                      ]}>
                      {creatorAvatarUrl ? (
                        <Image source={{ uri: creatorAvatarUrl }} style={styles.organizerAvatar} />
                      ) : (
                        <View style={styles.organizerAvatarPlaceholder}>
                          <Feather name="user" size={20} color={AfterhoursTheme.lime} />
                        </View>
                      )}
                      <View style={styles.organizerDetails}>
                        <Text style={styles.organizerLabel}>EVENT PROPOSED BY</Text>
                        {creatorLoading ? (
                          <ActivityIndicator
                            size="small"
                            color={AfterhoursTheme.lime}
                            style={styles.organizerLoading}
                          />
                        ) : creator ? (
                          <Text style={styles.organizerUsername} numberOfLines={1}>
                            @{creator.username}
                          </Text>
                        ) : (
                          <Text style={styles.organizerUnavailable} numberOfLines={2}>
                            {creatorError ?? 'Organizer account unavailable.'}
                          </Text>
                        )}
                      </View>
                      <View style={styles.organizerBadge}>
                        <Feather name="check" size={12} color={AfterhoursTheme.textDark} />
                        <Text style={styles.organizerBadgeText}>ORGANIZER</Text>
                      </View>
                    </Pressable>

                    <Pressable onPress={handleOpenMap} style={styles.mapLink}>
                      <Feather name="navigation" size={14} color={AfterhoursTheme.lime} />
                      <Text style={styles.mapLinkText}>SEE LOCATION</Text>
                      <Feather name="arrow-up-right" size={13} color={AfterhoursTheme.lime} />
                    </Pressable>

                    <View style={styles.divider} />
                    <Text style={styles.sectionTitle}>ABOUT THIS EVENT</Text>
                    <Text style={styles.details}>{event.details}</Text>

                    {feedback ? (
                      <Text style={[styles.feedback, isError ? styles.error : styles.success]}>
                        {feedback}
                      </Text>
                    ) : null}
                    {successToast ? (
                      <EventSuccessToast key={successToast.id} message={successToast.message} />
                    ) : null}

                    {event.scheduled ? (
                      <View style={styles.actionCard}>
                        <View style={styles.scheduledHeader}>
                          <View style={styles.scheduledDetailBadge}>
                            <Feather name="tag" size={13} color={AfterhoursTheme.textDark} />
                            <Text style={styles.scheduledDetailBadgeText}>SCHEDULED EVENT</Text>
                          </View>
                        </View>
                        <Text style={styles.actionTitle}>GET YOUR TICKETS</Text>
                        <Text style={styles.actionHint}>
                          This event is scheduled. Continue to iaBilet.ro to get tickets.
                        </Text>
                        <Pressable
                          onPress={() => void handleGetTickets()}
                          style={styles.primaryButton}>
                          <Text style={styles.primaryButtonText}>GET TICKETS</Text>
                        </Pressable>
                      </View>
                    ) : Date.parse(event.event_at) <= Date.now() ? (
                      <View style={styles.actionCard}>
                        <Text style={styles.actionTitle}>EVENT CLOSED</Text>
                        <Text style={styles.actionHint}>
                          This event has already started and is no longer taking sign-ups or point investments.
                        </Text>
                      </View>
                    ) : isBusiness ? (
                      <View style={styles.actionCard}>
                        <View style={styles.businessHeaderRow}>
                          <Text style={[styles.actionTitle, styles.businessHeaderTitle]}>
                            BUSINESS ORGANIZER VIEW
                          </Text>
                          <View
                            style={[
                              styles.thresholdPill,
                              event.total_points >= businessVoteThreshold
                                ? styles.thresholdPillReady
                                : styles.thresholdPillPending,
                            ]}>
                            <Text
                              style={[
                                styles.thresholdPillText,
                                event.total_points >= businessVoteThreshold
                                  ? styles.thresholdPillTextReady
                                  : styles.thresholdPillTextPending,
                              ]}>
                              {event.total_points >= businessVoteThreshold
                                ? 'THRESHOLD MET'
                                : `${event.total_points}/${businessVoteThreshold} PTS`}
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.actionHint}>
                          {resolveEventCity(event)
                            ? `Detected city: ${resolveEventCity(event)}`
                            : 'City could not be detected automatically'}
                          {activityCities.length > 0
                            ? eventMatchesSelectedCities(event, activityCities)
                              ? ' · In your activity area'
                              : ' · Outside your selected cities'
                            : ''}
                        </Text>

                        {demandSummary ? (
                          <View style={styles.demandBox}>
                            <Text style={styles.fieldLabel}>
                              CONFIRMED ATTENDEES ({demandSummary.total_rsvps})
                            </Text>
                            <View style={styles.demandGrid}>
                              {budgetOptions.map((option) => (
                                <View key={option.value} style={styles.demandChip}>
                                  <Text style={styles.demandChipLabel}>{option.label}</Text>
                                  <Text style={styles.demandChipValue}>
                                    {demandSummary.budget_counts?.[option.value] ?? 0}
                                  </Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        ) : null}

                        {demandSummary?.claimed_by_me || claimedLocally ? (
                          <View style={styles.claimedBanner}>
                            <Feather name="check-circle" size={16} color={AfterhoursTheme.lime} />
                            <Text style={styles.claimedText}>
                              Claimed by your organization
                            </Text>
                          </View>
                        ) : demandSummary?.claimed_org_name ? (
                          <Text style={styles.actionHint}>
                            Already claimed by: {demandSummary.claimed_org_name}
                          </Text>
                        ) : event.total_points >= businessVoteThreshold ? (
                          <Pressable
                            disabled={busy}
                            onPress={handleClaimOrganization}
                            style={[styles.primaryButton, busy && styles.disabled]}>
                            {busy ? (
                              <ActivityIndicator color={AfterhoursTheme.textDark} />
                            ) : (
                              <Text style={styles.primaryButtonText}>CLAIM ORGANIZING RIGHTS</Text>
                            )}
                          </Pressable>
                        ) : (
                          <Text style={styles.actionHint}>
                            This event can be claimed once it reaches{' '}
                            {businessVoteThreshold} points.
                          </Text>
                        )}
                      </View>
                    ) : !session ? (
                      <View style={styles.actionCard}>
                        <Text style={styles.actionTitle}>JOIN THE NIGHT</Text>
                        <Text style={styles.actionHint}>
                          Sign in to answer the organizer’s questions and spend points.
                        </Text>
                        <Pressable onPress={handleSignIn} style={styles.primaryButton}>
                          <Text style={styles.primaryButtonText}>SIGN IN</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        {!rsvp && !showRsvpForm ? (
                          <View style={styles.actionCard} pointerEvents={busy ? 'none' : 'auto'}>
                            <Text style={styles.actionTitle}>ARE YOU GOING?</Text>
                            <Text style={styles.actionHint}>
                              Answer these questions, then say you’re going.
                            </Text>
                            {planFieldsContent}
                            <Pressable
                              disabled={busy}
                              onPress={handleRsvp}
                              style={styles.primaryButton}>
                              {busy ? (
                                <ActivityIndicator color={AfterhoursTheme.textDark} />
                              ) : (
                                <Text style={styles.primaryButtonText}>I’M GOING</Text>
                              )}
                            </Pressable>
                          </View>
                        ) : null}

                        {!rsvp && showRsvpForm ? (
                          <View style={styles.actionCard} pointerEvents={busy ? 'none' : 'auto'}>
                            <Text style={styles.actionTitle}>YOUR PLANS</Text>
                            {planFormContent}
                            <Pressable
                              onPress={() => setShowRsvpForm(false)}
                              style={styles.cancelEditButton}>
                              <Text style={styles.cancelEditText}>CANCEL</Text>
                            </Pressable>
                          </View>
                        ) : null}

                        {rsvp ? (
                          <View style={styles.actionCard} pointerEvents={busy ? 'none' : 'auto'}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{ expanded: showRsvpForm }}
                              onPress={() => {
                                if (showRsvpForm) {
                                  setBudget(rsvp.budget as BudgetValue)
                                  setAnswers(rsvp.answers)
                                  setArrivalTime(rsvp.arrival_time ?? '')
                                  setVitpTickets(rsvp.vitp_tickets)
                                  setUnforgettable(rsvp.unforgettable ?? '')
                                }
                                setShowRsvpForm((current) => !current)
                              }}
                              style={styles.planSummaryButton}>
                              <View style={styles.planSummary}>
                                <View style={styles.planIcon}>
                                  <Feather
                                    name="check"
                                    size={15}
                                    color={AfterhoursTheme.textDark}
                                  />
                                </View>
                                <View style={styles.planSummaryText}>
                                  <Text style={styles.actionTitle}>YOU’RE GOING</Text>
                                  <Text style={styles.actionHint}>
                                    Budget: {budgetOptions.find((option) => option.value === rsvp.budget)?.label ?? 'Not set'}
                                    {' · '}
                                    {showRsvpForm ? 'Tap to close' : 'Tap to edit your plans'}
                                  </Text>
                                </View>
                              </View>
                              <Feather
                                name={showRsvpForm ? 'chevron-up' : 'chevron-down'}
                                size={18}
                                color={AfterhoursTheme.lime}
                              />
                            </Pressable>
                            {showRsvpForm ? <View style={styles.planForm}>{planFormContent}</View> : null}
                          </View>
                        ) : null}

                        {rsvp ? (
                          <View style={styles.actionCard} pointerEvents={busy ? 'none' : 'auto'}>
                            <Text style={styles.actionTitle}>INVEST IN THIS EVENT</Text>
                            <Text style={styles.actionHint}>
                              Every point boosts its ranking and cannot be refunded.
                            </Text>
                            <View style={styles.pointsSummary}>
                              <View style={styles.pointsSummaryItem}>
                                <Text style={styles.pointsSummaryLabel}>YOU’VE INVESTED</Text>
                                <Text style={styles.pointsSummaryValue}>
                                  {pointsSpent.toLocaleString('en-US')}
                                </Text>
                                <Text style={styles.pointsSummaryUnit}>POINTS ON THIS EVENT</Text>
                              </View>
                              <View style={styles.pointsSummaryDivider} />
                              <View style={styles.pointsSummaryItem}>
                                <Text style={styles.pointsSummaryLabel}>YOUR BALANCE</Text>
                                <Text style={styles.pointsSummaryValue}>
                                  {availablePoints.toLocaleString('en-US')}
                                </Text>
                                <Text style={styles.pointsSummaryUnit}>POINTS LEFT</Text>
                              </View>
                            </View>
                            <View style={styles.investmentRow}>
                              <View style={styles.investmentInputWrap}>
                                <Text style={styles.fieldLabel}>POINTS TO INVEST</Text>
                                <TextInput
                                  value={pointsToSpend}
                                  onChangeText={(value) => setPointsToSpend(value.replace(/\D/g, ''))}
                                  keyboardType="number-pad"
                                  selectTextOnFocus
                                  maxLength={9}
                                  placeholder="1"
                                  placeholderTextColor={AfterhoursTheme.textMuted}
                                  style={styles.pointsInput}
                                  accessibilityLabel="Number of points to invest"
                                  onFocus={() => {
                                    investmentInputFocused.current = true
                                    scrollViewRef.current?.scrollToEnd({ animated: true })
                                  }}
                                  onBlur={() => {
                                    investmentInputFocused.current = false
                                  }}
                                />
                              </View>
                              <Pressable
                                disabled={busy || !canInvest}
                                onPress={handleSpendPoints}
                                style={[
                                  styles.investButton,
                                  (busy || !canInvest) && styles.disabled,
                                ]}>
                                {busy ? (
                                  <ActivityIndicator color={AfterhoursTheme.textDark} />
                                ) : (
                                  <Text style={styles.primaryButtonText}>
                                    {canInvest
                                      ? `INVEST ${investmentAmount.toLocaleString('en-US')} POINT${investmentAmount === 1 ? '' : 'S'}`
                                      : 'INVEST POINTS'}
                                  </Text>
                                )}
                              </Pressable>
                            </View>
                            <View style={styles.balancePreview}>
                              <Text style={styles.balancePreviewLabel}>AFTER THIS INVESTMENT</Text>
                              <Text style={styles.balancePreviewValue}>
                                {investmentPreview}
                              </Text>
                            </View>
                          </View>
                        ) : null}
                      </>
                    )}
                  </View>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: 'calendar' | 'map-pin'
  label: string
  value: string
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIconBox}>
        <Feather name={icon} size={15} color={AfterhoursTheme.lime} />
      </View>
      <View style={styles.infoTextWrap}>
        <Text style={styles.infoLabel}>{label}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  )
}

function QuestionAnswerField({
  question,
  value,
  onChange,
}: {
  question: EventQuestion
  value: string
  onChange: (value: string) => void
}) {
  return (
    <View style={styles.questionAnswer}>
      <Text style={styles.fieldLabel}>{question.prompt}</Text>
      {question.type === 'choice' ? (
        <View style={styles.answerOptions}>
          {(question.options ?? []).map((option) => (
            <Pressable
              key={option}
              onPress={() => onChange(option)}
              style={[styles.answerOption, value === option && styles.answerOptionSelected]}>
              <Text
                style={[
                  styles.answerOptionText,
                  value === option && styles.answerOptionTextSelected,
                ]}>
                {option}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Your answer"
          placeholderTextColor={AfterhoursTheme.textMuted}
          maxLength={1000}
          style={styles.answerInput}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  keyboardAvoiding: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 32 },
  phoneColumn: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  topBar: { alignItems: 'flex-start', paddingVertical: 12 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8 },
  backText: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '800', letterSpacing: 0.7 },
  state: { minHeight: 220, alignItems: 'center', justifyContent: 'center' },
  stateText: { color: AfterhoursTheme.textSecondary, textAlign: 'center' },
  card: {
    width: '100%',
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    overflow: 'hidden',
  },
  mediaWrapper: { width: '100%', height: 255, position: 'relative', padding: 14 },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '110%', height: '110%' },
  pointsBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: AfterhoursTheme.overlayDark,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pointsBadgeText: { color: AfterhoursTheme.textPrimary, fontSize: 10, fontWeight: '900' },
  body: { padding: 19 },
  artist: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: -0.3,
    textTransform: 'uppercase',
  },
  venue: { color: AfterhoursTheme.lime, fontSize: 13, fontWeight: '800', marginTop: 3 },
  infoGrid: { marginTop: 16, gap: 9 },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoIconBox: { width: 30, alignItems: 'center' },
  infoTextWrap: { flex: 1, gap: 2 },
  infoLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  infoValue: { color: AfterhoursTheme.textPrimary, fontSize: 13, fontWeight: '700' },
  organizerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginTop: 14,
    padding: 11,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.25)',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  organizerCardPressed: { opacity: 0.8 },
  organizerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: AfterhoursTheme.surface,
  },
  organizerAvatarPlaceholder: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: AfterhoursTheme.surface,
  },
  organizerDetails: { flex: 1, gap: 4 },
  organizerLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  organizerUsername: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '900',
  },
  organizerUnavailable: { color: AfterhoursTheme.textSecondary, fontSize: 11, lineHeight: 15 },
  organizerLoading: { alignSelf: 'flex-start', marginTop: 2 },
  organizerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  organizerBadgeText: {
    color: AfterhoursTheme.textDark,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
  mapLink: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12 },
  mapLinkText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  divider: { height: 1, backgroundColor: AfterhoursTheme.border, marginVertical: 16 },
  sectionTitle: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.9 },
  details: { color: AfterhoursTheme.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 7 },
  feedback: { fontSize: 12, lineHeight: 18, marginTop: 14 },
  error: { color: '#FF8888' },
  success: { color: AfterhoursTheme.lime },
  actionCard: {
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 14,
    padding: 14,
    marginTop: 15,
    gap: 10,
  },
  actionTitle: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  actionHint: { color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 17 },
  planSummaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  scheduledHeader: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  scheduledDetailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFD84D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scheduledDetailBadgeText: {
    color: AfterhoursTheme.textDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  planSummary: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  planIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  planSummaryText: { flex: 1, gap: 3 },
  planForm: { gap: 10, paddingTop: 6 },
  cancelEditButton: { alignItems: 'center', paddingVertical: 5 },
  cancelEditText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800' },
  primaryButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 11,
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  primaryButtonText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  secondaryAction: {
    minHeight: 43,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AfterhoursTheme.lime,
    borderRadius: 11,
    paddingHorizontal: 12,
  },
  secondaryActionText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  disabled: { opacity: 0.55 },
  fieldLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  budgetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  budgetButton: {
    width: '48%',
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  budgetSelected: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.08)' },
  budgetText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '700' },
  budgetTextSelected: { color: AfterhoursTheme.lime },
  questionAnswer: { gap: 7, marginTop: 2 },
  answerOptions: { gap: 7 },
  answerOption: {
    minHeight: 46,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  answerOptionSelected: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.08)' },
  answerOptionText: { color: AfterhoursTheme.textSecondary, fontSize: 13 },
  answerOptionTextSelected: { color: AfterhoursTheme.lime, fontWeight: '800' },
  choiceRow: { flexDirection: 'row', gap: 7 },
  choiceButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingVertical: 9,
  },
  choiceButtonSelected: {
    borderColor: AfterhoursTheme.lime,
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
  },
  choiceButtonText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '700' },
  choiceButtonTextSelected: { color: AfterhoursTheme.lime },
  answerInput: {
    minHeight: 52,
    color: AfterhoursTheme.textPrimary,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingHorizontal: 11,
    fontSize: 13,
  },
  pointsSummary: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: '#111111',
    paddingVertical: 13,
  },
  pointsSummaryItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  pointsSummaryLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.55,
    textAlign: 'center',
  },
  pointsSummaryValue: {
    color: AfterhoursTheme.lime,
    fontSize: 27,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  pointsSummaryUnit: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.45,
    textAlign: 'center',
  },
  pointsSummaryDivider: { width: 1, backgroundColor: AfterhoursTheme.border, marginVertical: 2 },
  investmentRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  investmentInputWrap: { gap: 7 },
  pointsInput: {
    width: 112,
    minHeight: 62,
    color: AfterhoursTheme.textPrimary,
    textAlign: 'center',
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: AfterhoursTheme.lime,
    borderRadius: 12,
    fontSize: 29,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  investButton: {
    flex: 1,
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  balancePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  balancePreviewLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.45,
  },
  balancePreviewValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 10,
    fontWeight: '900',
    textAlign: 'right',
  },
  businessHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  businessHeaderTitle: { flex: 1, minWidth: 0 },
  thresholdPill: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  thresholdPillReady: { backgroundColor: AfterhoursTheme.lime },
  thresholdPillPending: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
  },
  thresholdPillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  thresholdPillTextReady: { color: AfterhoursTheme.textDark },
  thresholdPillTextPending: { color: AfterhoursTheme.lime },
  demandBox: { gap: 8, marginTop: 2 },
  demandGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  demandChip: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: AfterhoursTheme.surface,
  },
  demandChipLabel: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '700' },
  demandChipValue: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '900' },
  claimedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
  },
  claimedText: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '800' },
})
