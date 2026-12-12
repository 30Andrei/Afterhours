import { Feather } from '@expo/vector-icons'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Image,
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { EventSuccessToast } from '@/components/events/EventSuccessToast'
import { HypeSheet } from '@/components/events/HypeSheet'
import { FriendsGoingBadge } from '@/components/social/FriendsGoing'
import { AnimatedCounter } from '@/components/AnimatedCounter'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { ReportSheet } from '@/components/events/ReportSheet'
import { ClaimEventSheet } from '@/components/business/ClaimEventSheet'
import { DropRequestSheet } from '@/components/business/DropRequestSheet'
import {
  claimEventWithDetails,
  fetchEventHosting,
  fetchMyHostedEvents,
  formatHostedDate,
  requestClaimDrop,
  saveClaimDetails,
  updateHostedEvent,
  TICKETS_TBA_LABEL,
  type DropStatus,
  type EventHosting,
  type HostedEventDetails,
} from '@/lib/hosting'
import {
  adminDeleteEvent,
  adminErrorMessage,
  hasReportedEvent,
  reportEvent,
} from '@/lib/admin'
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { eventMatchesSelectedCities, resolveEventCity } from '@/lib/cities'
import {
  CLAIM_WINDOW_DAYS,
  cancelEventRsvp,
  EXPIRED_REFUND_RATE,
  formatEventDate,
  getClaimDaysLeft,
  getExpiredRefund,
  isExpiredEvent,
  type EventQuestion,
  type EventRecord,
} from '@/lib/events'
import { haptics } from '@/lib/haptics'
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

const JOIN_COST_POINTS = 5

type DemandSummary = {
  total_rsvps: number
  budget_counts: Record<string, number>
  arrival_time_counts: Record<string, number>
  vitp_tickets_counts: Record<string, number>
  people_counts: Record<string, number>
  answer_counts: Record<string, Record<string, number> | string[]>
  unforgettable_answers: string[]
  sex_counts: Record<string, number>
  age_category_counts: Record<string, number>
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

function countTotal(counts: Record<string, number>) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0)
}

export default function EventDetailsScreen() {
  const { id, created } = useLocalSearchParams<{ id?: string | string[]; created?: string | string[] }>()
  const eventId = Array.isArray(id) ? id[0] : id
  const createdParam = Array.isArray(created) ? created[0] : created
  const {
    session,
    profile,
    isBusiness,
    isBusinessPending,
    isAdmin,
    activityCities,
    businessVoteThreshold,
    refreshProfile,
  } = useAuth()
  const [hosting, setHosting] = useState<EventHosting | null>(null)
  // The claim-window card waits for this so it never flashes on events a venue already claimed.
  const [hostingLoaded, setHostingLoaded] = useState(false)
  const [claimSheet, setClaimSheet] = useState<'claim' | 'edit' | null>(null)
  // Host only: state of a "can't host it" request, and its sheet.
  const [dropStatus, setDropStatus] = useState<DropStatus | null>(null)
  const [dropOpen, setDropOpen] = useState(false)
  // Business view: the full demand breakdown is folded away by default.
  const [showDemand, setShowDemand] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reported, setReported] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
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
  const [showAllUnforgettable, setShowAllUnforgettable] = useState(false)
  const [hypeOpen, setHypeOpen] = useState(false)
  const [optOutOpen, setOptOutOpen] = useState(false)
  const [optOutBusy, setOptOutBusy] = useState(false)
  const [optOutError, setOptOutError] = useState<string | null>(null)
  const [balanceOverride, setBalanceOverride] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)
  const [successToast, setSuccessToast] = useState<{ id: number; message: string } | null>(null)
  const successToastId = useRef(0)
  const actionLock = useRef(false)
  const scrollViewRef = useRef<ScrollViewInstance | null>(null)
  const goingEntrance = useRef(new Animated.Value(1)).current
  const insets = useSafeAreaInsets()
  const availablePoints = balanceOverride ?? profile?.points ?? 0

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
      // Not approved yet: the server refuses business data, so don't ask for it.
      if (isBusinessPending) return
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
  }, [eventId, isBusiness, isBusinessPending, session?.user.id])

  const viewerId = session?.user.id ?? null
  const isHost = !!hosting && !!viewerId && hosting.business_id === viewerId

  const loadDropStatus = useCallback(async () => {
    if (!eventId) return
    try {
      const mine = await fetchMyHostedEvents()
      setDropStatus(mine.find((row) => row.event_id === eventId)?.drop_status ?? null)
    } catch (caught) {
      console.error('[EventDetails] Could not load drop request status:', caught)
    }
  }, [eventId])

  useEffect(() => {
    if (isHost) void loadDropStatus()
    else setDropStatus(null)
  }, [isHost, loadDropStatus])

  const submitDropRequest = async (reason: string) => {
    if (!event) return
    await requestClaimDrop(event.id, reason)
    setDropStatus('pending')
    showSuccessToast('Request sent. An admin will review it.')
  }

  const loadHosting = useCallback(async () => {
    if (!eventId) return
    try {
      setHosting(await fetchEventHosting(eventId))
    } catch (caught) {
      console.error('[EventDetails] Could not load hosting details:', caught)
    } finally {
      setHostingLoaded(true)
    }
  }, [eventId])

  useEffect(() => {
    void loadHosting()
  }, [loadHosting])

  const canReport = !!viewerId && !!event && event.creator_id !== viewerId && !isAdmin

  useEffect(() => {
    if (!viewerId || !eventId || isAdmin) {
      setReported(false)
      return
    }
    let active = true
    hasReportedEvent(eventId, viewerId)
      .then((value) => {
        if (active) setReported(value)
      })
      // Reports table missing or offline: the button simply stays available.
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [eventId, isAdmin, viewerId])

  const submitReport = async (reason: Parameters<typeof reportEvent>[2], details: string) => {
    if (!viewerId || !eventId) throw new Error('Sign in to report events.')
    try {
      await reportEvent(eventId, viewerId, reason, details)
    } catch (caught) {
      throw new Error(adminErrorMessage(caught, 'Could not send the report.'))
    }
    setReported(true)
  }

  const confirmAdminDelete = async () => {
    if (!eventId || deleteBusy) return
    setDeleteBusy(true)
    setDeleteError(null)
    try {
      const refunded = await adminDeleteEvent(eventId)
      haptics.success()
      setDeleteOpen(false)
      router.replace({
        pathname: '/admin',
        params: { notice: refunded > 0 ? `Event deleted. ${refunded} points refunded.` : 'Event deleted.' },
      } as never)
    } catch (caught) {
      haptics.error()
      setDeleteError(adminErrorMessage(caught, 'Could not delete the event.'))
    } finally {
      setDeleteBusy(false)
    }
  }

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

  const setNotice = (message: string, error = false) => {
    if (error) haptics.error()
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
      loadHosting(),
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
    if (!rsvp && availablePoints < JOIN_COST_POINTS) {
      setNotice(`You need at least ${JOIN_COST_POINTS} points to join this event.`, true)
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

      const wasGoing = rsvp !== null
      if (!wasGoing) {
        const { data: remainingPoints, error: spendError } = await supabase.rpc(
          'spend_event_points',
          {
            p_event_id: event.id,
            p_points: JOIN_COST_POINTS,
          }
        )
        if (spendError) {
          try {
            await cancelEventRsvp(event.id)
          } catch (caught) {
            console.error('[EventDetailsScreen] Could not roll back RSVP:', caught)
          }
          throw new Error(spendError.message)
        }
        setBalanceOverride(
          typeof remainingPoints === 'number'
            ? remainingPoints
            : Math.max(0, availablePoints - JOIN_COST_POINTS)
        )
        setPointsSpent((current) => current + JOIN_COST_POINTS)
        setEvent((current) =>
          current
            ? { ...current, total_points: current.total_points + JOIN_COST_POINTS }
            : current
        )
      }
      setRsvp({
        budget,
        answers: { ...submittedAnswers, people: peopleAnswer },
        arrival_time: arrivalTime,
        vitp_tickets: vitpTickets,
        unforgettable: unforgettable.trim(),
      })
      setShowRsvpForm(false)
      setIsError(false)
      haptics.success()
      if (wasGoing) {
        showSuccessToast('Your plans are updated.')
      } else {
        goingEntrance.setValue(0)
        Animated.spring(goingEntrance, {
          toValue: 1,
          damping: 12,
          stiffness: 160,
          useNativeDriver: true,
        }).start()
        showSuccessToast('You’re on the list! Hype it up to push this night higher.')
      }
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

  /** Called by the hype sheet. Resolves with the remaining balance; errors are shown inside the sheet. */
  const investPoints = async (amount: number): Promise<number> => {
    if (!event || !session || !profile) throw new Error('Sign in to hype this event.')
    if (!rsvp) throw new Error('Say you’re going before you hype this event.')
    if (!Number.isSafeInteger(amount) || amount < 1) {
      throw new Error('Enter a whole number of at least one point.')
    }
    if (amount > availablePoints) throw new Error('You do not have enough points.')
    if (actionLock.current) throw new Error('Another action is still in progress.')

    actionLock.current = true
    setBusy(true)
    try {
      const { data: remainingPoints, error } = await supabase.rpc('spend_event_points', {
        p_event_id: event.id,
        p_points: amount,
      })
      if (error) throw new Error(error.message)
      return typeof remainingPoints === 'number'
        ? remainingPoints
        : Math.max(0, availablePoints - amount)
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  /** Runs once the hype sheet has slid away, so the page counters animate in view. */
  const handleHypeClosed = async (investedAmount: number | null) => {
    setHypeOpen(false)
    if (!investedAmount) return

    setBalanceOverride((current) => Math.max(0, (current ?? profile?.points ?? 0) - investedAmount))
    setPointsSpent((current) => current + investedAmount)
    setEvent((current) =>
      current ? { ...current, total_points: current.total_points + investedAmount } : current
    )
    setFeedback(null)
    try {
      await Promise.all([refreshProfile(), loadEvent(false), loadMyActivity()])
      setBalanceOverride(null)
    } catch (caught) {
      setNotice(
        `Points were invested, but your event status could not refresh: ${caught instanceof Error ? caught.message : 'unknown error'
        }`,
        true
      )
    }
  }

  const openHypeSheet = () => {
    if (busy) return
    haptics.medium()
    setHypeOpen(true)
  }

  const openOptOut = () => {
    haptics.warning()
    setOptOutError(null)
    setOptOutOpen(true)
  }

  const handleOptOut = async () => {
    if (!event || actionLock.current) return
    actionLock.current = true
    setOptOutBusy(true)
    setOptOutError(null)
    try {
      await cancelEventRsvp(event.id)
      haptics.medium()
      setOptOutOpen(false)
      setRsvp(null)
      setShowRsvpForm(false)
      setBudget('')
      setAnswers({})
      setArrivalTime('')
      setVitpTickets(null)
      setUnforgettable('')
      setFeedback(null)
      showSuccessToast('You’re off the list. Changed your mind? You can join again anytime.')
    } catch (caught) {
      haptics.error()
      setOptOutError(caught instanceof Error ? caught.message : 'Could not update your plans.')
    } finally {
      actionLock.current = false
      setOptOutBusy(false)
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
      await Linking.openURL(hosting?.ticket_url ?? 'https://iabilet.ro')
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not open iaBilet.ro.', true)
    }
  }

  const handleSignIn = () => {
    router.push('/(tabs)/profile')
  }

  const handleClaimOrganization = () => {
    if (!event || !session || !isBusiness) return
    if (actionLock.current) return
    const participantCount = demandSummary?.total_rsvps ?? 0
    if (participantCount < businessVoteThreshold) {
      setNotice(
        `This event needs at least ${businessVoteThreshold} participants before your organization can claim it.`,
        true
      )
      return
    }
    haptics.light()
    setClaimSheet('claim')
  }

  /** Called from the claim sheet after the business confirmed and filled in the details. */
  const submitClaimSheet = async (
    hostedAt: Date | null,
    ticketUrl: string | null,
    details?: HostedEventDetails
  ) => {
    if (!event) return
    if (claimSheet === 'edit') {
      if (details) {
        await updateHostedEvent(event.id, details, hostedAt, ticketUrl)
        await Promise.all([loadHosting(), loadEvent(false)])
        showSuccessToast('Event updated.')
      } else {
        await saveClaimDetails(event.id, hostedAt, ticketUrl)
        await loadHosting()
        showSuccessToast('Event details updated.')
      }
      return
    }

    actionLock.current = true
    setBusy(true)
    setFeedback(null)
    setSuccessToast(null)
    try {
      await claimEventWithDetails(event.id, hostedAt, ticketUrl)
      setClaimedLocally(true)
      await loadHosting()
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

  const eventExpired = event ? isExpiredEvent(event) : false
  const interestedCount = demandSummary?.total_rsvps ?? 0
  const eventOpen = event ? Date.parse(event.event_at) > Date.now() && !eventExpired : false
  const showClaimWindow =
    !!event && !event.scheduled && hostingLoaded && !hosting && eventOpen
  const claimDaysLeft = event ? getClaimDaysLeft(event) : 0
  const refundPercent = Math.round(EXPIRED_REFUND_RATE * 100)
  const showHypeBar = Boolean(
    event && !event.scheduled && eventOpen && session && !isBusiness && rsvp && !showRsvpForm
  )

  const toggleEditPlans = () => {
    haptics.selection()
    if (showRsvpForm && rsvp) {
      setBudget(rsvp.budget as BudgetValue)
      setAnswers(rsvp.answers)
      setArrivalTime(rsvp.arrival_time ?? '')
      setVitpTickets(rsvp.vitp_tickets)
      setUnforgettable(rsvp.unforgettable ?? '')
    }
    setShowRsvpForm((current) => !current)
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
            onPress={() => {
              haptics.selection()
              setBudget(option.value)
            }}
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
            onPress={() => {
              haptics.selection()
              setArrivalTime(option.value)
            }}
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
            onPress={() => {
              haptics.selection()
              setVitpTickets(option.value)
            }}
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
        onPress={() => {
          haptics.medium()
          void handleRsvp()
        }}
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
            contentContainerStyle={[
              styles.scrollContent,
              showHypeBar && { paddingBottom: 120 + insets.bottom },
            ]}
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
                {event && isAdmin ? (
                  <Pressable
                    onPress={() => {
                      haptics.warning()
                      setDeleteError(null)
                      setDeleteOpen(true)
                    }}
                    style={({ pressed }) => [styles.topAction, styles.topActionDanger, pressed && styles.topActionPressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Delete this event (admin)">
                    <Feather name="trash-2" size={14} color="#FF8888" />
                    <Text style={styles.topActionDangerText}>DELETE</Text>
                  </Pressable>
                ) : canReport ? (
                  <Pressable
                    onPress={() => {
                      if (reported) return
                      haptics.light()
                      setReportOpen(true)
                    }}
                    disabled={reported}
                    style={({ pressed }) => [styles.topAction, pressed && styles.topActionPressed]}
                    accessibilityRole="button"
                    accessibilityLabel={reported ? 'You reported this event' : 'Report this event'}>
                    <Feather name="flag" size={13} color={reported ? AfterhoursTheme.textMuted : AfterhoursTheme.textSecondary} />
                    <Text style={[styles.topActionText, reported && { color: AfterhoursTheme.textMuted }]}>
                      {reported ? 'REPORTED' : 'REPORT'}
                    </Text>
                  </Pressable>
                ) : null}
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
                <>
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
                      <FriendsGoingBadge
                        eventId={event.id}
                        eventName={event.artist_name}
                        variant="card"
                      />
                    </View>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        !session
                          ? 'Sign in to see organizer'
                          : `View ${creator ? `@${creator.username}` : 'organizer'} profile`
                      }
                      disabled={!!session && !creator}
                      onPress={() =>
                        // Guests can't see who organized the event: send them to sign in instead.
                        !session
                          ? handleSignIn()
                          : router.push({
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
                        {!session ? (
                          <Text style={styles.organizerUnavailable} numberOfLines={2}>
                            Sign in to see organizer
                          </Text>
                        ) : creatorLoading ? (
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
                      {session ? (
                        <View style={styles.organizerBadge}>
                          <Feather name="check" size={12} color={AfterhoursTheme.textDark} />
                          <Text style={styles.organizerBadgeText}>ORGANIZER</Text>
                        </View>
                      ) : (
                        <Feather name="chevron-right" size={16} color={AfterhoursTheme.textSecondary} />
                      )}
                    </Pressable>

                    <Pressable onPress={handleOpenMap} style={styles.mapLink}>
                      <Feather name="navigation" size={14} color={AfterhoursTheme.lime} />
                      <Text style={styles.mapLinkText}>SEE LOCATION</Text>
                      <Feather name="arrow-up-right" size={13} color={AfterhoursTheme.lime} />
                    </Pressable>

                    <View style={styles.divider} />
                    <Text style={styles.sectionTitle}>ABOUT THIS EVENT</Text>
                    <Text style={styles.details}>{event.details}</Text>
                  </View>
                </View>

                {feedback ? (
                  <Text style={[styles.feedback, isError ? styles.error : styles.success]}>
                    {feedback}
                  </Text>
                ) : null}
                {successToast ? (
                  <View style={styles.toastWrap}>
                    <EventSuccessToast key={successToast.id} message={successToast.message} />
                  </View>
                ) : null}

                    {hosting ? (
                      <View style={[styles.hostCard, isHost && styles.hostCardMine]}>
                        {isHost ? (
                          <View style={styles.hostingBanner}>
                            <Feather name="check-circle" size={14} color={AfterhoursTheme.textDark} />
                            <Text style={styles.hostingBannerText}>YOU’RE HOSTING THIS</Text>
                          </View>
                        ) : null}

                        <Pressable
                          onPress={() =>
                            router.push({ pathname: '/profile/[id]', params: { id: hosting.business_id } })
                          }
                          style={styles.hostIdentity}>
                          <View style={styles.hostIcon}>
                            <Feather name="speaker" size={16} color={AfterhoursTheme.textDark} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.hostEyebrow}>HOSTED BY</Text>
                            <Text style={styles.hostName} numberOfLines={1}>
                              {hosting.organization_name}
                            </Text>
                          </View>
                        </Pressable>

                        <View style={styles.hostRow}>
                          <Feather
                            name={hosting.hosted_at ? 'calendar' : 'clock'}
                            size={15}
                            color={hosting.hosted_at ? AfterhoursTheme.lime : '#FFC94D'}
                          />
                          <Text style={[styles.hostRowText, !hosting.hosted_at && styles.hostTba]}>
                            {formatHostedDate(hosting.hosted_at)}
                          </Text>
                        </View>

                        {isHost ? (
                          <View style={styles.hostRow}>
                            <Feather
                              name={hosting.ticket_url ? 'tag' : 'clock'}
                              size={15}
                              color={hosting.ticket_url ? AfterhoursTheme.lime : '#FFC94D'}
                            />
                            <Text
                              style={[styles.hostRowText, !hosting.ticket_url && styles.hostTba]}
                              numberOfLines={1}>
                              {hosting.ticket_url ?? TICKETS_TBA_LABEL}
                            </Text>
                          </View>
                        ) : null}

                        {!isBusiness && hosting.ticket_url ? (
                          <Pressable
                            onPress={() => {
                              haptics.light()
                              void handleGetTickets()
                            }}
                            style={({ pressed }) => [styles.hostTickets, pressed && styles.bigCtaPressed]}>
                            <Feather name="tag" size={16} color={AfterhoursTheme.textDark} />
                            <Text style={styles.hostTicketsText}>GET TICKETS</Text>
                            <Feather name="arrow-up-right" size={16} color={AfterhoursTheme.textDark} />
                          </Pressable>
                        ) : !isBusiness ? (
                          <View style={styles.hostTicketsTba}>
                            <Feather name="clock" size={15} color="#FFC94D" />
                            <Text style={styles.hostTicketsTbaText}>{TICKETS_TBA_LABEL}</Text>
                          </View>
                        ) : null}

                        {isHost && dropStatus === 'pending' ? (
                          <View style={styles.dropStatusPill}>
                            <Feather name="clock" size={12} color="#FFC94D" />
                            <Text style={styles.dropStatusText}>DROP REQUEST WAITING FOR AN ADMIN</Text>
                          </View>
                        ) : isHost && dropStatus === 'rejected' ? (
                          <View style={[styles.dropStatusPill, styles.dropStatusDeclined]}>
                            <Feather name="x-circle" size={12} color="#FF8888" />
                            <Text style={[styles.dropStatusText, { color: '#FF8888' }]}>
                              DROP DECLINED · YOU’RE STILL HOSTING
                            </Text>
                          </View>
                        ) : null}

                        {isHost && Date.parse(hosting.hosted_at ?? event.event_at) > Date.now() ? (
                          <View style={styles.hostActions}>
                            <Pressable
                              onPress={() => {
                                haptics.light()
                                setClaimSheet('edit')
                              }}
                              style={({ pressed }) => [styles.hostActionPrimary, pressed && styles.pressedSoft]}
                              accessibilityRole="button"
                              accessibilityLabel="Edit event details">
                              <Feather name="edit-3" size={14} color={AfterhoursTheme.textDark} />
                              <Text style={styles.hostActionPrimaryText}>
                                {hosting.hosted_at && hosting.ticket_url ? 'EDIT DETAILS' : 'ADD DATE & TICKETS'}
                              </Text>
                            </Pressable>
                            {dropStatus !== 'pending' ? (
                              <Pressable
                                onPress={() => {
                                  haptics.light()
                                  setDropOpen(true)
                                }}
                                style={({ pressed }) => [styles.hostActionGhost, pressed && styles.pressedSoft]}
                                accessibilityRole="button"
                                accessibilityLabel="Ask an admin to drop this event">
                                <Text style={styles.hostActionGhostText}>CAN’T HOST IT</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {showClaimWindow ? (
                      <View style={styles.claimWindowCard}>
                        <View style={styles.claimWindowHeader}>
                          <Feather name="clock" size={14} color="#FFC94D" />
                          <Text style={styles.claimWindowTitle}>
                            {claimDaysLeft === 0
                              ? 'LAST DAY FOR A VENUE TO CLAIM IT'
                              : `${claimDaysLeft} ${claimDaysLeft === 1 ? 'DAY' : 'DAYS'} LEFT FOR A VENUE TO CLAIM IT`}
                          </Text>
                        </View>
                        <Text style={styles.actionHint}>
                          {isBusiness
                            ? `Proposed nights stay open to venues for ${CLAIM_WINDOW_DAYS} days, or until their date if that’s sooner. After that the event closes and backers get ${refundPercent}% of their points back.`
                            : `Venues have ${CLAIM_WINDOW_DAYS} days from when this night was proposed to claim it, or until its date if that’s sooner. When one does, everyone who’s going gets notified: it’s happening.`}
                        </Text>
                        {!isBusiness ? (
                          <View style={styles.claimWindowRules}>
                            <View style={styles.claimWindowRule}>
                              <Feather name="rotate-ccw" size={13} color={AfterhoursTheme.lime} />
                              <Text style={styles.claimWindowRuleText}>
                                No venue in time? The event closes and you get {refundPercent}% of the points you invested back.
                              </Text>
                            </View>
                            <View style={styles.claimWindowRule}>
                              <Feather name="shield" size={13} color={AfterhoursTheme.lime} />
                              <Text style={styles.claimWindowRuleText}>
                                Removed by an admin? You get all of your points back.
                              </Text>
                            </View>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {event.scheduled && !isBusiness ? (
                      <View style={styles.actionCard}>
                        <View style={styles.scheduledHeader}>
                          <View style={styles.scheduledDetailBadge}>
                            <Feather name="tag" size={13} color={AfterhoursTheme.textDark} />
                            <Text style={styles.scheduledDetailBadgeText}>UP NEXT</Text>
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
                    ) : eventExpired ? (
                      <View style={styles.actionCard}>
                        <View style={styles.claimWindowHeader}>
                          <Feather name="rotate-ccw" size={14} color={AfterhoursTheme.textSecondary} />
                          <Text style={styles.actionTitle}>EXPIRED · NO VENUE CLAIMED IT</Text>
                        </View>
                        <Text style={styles.actionHint}>
                          {!isBusiness && pointsSpent > 0
                            ? `You invested ${pointsSpent.toLocaleString('en-US')} points. ${getExpiredRefund(pointsSpent).toLocaleString('en-US')} of them (${refundPercent}%) are back in your balance.`
                            : `No venue picked this night up within ${CLAIM_WINDOW_DAYS} days, so it’s closed. Everyone who backed it got ${refundPercent}% of their points back.`}
                        </Text>
                      </View>
                    ) : Date.parse(event.event_at) <= Date.now() ? (
                      <View style={styles.actionCard}>
                        <Text style={styles.actionTitle}>EVENT CLOSED</Text>
                        <Text style={styles.actionHint}>
                          This event has already started and is no longer taking sign-ups or point investments.
                        </Text>
                      </View>
                    ) : isBusinessPending ? (
                      <View style={styles.actionCard}>
                        <Text style={styles.actionTitle}>BUSINESS ACCOUNT PENDING</Text>
                        <Text style={styles.actionHint}>
                          Organizer tools for this event unlock once an admin approves your business account.
                        </Text>
                      </View>
                    ) : isBusiness ? (
                      <View style={styles.actionCard}>
                        <View style={styles.businessHeaderRow}>
                          <Text style={[styles.actionTitle, styles.businessHeaderTitle]}>ORGANIZER VIEW</Text>
                          {interestedCount >= businessVoteThreshold ? (
                            <View style={[styles.thresholdPill, styles.thresholdPillReady]}>
                              <Text style={[styles.thresholdPillText, styles.thresholdPillTextReady]}>
                                THRESHOLD MET
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <View>
                          <View style={styles.bizStatRow}>
                            <Text style={styles.bizStatValue}>{interestedCount}</Text>
                            <Text style={styles.bizStatUnit}>/ {businessVoteThreshold} PEOPLE GOING</Text>
                          </View>
                          <View style={styles.bizProgressTrack}>
                            <View
                              style={[
                                styles.bizProgressFill,
                                {
                                  width: `${Math.min(100, Math.round((interestedCount / Math.max(1, businessVoteThreshold)) * 100))}%`,
                                },
                              ]}
                            />
                          </View>
                          <View style={styles.bizCityRow}>
                            <Feather name="map-pin" size={12} color={AfterhoursTheme.textSecondary} />
                            <Text style={styles.bizCityText} numberOfLines={1}>
                              {resolveEventCity(event) ?? 'City not detected'}
                              {activityCities.length > 0
                                ? eventMatchesSelectedCities(event, activityCities)
                                  ? ' · in your area'
                                  : ' · outside your cities'
                                : ''}
                            </Text>
                          </View>
                        </View>

                        {demandSummary?.claimed_by_me || claimedLocally || isHost ? null : demandSummary?.claimed_org_name ? (
                          <Text style={styles.actionHint}>
                            Already claimed by {demandSummary.claimed_org_name}.
                          </Text>
                        ) : interestedCount >= businessVoteThreshold ? (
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
                            You can claim it once {businessVoteThreshold} people are going.
                          </Text>
                        )}

                        <View style={styles.bizTools}>
                          <Pressable
                            onPress={() => {
                              haptics.selection()
                              setShowDemand((current) => !current)
                            }}
                            disabled={!demandSummary}
                            style={({ pressed }) => [
                              styles.bizTool,
                              showDemand && styles.bizToolActive,
                              !demandSummary && styles.disabled,
                              pressed && styles.pressedSoft,
                            ]}
                            accessibilityRole="button"
                            accessibilityState={{ expanded: showDemand }}>
                            <Feather
                              name="users"
                              size={14}
                              color={showDemand ? AfterhoursTheme.textDark : AfterhoursTheme.lime}
                            />
                            <Text style={[styles.bizToolText, showDemand && styles.bizToolTextActive]}>
                              CROWD DETAILS
                            </Text>
                            <Feather
                              name={showDemand ? 'chevron-up' : 'chevron-down'}
                              size={14}
                              color={showDemand ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
                            />
                          </Pressable>
                          {!event.scheduled ? (
                            <Pressable
                              onPress={() => {
                                haptics.selection()
                                router.push({ pathname: '/event-analytics/[id]', params: { id: event.id } })
                              }}
                              style={({ pressed }) => [styles.bizTool, pressed && styles.pressedSoft]}
                              accessibilityRole="button">
                              <Feather name="bar-chart-2" size={14} color={AfterhoursTheme.lime} />
                              <Text style={styles.bizToolText}>ANALYTICS</Text>
                              <Feather name="arrow-up-right" size={14} color={AfterhoursTheme.textSecondary} />
                            </Pressable>
                          ) : null}
                        </View>

                        {showDemand && demandSummary ? (
                          <View style={styles.demandBox}>
                            <DemandSection title="EXPECTED SPEND" subtitle="Budget selected by attendees">
                              {budgetOptions.map((option) => (
                                <DemandProgressRow
                                  key={option.value}
                                  label={option.label}
                                  count={demandSummary.budget_counts?.[option.value] ?? 0}
                                  total={demandSummary.total_rsvps}
                                />
                              ))}
                            </DemandSection>

                            <DemandSection title="ARRIVAL TIME" subtitle="When attendees expect to arrive">
                              {arrivalTimeOptions.map((option) => (
                                <DemandProgressRow
                                  key={option.value}
                                  label={option.label}
                                  count={demandSummary.arrival_time_counts?.[option.value] ?? 0}
                                  total={demandSummary.total_rsvps}
                                />
                              ))}
                            </DemandSection>

                            <DemandSection title="VIP INTEREST" subtitle="Premium ticket interest">
                              {[
                                { value: 'true', label: 'Interested' },
                                { value: 'false', label: 'Not interested' },
                              ].map((option) => (
                                <DemandProgressRow
                                  key={option.value}
                                  label={option.label}
                                  count={demandSummary.vitp_tickets_counts?.[option.value] ?? 0}
                                  total={demandSummary.total_rsvps}
                                />
                              ))}
                            </DemandSection>

                            <DemandSection title="GROUP SIZE" subtitle="How many people are attending">
                              {peopleOptions.map((option) => (
                                <DemandProgressRow
                                  key={option}
                                  label={option}
                                  count={demandSummary.people_counts?.[option] ?? 0}
                                  total={demandSummary.total_rsvps}
                                />
                              ))}
                            </DemandSection>

                            <DemandSection title="ATTENDEE SEX" subtitle="Self-reported profile information">
                              {[
                                'Male',
                                'Female',
                                'Other / Prefer not to say',
                              ].map((option) => (
                                <DemandProgressRow
                                  key={option}
                                  label={option}
                                  count={demandSummary.sex_counts?.[option] ?? 0}
                                  total={countTotal(demandSummary.sex_counts)}
                                />
                              ))}
                            </DemandSection>

                            <DemandSection title="ATTENDEE AGE" subtitle="Age ranges from profile birth dates">
                              {['Under 18', '18–24', '25–34', '35–44', '45–54', '55+'].map(
                                (option) => (
                                  <DemandProgressRow
                                    key={option}
                                    label={option}
                                    count={demandSummary.age_category_counts?.[option] ?? 0}
                                    total={countTotal(demandSummary.age_category_counts)}
                                  />
                                )
                              )}
                            </DemandSection>

                            {event.organizer_questions.map((question) => {
                              const answerData = demandSummary.answer_counts?.[question.id]
                              return (
                                <DemandSection key={question.id} title={question.prompt}>
                                  {question.type === 'choice' && answerData && !Array.isArray(answerData) ? (
                                    <>
                                      {(question.options ?? []).map((option) => (
                                        <DemandProgressRow
                                          key={option}
                                          label={option}
                                          count={answerData[option] ?? 0}
                                          total={demandSummary.total_rsvps}
                                        />
                                      ))}
                                    </>
                                  ) : Array.isArray(answerData) ? (
                                    <View style={styles.demandAnswers}>
                                      {answerData.length > 0 ? (
                                        answerData.map((answer, index) => (
                                          <Text key={`${answer}-${index}`} style={styles.demandAnswer}>
                                            {answer}
                                          </Text>
                                        ))
                                      ) : (
                                        <Text style={styles.demandEmpty}>No responses yet.</Text>
                                      )}
                                    </View>
                                  ) : null}
                                </DemandSection>
                              )
                            })}

                            <DemandSection
                              title="UNFORGETTABLE MOMENTS"
                              subtitle="What attendees want from this event">
                              <View style={styles.demandAnswers}>
                                {(demandSummary.unforgettable_answers ?? []).length > 0 ? (
                                  (demandSummary.unforgettable_answers ?? [])
                                    .slice(0, showAllUnforgettable ? undefined : 3)
                                    .map((answer, index) => (
                                      <Text key={`${answer}-${index}`} style={styles.demandAnswer}>
                                        {answer}
                                      </Text>
                                    ))
                                ) : (
                                  <Text style={styles.demandEmpty}>No responses yet.</Text>
                                )}
                              </View>
                              {(demandSummary.unforgettable_answers?.length ?? 0) > 3 ? (
                                <Pressable
                                  onPress={() => setShowAllUnforgettable((current) => !current)}
                                  style={styles.demandShowMoreButton}>
                                  <Text style={styles.demandShowMoreText}>
                                    {showAllUnforgettable
                                      ? 'SHOW LESS'
                                      : `SHOW MORE (${demandSummary.unforgettable_answers.length - 3})`}
                                  </Text>
                                  <Feather
                                    name={showAllUnforgettable ? 'chevron-up' : 'chevron-down'}
                                    size={15}
                                    color={AfterhoursTheme.lime}
                                  />
                                </Pressable>
                              ) : null}
                            </DemandSection>
                          </View>
                        ) : null}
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
                        {!rsvp && pointsSpent > 0 ? (
                          // Opted out after hyping: the points stay with the event, so keep showing them.
                          // HYPE IT UP stays hidden (showHypeBar needs an RSVP) until they join again.
                          <View style={styles.investedCard}>
                            <View style={styles.hypeLabelRow}>
                              <Feather name="zap" size={12} color={AfterhoursTheme.lime} />
                              <Text style={styles.hypeLabel}>YOUR HYPE</Text>
                            </View>
                            <View style={styles.hypeValueRow}>
                              <AnimatedCounter value={pointsSpent} style={styles.hypeValue} />
                              <Text style={styles.hypeUnit}>PTS</Text>
                            </View>
                            <Text style={styles.hypeHint}>
                              Still backing this night. Say you’re going again to hype it up more.
                            </Text>
                          </View>
                        ) : null}
                        {!rsvp ? (
                          <View style={styles.actionCard} pointerEvents={busy ? 'none' : 'auto'}>
                            <View style={styles.joinHeader}>
                              <View style={styles.joinHeaderText}>
                                <Text style={styles.joinTitle}>ARE YOU GOING?</Text>
                                <Text style={styles.actionHint}>
                                  Tell the organizer your plans, then lock in your spot for 5 points.
                                  Points are not refunded if you opt out.
                                </Text>
                              </View>
                            </View>
                            {planFieldsContent}
                            <Pressable
                              disabled={busy}
                              onPress={() => {
                                haptics.medium()
                                void handleRsvp()
                              }}
                              style={({ pressed }) => [
                                styles.bigCta,
                                pressed && styles.bigCtaPressed,
                                busy && styles.disabled,
                              ]}>
                              {busy ? (
                                <ActivityIndicator color={AfterhoursTheme.textDark} />
                              ) : (
                                <>
                                  <Feather name="check" size={18} color={AfterhoursTheme.textDark} />
                                  <Text style={styles.bigCtaText}>
                                    I’M GOING · {JOIN_COST_POINTS} PTS
                                  </Text>
                                </>
                              )}
                            </Pressable>
                          </View>
                        ) : (
                          <Animated.View
                            pointerEvents={busy ? 'none' : 'auto'}
                            style={[
                              styles.goingCard,
                              {
                                opacity: goingEntrance,
                                transform: [
                                  {
                                    scale: goingEntrance.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [0.9, 1],
                                    }),
                                  },
                                ],
                              },
                            ]}>
                            <LinearGradient
                              colors={[AfterhoursTheme.lime, '#A9D400']}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 1 }}
                              style={styles.goingHero}>
                              <Animated.View
                                style={[
                                  styles.goingCheck,
                                  {
                                    transform: [
                                      {
                                        scale: goingEntrance.interpolate({
                                          inputRange: [0, 0.6, 1],
                                          outputRange: [0.2, 1.15, 1],
                                        }),
                                      },
                                    ],
                                  },
                                ]}>
                                <Feather name="check" size={30} color={AfterhoursTheme.lime} />
                              </Animated.View>
                              <Text style={styles.goingTitle}>YOU’RE GOING</Text>
                              <Text style={styles.goingSubtitle} numberOfLines={2}>
                                You’re on the list for {event.artist_name}
                              </Text>
                            </LinearGradient>

                            <View style={styles.goingBody}>
                              <View style={styles.planChips}>
                                <PlanChip
                                  icon="credit-card"
                                  label={
                                    budgetOptions.find((option) => option.value === rsvp.budget)?.label ??
                                    'Budget not set'
                                  }
                                />
                                {rsvp.arrival_time ? (
                                  <PlanChip
                                    icon="clock"
                                    label={
                                      arrivalTimeOptions.find(
                                        (option) => option.value === rsvp.arrival_time
                                      )?.label ?? rsvp.arrival_time.slice(0, 5)
                                    }
                                  />
                                ) : null}
                                {rsvp.answers.people ? (
                                  <PlanChip icon="users" label={rsvp.answers.people} />
                                ) : null}
                              </View>

                              <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ expanded: showRsvpForm }}
                                onPress={toggleEditPlans}
                                style={({ pressed }) => [styles.editPlansButton, pressed && styles.pressedSoft]}>
                                <Feather
                                  name={showRsvpForm ? 'x' : 'edit-2'}
                                  size={13}
                                  color={AfterhoursTheme.lime}
                                />
                                <Text style={styles.editPlansText}>
                                  {showRsvpForm ? 'CLOSE' : 'EDIT MY PLANS'}
                                </Text>
                              </Pressable>
                              {showRsvpForm ? <View style={styles.planForm}>{planFormContent}</View> : null}

                              <View style={styles.hypeStats}>
                                <View style={styles.hypeStatMain}>
                                  <View style={styles.hypeLabelRow}>
                                    <Feather name="zap" size={12} color={AfterhoursTheme.lime} />
                                    <Text style={styles.hypeLabel}>YOUR HYPE</Text>
                                  </View>
                                  <View style={styles.hypeValueRow}>
                                    <AnimatedCounter value={pointsSpent} style={styles.hypeValue} />
                                    <Text style={styles.hypeUnit}>PTS</Text>
                                  </View>
                                  <Text style={styles.hypeHint}>
                                    {pointsSpent > 0
                                      ? 'invested in this night'
                                      : 'Nothing invested yet. Hype it up!'}
                                  </Text>
                                </View>
                                <View style={styles.hypeStatSide}>
                                  <View style={styles.hypeSideItem}>
                                    <Text style={styles.hypeLabel}>EVENT TOTAL</Text>
                                    <AnimatedCounter value={event.total_points} style={styles.hypeSideValue} />
                                  </View>
                                  <View style={styles.hypeSideDivider} />
                                  <View style={styles.hypeSideItem}>
                                    <Text style={styles.hypeLabel}>YOUR BALANCE</Text>
                                    <AnimatedCounter value={availablePoints} style={styles.hypeSideValue} />
                                  </View>
                                </View>
                              </View>

                              <Pressable
                                onPress={openOptOut}
                                accessibilityRole="button"
                                accessibilityLabel="Can't make it. Take me off the list"
                                style={({ pressed }) => [styles.optOutButton, pressed && styles.optOutButtonPressed]}>
                                <Feather name="log-out" size={15} color="#FF8888" />
                                <Text style={styles.optOutText}>CAN’T MAKE IT</Text>
                              </Pressable>
                            </View>
                          </Animated.View>
                        )}
                      </>
                    )}
                </>
              )}
            </View>
          </ScrollView>

          {showHypeBar && event ? (
            <View style={[styles.hypeBar, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
              <View style={styles.hypeBarInner}>
                <View style={styles.hypeBarInfo}>
                  <Text style={styles.hypeBarLabel}>YOUR BALANCE</Text>
                  <View style={styles.hypeBarValueRow}>
                    <AnimatedCounter value={availablePoints} style={styles.hypeBarValue} />
                    <Text style={styles.hypeBarUnit}>PTS</Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hype it up: invest points in this event"
                  disabled={busy || availablePoints < 1}
                  onPress={openHypeSheet}
                  style={({ pressed }) => [
                    styles.hypeBarButton,
                    pressed && styles.bigCtaPressed,
                    (busy || availablePoints < 1) && styles.disabled,
                  ]}>
                  <Feather name="zap" size={17} color={AfterhoursTheme.textDark} />
                  <Text style={styles.hypeBarButtonText}>
                    {availablePoints < 1 ? 'NO POINTS LEFT' : 'HYPE IT UP'}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </KeyboardAvoidingView>

        {event ? (
          <HypeSheet
            visible={hypeOpen}
            eventName={event.artist_name}
            availablePoints={availablePoints}
            alreadyInvested={pointsSpent}
            onConfirm={investPoints}
            onClosed={(amount) => void handleHypeClosed(amount)}
          />
        ) : null}

        {event ? (
          <ReportSheet
            visible={reportOpen}
            eventName={event.artist_name}
            onSubmit={submitReport}
            onClose={() => setReportOpen(false)}
          />
        ) : null}

        {event ? (
          <ClaimEventSheet
            visible={claimSheet !== null}
            mode={claimSheet ?? 'claim'}
            eventName={event.artist_name}
            suggestedDate={event.event_at}
            initialHostedAt={claimSheet === 'edit' ? hosting?.hosted_at ?? null : null}
            initialTicketUrl={claimSheet === 'edit' ? hosting?.ticket_url ?? null : null}
            initialDetails={
              claimSheet === 'edit'
                ? {
                    artistName: event.artist_name,
                    venueName: event.venue_name,
                    latitude: event.latitude,
                    longitude: event.longitude,
                  }
                : null
            }
            onSubmit={submitClaimSheet}
            onClose={() => setClaimSheet(null)}
          />
        ) : null}

        {event && isHost ? (
          <DropRequestSheet
            visible={dropOpen}
            eventName={event.artist_name}
            onSubmit={submitDropRequest}
            onClose={() => setDropOpen(false)}
          />
        ) : null}

        <ConfirmDialog
          visible={deleteOpen}
          icon="trash-2"
          title="Delete this event?"
          message="It will be removed for everyone. Points people invested are refunded. This cannot be undone."
          confirmLabel="DELETE EVENT"
          cancelLabel="KEEP IT"
          destructive
          busy={deleteBusy}
          error={deleteError}
          onConfirm={() => void confirmAdminDelete()}
          onCancel={() => {
            if (deleteBusy) return
            setDeleteOpen(false)
          }}
        />

        <ConfirmDialog
          visible={optOutOpen}
          icon="log-out"
          title="Can’t make it?"
          message={
            pointsSpent > 0
              ? `We’ll take you off the list and remove your answers. The ${pointsSpent.toLocaleString('en-US')} points you invested stay with the event.`
              : 'We’ll take you off the list and remove your answers. You can join again anytime before the event starts.'
          }
          confirmLabel="YES, I’M OUT"
          cancelLabel="KEEP MY SPOT"
          destructive
          busy={optOutBusy}
          error={optOutError}
          onConfirm={() => void handleOptOut()}
          onCancel={() => {
            if (optOutBusy) return
            haptics.light()
            setOptOutOpen(false)
          }}
        />
      </SafeAreaView>
    </GraffitiBackground>
  )
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: 'calendar' | 'map-pin' | 'music'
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

function PlanChip({
  icon,
  label,
}: {
  icon: React.ComponentProps<typeof Feather>['name']
  label: string
}) {
  return (
    <View style={styles.planChip}>
      <Feather name={icon} size={12} color={AfterhoursTheme.lime} />
      <Text style={styles.planChipText} numberOfLines={1}>
        {label}
      </Text>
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
              onPress={() => {
                haptics.selection()
                onChange(option)
              }}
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

function DemandSection({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <View style={styles.demandSection}>
      <View style={styles.demandSectionHeader}>
        <Text style={styles.demandSectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.demandSectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {children}
    </View>
  )
}

function DemandProgressRow({
  label,
  count,
  total,
}: {
  label: string
  count: number
  total: number
}) {
  const percentage = total > 0 ? Math.min(100, Math.round((count / total) * 100)) : 0

  return (
    <View style={styles.demandProgressRow}>
      <View style={styles.demandProgressHeader}>
        <Text style={styles.demandProgressLabel}>{label}</Text>
        <Text style={styles.demandProgressValue}>
          {count} · {percentage}%
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${label}: ${percentage}%`}
        accessibilityValue={{ min: 0, max: 100, now: percentage }}
        style={styles.demandProgressTrack}>
        <View style={[styles.demandProgressFill, { width: `${percentage}%` }]} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  keyboardAvoiding: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 32 },
  phoneColumn: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  hostCard: {
    marginTop: 14,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.3)',
    backgroundColor: AfterhoursTheme.surface,
    gap: 12,
  },
  hostTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hostIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  hostIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  hostCardMine: { borderColor: AfterhoursTheme.lime, borderWidth: 1.5 },
  hostingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  hostingBannerText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.9 },
  hostActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  hostActionPrimary: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
  },
  hostActionPrimaryText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900', letterSpacing: 0.6 },
  hostActionGhost: {
    height: 44,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,136,136,0.45)',
  },
  hostActionGhostText: { color: '#FF8888', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  dropStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,201,77,0.12)',
  },
  dropStatusDeclined: { backgroundColor: 'rgba(255,136,136,0.12)' },
  dropStatusText: { color: '#FFC94D', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  bizStatRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  bizStatValue: {
    color: AfterhoursTheme.lime,
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  bizStatUnit: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  bizProgressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    overflow: 'hidden',
    marginTop: 8,
  },
  bizProgressFill: { height: '100%', borderRadius: 999, backgroundColor: AfterhoursTheme.lime },
  bizCityRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  bizCityText: { flex: 1, color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '600' },
  bizTools: { flexDirection: 'row', gap: 8 },
  bizTool: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: '#111111',
  },
  bizToolActive: { backgroundColor: AfterhoursTheme.lime, borderColor: AfterhoursTheme.lime },
  bizToolText: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  bizToolTextActive: { color: AfterhoursTheme.textDark },
  hostEyebrow: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  hostName: { color: AfterhoursTheme.textPrimary, fontSize: 17, fontWeight: '900', marginTop: 1 },
  hostEdit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212,255,0,0.4)',
  },
  hostEditText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  hostRowText: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  hostTba: { color: '#FFC94D', letterSpacing: 0.6 },
  hostTickets: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: AfterhoursTheme.lime,
  },
  hostTicketsText: { color: AfterhoursTheme.textDark, fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  hostTicketsTba: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,201,77,0.5)',
  },
  hostTicketsTbaText: { color: '#FFC94D', fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  topAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  topActionPressed: { opacity: 0.7 },
  topActionText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  topActionDanger: { borderColor: 'rgba(255,136,136,0.45)', backgroundColor: 'rgba(255,136,136,0.08)' },
  topActionDangerText: { color: '#FF8888', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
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
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 20,
    padding: 18,
    marginTop: 14,
    gap: 12,
  },
  toastWrap: { marginTop: 14 },
  joinHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 },
  joinHeaderText: { flex: 1, gap: 3 },
  joinTitle: { color: AfterhoursTheme.textPrimary, fontSize: 20, fontWeight: '900', letterSpacing: 0.2 },
  bigCta: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
    borderRadius: 16,
    backgroundColor: AfterhoursTheme.lime,
  },
  bigCtaPressed: { backgroundColor: AfterhoursTheme.limePressed, transform: [{ scale: 0.98 }] },
  bigCtaText: { color: AfterhoursTheme.textDark, fontSize: 15, fontWeight: '900', letterSpacing: 1 },
  pressedSoft: { opacity: 0.65 },
  analyticsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  analyticsButtonText: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  goingCard: {
    marginTop: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.45)',
    backgroundColor: AfterhoursTheme.surface,
    overflow: 'hidden',
  },
  goingHero: { alignItems: 'center', paddingTop: 24, paddingBottom: 22, paddingHorizontal: 18 },
  goingCheck: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.textDark,
    marginBottom: 12,
  },
  goingTitle: {
    color: AfterhoursTheme.textDark,
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  goingSubtitle: {
    color: 'rgba(10, 10, 10, 0.72)',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 3,
  },
  goingBody: { padding: 18, gap: 14 },
  planChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  planChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  planChipText: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  editPlansButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    paddingVertical: 4,
  },
  editPlansText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  hypeStats: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#101010',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  investedCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 16,
    padding: 16,
    gap: 4,
    marginTop: 14,
    marginBottom: 14,
  },
  hypeStatMain: { flex: 1.3, justifyContent: 'center', gap: 2 },
  hypeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  hypeLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  hypeValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  hypeValue: {
    color: AfterhoursTheme.lime,
    fontSize: 44,
    fontWeight: '900',
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  },
  hypeUnit: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '900' },
  hypeHint: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '600' },
  hypeStatSide: {
    flex: 1,
    justifyContent: 'center',
    gap: 9,
    paddingLeft: 12,
    borderLeftWidth: 1,
    borderLeftColor: AfterhoursTheme.border,
  },
  hypeSideItem: { gap: 2 },
  hypeSideDivider: { height: 1, backgroundColor: AfterhoursTheme.border },
  hypeSideValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 18,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  optOutButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 136, 136, 0.45)',
    backgroundColor: 'rgba(255, 136, 136, 0.08)',
  },
  optOutButtonPressed: { backgroundColor: 'rgba(255, 136, 136, 0.16)', transform: [{ scale: 0.98 }] },
  optOutText: {
    color: '#FF8888',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  hypeBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(10, 10, 10, 0.94)',
    borderTopWidth: 1,
    borderTopColor: AfterhoursTheme.border,
  },
  hypeBarInner: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  hypeBarInfo: { flex: 1, gap: 1 },
  hypeBarLabel: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  hypeBarValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  hypeBarValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 22,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  hypeBarUnit: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900' },
  hypeBarButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 22,
    borderRadius: 16,
    backgroundColor: AfterhoursTheme.lime,
  },
  hypeBarButtonText: { color: AfterhoursTheme.textDark, fontSize: 14, fontWeight: '900', letterSpacing: 0.9 },
  actionTitle: { color: AfterhoursTheme.textPrimary, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  actionHint: { color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 17 },
  claimWindowCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: 'rgba(255, 201, 77, 0.35)',
    borderRadius: 20,
    padding: 18,
    marginTop: 14,
    gap: 10,
  },
  claimWindowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  claimWindowTitle: { flex: 1, color: '#FFC94D', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  claimWindowRules: { gap: 8, marginTop: 2 },
  claimWindowRule: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  claimWindowRuleText: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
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
  planForm: { gap: 10, paddingTop: 6 },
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
  demandBox: { gap: 10, marginTop: 2 },
  demandHero: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
    paddingVertical: 16,
  },
  demandHeroLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  demandHeroValue: {
    color: AfterhoursTheme.lime,
    fontSize: 34,
    fontWeight: '900',
    lineHeight: 38,
    fontVariant: ['tabular-nums'],
  },
  demandHeroHint: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
  },
  demandSection: {
    gap: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: '#111111',
    padding: 12,
  },
  demandSectionHeader: { gap: 2 },
  demandSectionTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  demandSectionSubtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    lineHeight: 14,
  },
  demandProgressRow: { gap: 6 },
  demandProgressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  demandProgressLabel: {
    flex: 1,
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  demandProgressValue: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  demandProgressTrack: {
    height: 8,
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.border,
  },
  demandProgressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  demandAnswers: { gap: 7 },
  demandAnswer: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    lineHeight: 18,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: AfterhoursTheme.surface,
  },
  demandEmpty: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontStyle: 'italic',
  },
  demandShowMoreButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  demandShowMoreText: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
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
