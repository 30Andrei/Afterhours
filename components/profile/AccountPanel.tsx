import { Feather } from '@expo/vector-icons'
import { decode } from 'base64-arraybuffer'
import * as ImagePicker from 'expo-image-picker'
import { router, useFocusEffect } from 'expo-router'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { EventListCard } from '@/components/events/EventListCard'
import { FollowStats } from '@/components/social/FollowControls'
import { useImageViewer } from '@/components/ImageViewer'
import { fetchFollowStats, type FollowStats as FollowStatsData } from '@/lib/follows'
import { AfterhoursTheme } from '@/constants/Colors'
import {
  BusinessLocationsPicker,
  citiesToLocationItems,
  extractUniqueCities,
  type BusinessLocationItem,
} from '@/components/profile/CountyCityPicker'
import { DateOfBirthField } from '@/components/profile/DateOfBirthField'
import { synchronizeBusinessProfile } from '@/lib/business-profile'
import { claimEventWithDetails } from '@/lib/hosting'
import { ClaimEventSheet } from '@/components/business/ClaimEventSheet'
import { type EventSummary } from '@/lib/events'
import { useAuth, type Profile } from '@/lib/auth-context'
import {
  fetchBusinessProfileEvents,
  fetchProfileEvents,
  type ProfileVotedEvent,
} from '@/lib/profile-events'
import { supabase } from '@/lib/supabase'
import { haptics } from '@/lib/haptics'

type Sex = Profile['sex']
const sexOptions: Sex[] = ['Male', 'Female', 'Other / Prefer not to say']
const usernameCooldownMs = 30 * 24 * 60 * 60 * 1000

const mockPointPackages = [
  { id: 'starter', points: 100, price: 'RON 9.99', label: 'STARTER' },
  { id: 'popular', points: 300, price: 'RON 24.99', label: 'MOST POPULAR' },
  { id: 'boost', points: 700, price: 'RON 49.99', label: 'BEST VALUE' },
] as const

function formatLocalDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isValidBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > formatLocalDate(new Date())) return false
  const parsed = new Date(`${value}T12:00:00`)
  return !Number.isNaN(parsed.getTime()) && formatLocalDate(parsed) === value
}

function getRomanianDate(value: string | Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value))
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function getPreviousRomanianDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  const previous = new Date(Date.UTC(year, month - 1, day - 1))
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(previous.getUTCDate()).padStart(2, '0')}`
}

function getDailyRewardPoints(streak: number) {
  if (streak <= 7) return 1
  if (streak <= 14) return 3
  if (streak <= 21) return 6
  return 10
}

function parseDailyBonusResult(value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  if (!('points_awarded' in value) || !('streak' in value)) return null

  const pointsAwarded = value.points_awarded
  const streak = value.streak
  if (
    typeof pointsAwarded !== 'number' ||
    !Number.isSafeInteger(pointsAwarded) ||
    typeof streak !== 'number' ||
    !Number.isSafeInteger(streak) ||
    pointsAwarded < 1 ||
    streak < 1
  ) {
    return null
  }

  return { pointsAwarded, streak }
}

function getReadableDate(value: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Europe/Bucharest',
  }).format(value)
}

export function AccountPanel({
  profile,
  mode = 'view',
}: {
  profile: Profile
  mode?: 'view' | 'edit'
}) {
  const {
    session,
    isBusiness,
    isBusinessPending,
    businessApproval,
    organizationName: contextOrgName,
    activityCities: contextCities,
    businessVoteThreshold,
    refreshProfile,
  } = useAuth()
  const [email, setEmail] = useState(session?.user.email ?? profile.email)
  const [username, setUsername] = useState(profile.username)
  const [dateOfBirth, setDateOfBirth] = useState(profile.date_of_birth)
  const [sex, setSex] = useState<Sex>(profile.sex)
  const [organizationName, setOrganizationName] = useState(contextOrgName ?? '')
  const [businessLocations, setBusinessLocations] = useState<BusinessLocationItem[]>(() =>
    citiesToLocationItems(contextCities)
  )
  const [organizedEvents, setOrganizedEvents] = useState<EventSummary[]>([])
  const [votedEvents, setVotedEvents] = useState<ProfileVotedEvent[]>([])
  const [totalPointsSpent, setTotalPointsSpent] = useState(0)
  const [claimedBusinessEvents, setClaimedBusinessEvents] = useState<EventSummary[]>([])
  const [availableBusinessEvents, setAvailableBusinessEvents] = useState<EventSummary[]>([])
  const [profileEventsLoading, setProfileEventsLoading] = useState(false)
  const [profileEventsError, setProfileEventsError] = useState<string | null>(null)
  const [claimingBusinessEventId, setClaimingBusinessEventId] = useState<string | null>(null)
  const [claimTarget, setClaimTarget] = useState<EventSummary | null>(null)
  const [saving, setSaving] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarRefreshKey, setAvatarRefreshKey] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [followStats, setFollowStats] = useState<FollowStatsData | null>(null)
  const openImage = useImageViewer()

  const loadFollowStats = useCallback(async () => {
    try {
      setFollowStats(await fetchFollowStats(profile.id, profile.id))
    } catch (caught) {
      // Secondary info: keep the last known numbers
      console.error('[AccountPanel] Could not load follow stats:', caught)
    }
  }, [profile.id])

  // Refetch when returning to the profile, e.g. after following someone
  useFocusEffect(
    useCallback(() => {
      void loadFollowStats()
    }, [loadFollowStats])
  )
  const [isError, setIsError] = useState(false)
  const [showPointsModal, setShowPointsModal] = useState(false)
  const [selectedPackageId, setSelectedPackageId] = useState<(typeof mockPointPackages)[number]['id']>(
    'popular'
  )
  const [mockPurchaseComplete, setMockPurchaseComplete] = useState(false)
  const profileEventsRequestId = useRef(0)
  const businessClaimLock = useRef(false)
  const modalAnim = useRef(new Animated.Value(0)).current
  const selectedPackage =
    mockPointPackages.find((pack) => pack.id === selectedPackageId) ?? mockPointPackages[1]

  // Spring the points modal in every time it opens
  useEffect(() => {
    if (!showPointsModal) return
    modalAnim.setValue(0)
    Animated.spring(modalAnim, {
      toValue: 1,
      damping: 15,
      stiffness: 170,
      mass: 0.9,
      useNativeDriver: true,
    }).start()
  }, [showPointsModal, modalAnim])

  useEffect(() => {
    setEmail(session?.user.email ?? profile.email)
    setUsername(profile.username)
    setDateOfBirth(profile.date_of_birth)
    setSex(profile.sex)
  }, [
    profile.date_of_birth,
    profile.email,
    profile.sex,
    profile.username,
    session?.user.email,
  ])

  const citiesSignature = contextCities.join('|')

  useEffect(() => {
    setOrganizationName(contextOrgName ?? '')
    setBusinessLocations(citiesToLocationItems(contextCities))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citiesSignature, contextOrgName])

  useEffect(() => {
    let active = true
    if (!profile.avatar_path) {
      setAvatarUrl(null)
      return () => {
        active = false
      }
    }

    void supabase.storage
      .from('avatars')
      .createSignedUrl(profile.avatar_path, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setFeedback(`Unable to load your profile photo: ${error.message}`)
          setIsError(true)
          return
        }
        setAvatarUrl(data.signedUrl)
      })
      .catch((caught: Error) => {
        if (!active) return
        setFeedback(`Unable to load your profile photo: ${caught.message}`)
        setIsError(true)
      })

    return () => {
      active = false
    }
  }, [avatarRefreshKey, profile.avatar_path])

  const canClaimBonus = useMemo(
    () =>
      !profile.last_daily_bonus_at ||
      getRomanianDate(profile.last_daily_bonus_at) !== getRomanianDate(new Date()),
    [profile.last_daily_bonus_at]
  )
  const todayRomanianDate = getRomanianDate(new Date())
  const previousRomanianDate = getPreviousRomanianDate(todayRomanianDate)
  const lastBonusDate = profile.last_daily_bonus_at
    ? getRomanianDate(profile.last_daily_bonus_at)
    : null
  const storedStreak = Number.isSafeInteger(profile.daily_login_streak)
    ? Math.max(0, profile.daily_login_streak)
    : 0
  const streakIsActive =
    lastBonusDate === todayRomanianDate || lastBonusDate === previousRomanianDate
  const visibleStreak = streakIsActive ? storedStreak : 0
  const nextClaimStreak = streakIsActive ? storedStreak + 1 : 1
  const dailyRewardPoints = getDailyRewardPoints(nextClaimStreak)

  const canChangeUsername =
    Date.now() >= new Date(profile.username_changed_at).getTime() + usernameCooldownMs
  const nextUsernameChange = new Date(
    new Date(profile.username_changed_at).getTime() + usernameCooldownMs
  )

  const setNotice = (message: string, error = false) => {
    if (message) {
      if (error) haptics.error()
      else haptics.success()
    }
    setFeedback(message)
    setIsError(error)
  }
  const isEditing = mode === 'edit'

  const loadProfileEvents = useCallback(async () => {
    const requestId = ++profileEventsRequestId.current
    setProfileEventsLoading(true)
    setProfileEventsError(null)
    try {
      const {
        organizedEvents: nextOrganizedEvents,
        votedEvents: nextVotedEvents,
        totalPointsSpent: nextTotalPointsSpent,
      } = await fetchProfileEvents(profile.id)
      if (requestId !== profileEventsRequestId.current) return
      setOrganizedEvents(nextOrganizedEvents)
      setVotedEvents(nextVotedEvents)
      setTotalPointsSpent(nextTotalPointsSpent)
    } catch (caught) {
      if (requestId !== profileEventsRequestId.current) return
      console.error('[AccountPanel] Could not load profile events:', caught)
      setProfileEventsError(
        caught instanceof Error ? caught.message : 'Unable to load your profile events.'
      )
    } finally {
      if (requestId === profileEventsRequestId.current) setProfileEventsLoading(false)
    }
  }, [profile.id])

  const loadBusinessProfileEvents = useCallback(async (citySignature: string) => {
    const requestId = ++profileEventsRequestId.current
    setProfileEventsLoading(true)
    setProfileEventsError(null)
    try {
      if (profile.account_type !== 'business') {
        if (session?.user.user_metadata.account_type !== 'business') {
          throw new Error(
            'Your business account is not activated in your profile. Please sign out and sign in again.'
          )
        }
        await synchronizeBusinessProfile(session.user)
        await refreshProfile()
        return false
      }

      const cities = citySignature ? citySignature.split('|') : []
      let businessEvents: Awaited<ReturnType<typeof fetchBusinessProfileEvents>>
      try {
        businessEvents = await fetchBusinessProfileEvents(cities, businessVoteThreshold)
      } catch (caught) {
        const isBusinessAuthorizationError =
          typeof caught === 'object' &&
          caught !== null &&
          'code' in caught &&
          caught.code === 'P0001' &&
          'message' in caught &&
          typeof caught.message === 'string' &&
          caught.message.includes('Only business accounts can view demand summaries.')

        if (
          !isBusinessAuthorizationError ||
          session?.user.user_metadata.account_type !== 'business'
        ) {
          throw caught
        }

        await synchronizeBusinessProfile(session.user)
        await refreshProfile()
        businessEvents = await fetchBusinessProfileEvents(cities, businessVoteThreshold)
      }

      const { claimedEvents, availableEvents } = businessEvents
      if (requestId !== profileEventsRequestId.current) return false
      setClaimedBusinessEvents(claimedEvents)
      setAvailableBusinessEvents(availableEvents)
      return true
    } catch (caught) {
      if (requestId !== profileEventsRequestId.current) return false
      console.error('[AccountPanel] Could not load business events:', caught)
      setProfileEventsError(
        caught instanceof Error ? caught.message : 'Unable to load your organization events.'
      )
      return false
    } finally {
      if (requestId === profileEventsRequestId.current) setProfileEventsLoading(false)
    }
  }, [businessVoteThreshold, profile.account_type, refreshProfile, session])

  useEffect(() => {
    if (isEditing) return
    if (isBusiness) {
      // Waiting for an admin: no business data to load (the server would refuse it anyway).
      if (isBusinessPending) return
      void loadBusinessProfileEvents(citiesSignature)
    } else {
      void loadProfileEvents()
    }
    return () => {
      profileEventsRequestId.current += 1
    }
  }, [citiesSignature, isBusiness, isBusinessPending, isEditing, loadBusinessProfileEvents, loadProfileEvents])

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    setFeedback(null)
    setIsError(false)
    try {
      await Promise.all([
        refreshProfile(),
        loadFollowStats(),
        isEditing
          ? Promise.resolve()
          : isBusiness
            ? isBusinessPending
              ? Promise.resolve()
              : loadBusinessProfileEvents(citiesSignature)
            : loadProfileEvents(),
      ])
      setAvatarRefreshKey((current) => current + 1)
    } catch (caught) {
      setNotice(
        caught instanceof Error ? `Could not refresh your profile: ${caught.message}` : 'Could not refresh your profile.',
        true
      )
    } finally {
      setRefreshing(false)
    }
  }

  const handleOpenEvent = (eventId: string) => {
    router.push({ pathname: '/event/[id]', params: { id: eventId } })
  }

  const handleClaimBusinessEvent = async (event: EventSummary) => {
    if (!session || !isBusiness || businessClaimLock.current) return
    const { data: demandData, error: demandError } = await supabase.rpc(
      'get_event_demand_summary',
      { p_event_id: event.id }
    )
    if (demandError) {
      setNotice(demandError.message, true)
      return
    }
    const participantCount =
      demandData && typeof demandData === 'object' && !Array.isArray(demandData)
        ? demandData.total_rsvps
        : 0
    if (typeof participantCount !== 'number' || participantCount < businessVoteThreshold) {
      setNotice(
        `This event needs at least ${businessVoteThreshold} participants before your organization can claim it.`,
        true
      )
      return
    }

    // Ask for confirmation + date / ticket link before claiming.
    setClaimTarget(event)
  }

  const submitBusinessClaim = async (hostedAt: Date | null, ticketUrl: string | null) => {
    const event = claimTarget
    if (!event || businessClaimLock.current) return
    businessClaimLock.current = true
    setClaimingBusinessEventId(event.id)
    setNotice('')
    try {
      await claimEventWithDetails(event.id, hostedAt, ticketUrl)
      const refreshed = await loadBusinessProfileEvents(citiesSignature)
      setNotice(
        refreshed
          ? 'Your organization has claimed this event.'
          : 'Your organization claimed this event, but the list could not refresh. Pull to refresh.',
        !refreshed
      )
    } finally {
      businessClaimLock.current = false
      setClaimingBusinessEventId(null)
    }
  }

  const handleSave = async () => {
    setFeedback(null)
    const cleanUsername = username.trim().toLowerCase()
    const cleanEmail = email.trim()
    const currentEmail = session?.user.email ?? profile.email
    const emailChanged = cleanEmail.toLowerCase() !== currentEmail.toLowerCase()
    if (!/^[a-z0-9_.]{3,24}$/i.test(cleanUsername)) {
      setNotice(
        'Username must be 3–24 characters: letters, numbers, underscores, or periods.',
        true
      )
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setNotice('Enter a valid email address.', true)
      return
    }

    let profileSaved = false
    let emailUpdated = false
    if (isBusiness) {
      const cleanOrg = organizationName.trim()
      if (cleanOrg.length < 2 || cleanOrg.length > 80) {
        setNotice('Organization / Venue name must be 2–80 characters.', true)
        return
      }
      const hasIncompleteRow = businessLocations.some((item) => !item.county || !item.city)
      const citiesToSave = extractUniqueCities(businessLocations)
      if (hasIncompleteRow || citiesToSave.length === 0) {
        setNotice('Selectează județul și orașul pentru fiecare locație.', true)
        return
      }

      setSaving(true)
      try {
        if (cleanUsername !== profile.username) {
          const { error: usernameError } = await supabase.rpc('update_my_profile', {
            p_username: cleanUsername,
            p_date_of_birth: profile.date_of_birth,
            p_sex: profile.sex,
            p_avatar_path: profile.avatar_path,
          })
          if (usernameError) {
            setNotice(
              usernameError.message.includes('30 days')
                ? `You can change your username after ${getReadableDate(nextUsernameChange)}.`
                : usernameError.code === '23505'
                  ? 'That username is already in use.'
                  : usernameError.message,
              true
            )
            return
          }
        }

        const { error: rpcError } = await supabase.rpc('update_my_business_profile', {
          p_organization_name: cleanOrg,
          p_activity_cities: citiesToSave,
        })

        // Always keep user_metadata synced as well so UI works even before SQL migration is applied.
        const { error: authMetaError } = await supabase.auth.updateUser({
          data: {
            account_type: 'business',
            organization_name: cleanOrg,
            county: businessLocations[0]?.county ?? null,
            activity_cities: citiesToSave,
          },
        })
        if (rpcError && authMetaError) throw authMetaError

        profileSaved = true
        if (emailChanged) {
          const { error: emailError } = await supabase.auth.updateUser({ email: cleanEmail })
          if (emailError) throw emailError
          emailUpdated = true
        }

        await refreshProfile()
        setNotice(
          emailUpdated
            ? 'Business settings updated. Confirm your new email using the link we sent you.'
            : 'Business settings updated.'
        )
      } catch (caught) {
        const message =
          caught instanceof Error ? caught.message : 'Could not save business changes.'
        setNotice(
          profileSaved
            ? emailChanged && !emailUpdated
              ? `Business settings saved, but the email could not be updated: ${message}`
              : emailUpdated
                ? `Business settings saved and the email confirmation was sent, but the profile could not refresh: ${message}`
                : `Business settings saved, but the profile could not refresh: ${message}`
            : message,
          true
        )
      } finally {
        setSaving(false)
      }
      return
    }

    if (!isValidBirthDate(dateOfBirth)) {
      setNotice('Enter a valid date of birth in YYYY-MM-DD format.', true)
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.rpc('update_my_profile', {
        p_username: cleanUsername,
        p_date_of_birth: dateOfBirth,
        p_sex: sex,
        p_avatar_path: profile.avatar_path,
      })
      if (error) {
        setNotice(
          error.message.includes('30 days')
            ? `You can change your username after ${getReadableDate(nextUsernameChange)}.`
            : error.code === '23505'
              ? 'That username is already in use.'
              : error.message,
          true
        )
        return
      }

      profileSaved = true
      if (emailChanged) {
        const { error: emailError } = await supabase.auth.updateUser({ email: cleanEmail })
        if (emailError) throw emailError
        emailUpdated = true
      }

      await refreshProfile()
      setNotice(
        emailUpdated
          ? 'Profile updated. Confirm your new email using the link we sent you.'
          : 'Profile updated.'
      )
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Could not save your profile changes.'
      setNotice(
        profileSaved
          ? emailChanged && !emailUpdated
            ? `Profile saved, but the email could not be updated: ${message}`
            : emailUpdated
              ? `Profile saved and the email confirmation was sent, but it could not be refreshed: ${message}`
              : `Profile saved, but it could not be refreshed: ${message}`
          : message,
        true
      )
    } finally {
      setSaving(false)
    }
  }

  const handleClaimBonus = async () => {
    setFeedback(null)
    setClaiming(true)
    let bonusClaimed = false
    try {
      const { data, error } = await supabase.rpc('claim_daily_bonus')
      if (error) {
        setNotice(
          error.message.toLowerCase().includes('already claimed')
            ? 'You have already claimed today’s bonus. Come back after midnight in Romania.'
            : error.message,
          true
        )
        return
      }

      bonusClaimed = true
      const claimResult = parseDailyBonusResult(data)
      await refreshProfile()
      if (!claimResult) {
        setNotice('The bonus was claimed, but the server returned invalid streak details.', true)
        return
      }
      const awardedPointsLabel = `${claimResult.pointsAwarded} point${
        claimResult.pointsAwarded === 1 ? '' : 's'
      }`
      setNotice(`Day ${claimResult.streak} streak: +${awardedPointsLabel}.`)
    } catch (caught) {
      setNotice(
        bonusClaimed
          ? `Bonus claimed, but the profile could not refresh: ${
              caught instanceof Error ? caught.message : 'unknown error'
            }`
          : caught instanceof Error
            ? caught.message
            : 'Could not claim the daily bonus.',
        true
      )
    } finally {
      setClaiming(false)
    }
  }

  const handlePickAvatar = async () => {
    setFeedback(null)
    let result: ImagePicker.ImagePickerResult
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        setNotice('Allow photo library access in your device settings to choose a profile photo.', true)
        return
      }

      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        base64: true,
        quality: 0.8,
      })
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not open the photo library.', true)
      return
    }
    if (result.canceled) return

    const asset = result.assets[0]
    if (!asset) {
      setNotice('No image was selected.', true)
      return
    }
    if (!asset.base64) {
      setNotice('Could not read the cropped image. Please try again.', true)
      return
    }
    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
      setNotice('Choose an image smaller than 5 MB.', true)
      return
    }

    const contentType = asset.mimeType ?? 'image/jpeg'
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
      setNotice('Choose a JPEG, PNG, or WebP image.', true)
      return
    }
    const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice('image/'.length)
    const newPath = `${profile.id}/${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}.${extension}`

    setAvatarBusy(true)
    let uploadedPath: string | null = null
    let profileUpdated = false
    try {
      const imageData = decode(asset.base64)
      if (imageData.byteLength > 5 * 1024 * 1024) {
        throw new Error('Choose an image smaller than 5 MB.')
      }

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(newPath, imageData, {
          contentType,
          upsert: false,
        })
      if (uploadError) throw uploadError
      uploadedPath = newPath

      const { error: profileError } = await supabase.rpc('update_my_profile', {
        p_username: profile.username,
        p_date_of_birth: profile.date_of_birth,
        p_sex: profile.sex,
        p_avatar_path: newPath,
      })
      if (profileError) throw profileError

      profileUpdated = true
      await refreshProfile()
      setNotice('Profile photo updated.')
      if (profile.avatar_path) {
        try {
          const { error: removeError } = await supabase.storage
            .from('avatars')
            .remove([profile.avatar_path])
          if (removeError) {
            setNotice(
              `Photo updated, but the previous photo could not be removed: ${removeError.message}`,
              true
            )
          }
        } catch (caught) {
          setNotice(
            `Photo updated, but the previous photo could not be removed: ${
              caught instanceof Error ? caught.message : 'unknown error'
            }`,
            true
          )
        }
      }
    } catch (caught) {
      if (uploadedPath && !profileUpdated) {
        let cleanupFailed = false
        try {
          const { error: cleanupError } = await supabase.storage
            .from('avatars')
            .remove([uploadedPath])
          cleanupFailed = Boolean(cleanupError)
        } catch {
          cleanupFailed = true
        }
        if (cleanupFailed) {
          setNotice(
            `${caught instanceof Error ? caught.message : 'Could not update your photo.'} The uploaded file also could not be removed.`,
            true
          )
          return
        }
      }
      setNotice(
        profileUpdated
          ? 'Photo was saved, but the profile could not refresh. Reopen Profile to reload it.'
          : caught instanceof Error
            ? caught.message
            : 'Could not update your photo.',
        true
      )
    } finally {
      setAvatarBusy(false)
    }
  }

  const handleSignOut = async () => {
    haptics.medium()
    setFeedback(null)
    try {
      const { error } = await supabase.auth.signOut()
      if (error) setNotice(error.message, true)
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : 'Could not sign out.', true)
    }
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }>
        <View style={styles.content}>
          {isEditing ? (
            <View style={styles.editPageHeader}>
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Back to profile"
                style={styles.backButton}>
                <Feather name="arrow-left" size={18} color={AfterhoursTheme.lime} />
                <Text style={styles.backButtonText}>PROFILE</Text>
              </Pressable>
              <Text style={styles.title}>EDIT PROFILE</Text>
            </View>
          ) : (
            <Text style={styles.title}>PROFILE</Text>
          )}

          <View style={styles.identityCard}>
          <View style={styles.identityRow}>
            {isEditing ? (
              <Pressable
                onPress={handlePickAvatar}
                disabled={avatarBusy}
                accessibilityRole="button"
                accessibilityLabel="Change profile photo"
                style={styles.avatarButton}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Feather name="user" size={29} color={AfterhoursTheme.lime} />
                  </View>
                )}
                <View style={styles.cameraBadge}>
                  {avatarBusy ? (
                    <ActivityIndicator size="small" color={AfterhoursTheme.textDark} />
                  ) : (
                    <Feather name="camera" size={13} color={AfterhoursTheme.textDark} />
                  )}
                </View>
              </Pressable>
            ) : avatarUrl ? (
              <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel="View your profile photo"
                onPress={() => openImage({ uri: avatarUrl, title: `@${profile.username}` })}>
                <Image source={{ uri: avatarUrl }} style={styles.avatar} />
              </Pressable>
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Feather name="user" size={29} color={AfterhoursTheme.lime} />
              </View>
            )}
            <View style={styles.identityText}>
              {isBusiness ? 
                <View style={styles.roleBadgeRow}>
                  <View style={[styles.roleBadge, isBusiness && styles.roleBadgeBusiness]}>
                    <Feather
                      name="briefcase"
                      size={11}
                      color={AfterhoursTheme.textDark}
                    />
                    <Text style={[styles.roleBadgeText, isBusiness && styles.roleBadgeTextBusiness]}>
                      BUSINESS ACCOUNT
                    </Text>
                  </View>
                  {isBusinessPending ? (
                    <View
                      style={[
                        styles.roleBadge,
                        businessApproval === 'rejected' ? styles.statusBadgeRejected : styles.statusBadgePending,
                      ]}>
                      <Feather
                        name={businessApproval === 'rejected' ? 'x-circle' : 'clock'}
                        size={11}
                        color={businessApproval === 'rejected' ? '#FF8888' : '#FFC94D'}
                      />
                      <Text
                        style={[
                          styles.roleBadgeText,
                          { color: businessApproval === 'rejected' ? '#FF8888' : '#FFC94D' },
                        ]}>
                        {businessApproval === 'rejected' ? 'DECLINED' : 'PENDING APPROVAL'}
                      </Text>
                    </View>
                  ) : null}
                </View> : null
              }
              
              <Text style={styles.username}>
                {isBusiness && contextOrgName ? contextOrgName : `@${profile.username}`}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {isBusiness && contextOrgName
                  ? `@${profile.username} • ${session?.user.email ?? profile.email}`
                  : session?.user.email ?? profile.email}
              </Text>
              {isEditing ? (
                <Pressable onPress={handlePickAvatar} disabled={avatarBusy}>
                  <Text style={styles.photoLink}>CHANGE PROFILE PHOTO</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          {!isEditing ? (
            <View style={styles.followStatsWrap}>
              <FollowStats
                bare
                profileId={profile.id}
                followers={followStats?.followers ?? null}
                following={followStats?.following ?? null}
                showFollowing={!isBusiness}
                pointsSpent={totalPointsSpent}
              />
            </View>
          ) : null}
          </View>

          {feedback && (
            <Text style={[styles.feedback, isError ? styles.errorFeedback : styles.successFeedback]}>
              {feedback}
            </Text>
          )}

          {!isEditing && isBusinessPending ? (
            <View style={styles.pendingCard}>
              <View style={styles.pendingIcon}>
                <Feather
                  name={businessApproval === 'rejected' ? 'x' : 'clock'}
                  size={20}
                  color={businessApproval === 'rejected' ? '#FF8888' : '#FFC94D'}
                />
              </View>
              <Text style={styles.pendingTitle}>
                {businessApproval === 'rejected' ? 'REQUEST DECLINED' : 'WAITING FOR APPROVAL'}
              </Text>
              <Text style={styles.pendingText}>
                {businessApproval === 'rejected'
                  ? 'An admin declined this business account. Contact us if you think this is a mistake.'
                  : 'An Afterhours admin reviews every new business account. Your business tools unlock as soon as it is approved — pull down to check again.'}
              </Text>
            </View>
          ) : !isEditing && isBusiness ? (
            <View style={styles.pointsCard}>
              <View style={styles.pointsTopRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.businessCardEyebrow}>BUSINESS ORGANIZER</Text>
                  <Text style={styles.businessCardTitle}>
                    {contextCities.length}{' '}
                    {contextCities.length === 1 ? 'ACTIVE CITY' : 'ACTIVE CITIES'}
                  </Text>
                </View>
                <View style={styles.pointsIcon}>
                  <Feather name="bar-chart-2" size={21} color={AfterhoursTheme.textDark} />
                </View>
              </View>
              <Text style={styles.pointsHint}>
                Participant threshold: {businessVoteThreshold}+ people. View the top
                events in your selected cities.
              </Text>
              <Pressable
                onPress={() => router.push('/(tabs)/business' as never)}
                style={styles.businessDashButton}>
                <Text style={styles.outlineButtonText}>OPEN BUSINESS DASHBOARD</Text>
                <Feather name="arrow-up-right" size={15} color={AfterhoursTheme.lime} />
              </Pressable>
            </View>
          ) : !isEditing ? (
            <View style={styles.pointsCard}>
              <View style={styles.pointsTopRow}>
                <View>
                  <Text style={styles.businessCardEyebrow}>YOUR POINTS</Text>
                  <Text style={styles.points}>{profile.points}</Text>
                </View>
              </View>
              <View style={styles.pointsActions}>
                <Pressable
                  onPress={() => {
                    setMockPurchaseComplete(false)
                    setShowPointsModal(true)
                  }}
                  style={[styles.smallButton, styles.outlineButton]}>
                  <Feather name="plus" size={15} color={AfterhoursTheme.lime} />
                  <Text style={styles.outlineButtonText}>BUY POINTS</Text>
                </Pressable>
                <Pressable
                  disabled={!canClaimBonus || claiming}
                  onPress={handleClaimBonus}
                  style={[
                    styles.smallButton,
                    styles.bonusButton,
                    (!canClaimBonus || claiming) && styles.buttonDisabled,
                  ]}>
                  {claiming ? (
                    <ActivityIndicator size="small" color={AfterhoursTheme.textDark} />
                  ) : (
                    <>
                      <Feather name={canClaimBonus ? 'gift' : 'check'} size={15} color={AfterhoursTheme.textDark} />
                      <Text style={styles.bonusButtonText}>
                        {canClaimBonus ? `DAILY +${dailyRewardPoints}` : 'CLAIMED TODAY'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
              {/* <View style={styles.dailyStreakCard}>
                <View style={styles.dailyStreakHeader}>
                  <View style={styles.dailyStreakHeading}>
                    <Feather name="zap" size={14} color={AfterhoursTheme.textDark} />
                    <Text style={styles.dailyStreakLabel}>LOGIN STREAK</Text>
                  </View>
                  <Text style={styles.dailyStreakCount}>
                    {visibleStreak} {visibleStreak === 1 ? 'DAY' : 'DAYS'}
                  </Text>
                </View>
                <Text style={styles.dailyStreakReward}>
                  Next daily claim: +{dailyRewardPoints} points
                </Text>
                <Text style={styles.dailyStreakTiers}>
                  1–7 days: +1/day · 8–14: +3/day · 15–21: +6/day · 22+: +10/day
                </Text>
                <Text style={styles.dailyStreakFootnote}>
                  Claim every day to keep your streak. It resets at midnight Romania time.
                </Text>
              </View> */}
            </View>
          ) : null}

          {isEditing ? (
            <View style={styles.editCard}>
              <View style={styles.sectionHeading}>
                <Text style={styles.cardEyebrow}>
                  {isBusiness ? 'ORGANIZATION & CITIES' : 'ACCOUNT DETAILS'}
                </Text>
                <Feather name="edit-3" size={15} color={AfterhoursTheme.lime} />
              </View>

              <Text style={styles.fieldLabel}>EMAIL</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                style={styles.input}
              />
              <Text style={styles.helperText}>
                Changing your email requires confirmation using the link sent to your inbox.
              </Text>

              <Text style={[styles.fieldLabel, styles.spacedLabel]}>USERNAME</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={24}
                editable={canChangeUsername}
                style={[styles.input, !canChangeUsername && styles.inputDisabled]}
              />
              {!canChangeUsername && (
                <Text style={styles.helperText}>
                  Username changes are limited to once every 30 days. Available{' '}
                  {getReadableDate(nextUsernameChange)}.
                </Text>
              )}

              {isBusiness ? (
                <>
                  <Text style={[styles.fieldLabel, styles.spacedLabel]}>
                    ORGANIZATION / VENUE NAME
                  </Text>
                  <TextInput
                    value={organizationName}
                    onChangeText={setOrganizationName}
                    placeholder="Ex: Control Club, Expirat"
                    placeholderTextColor={AfterhoursTheme.textMuted}
                    maxLength={80}
                    style={styles.input}
                  />

                  <View style={styles.spacedDateField}>
                    <BusinessLocationsPicker
                      locations={businessLocations}
                      onChange={setBusinessLocations}
                      title="ORAȘE DE ACTIVITATE"
                      subtitle="Modifică județul/orașul sau apasă + pentru a adăuga orașe noi."
                    />
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.spacedDateField}>
                    <DateOfBirthField
                      label="DATE OF BIRTH"
                      value={dateOfBirth}
                      onChangeText={setDateOfBirth}
                    />
                  </View>

                  <Text style={[styles.fieldLabel, styles.spacedLabel]}>SEX</Text>
                  <View style={styles.sexOptions}>
                    {sexOptions.map((option) => (
                      <Pressable
                        key={option}
                        onPress={() => {
                          haptics.selection()
                          setSex(option)
                        }}
                        style={[styles.sexOption, sex === option && styles.sexOptionActive]}>
                        <Text style={[styles.sexText, sex === option && styles.sexTextActive]}>
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}

              <Pressable
                onPress={handleSave}
                disabled={saving}
                style={[styles.saveButton, saving && styles.buttonDisabled]}>
                {saving ? (
                  <ActivityIndicator color={AfterhoursTheme.textDark} />
                ) : (
                  <Text style={styles.saveButtonText}>SAVE CHANGES</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => router.push('/profile/edit' as never)}
              accessibilityRole="button"
              style={styles.editProfileButton}>
              <Feather name="edit-3" size={16} color="white" />
              <Text style={styles.editProfileButtonText}>EDIT PROFILE</Text>
            </Pressable>
          )}

          {!isEditing && !isBusiness ? (
            <View style={styles.profileEvents}>
              {profileEventsError ? (
                <View style={styles.profileEventsError}>
                  <Text style={styles.profileEventsErrorText}>{profileEventsError}</Text>
                  <Pressable
                    onPress={() => void loadProfileEvents()}
                    accessibilityRole="button"
                    style={styles.profileEventsRetry}>
                    <Text style={styles.profileEventsRetryText}>TRY AGAIN</Text>
                  </Pressable>
                </View>
              ) : profileEventsLoading && organizedEvents.length === 0 && votedEvents.length === 0 ? (
                <View style={styles.profileEventsLoading}>
                  <ActivityIndicator size="small" color={AfterhoursTheme.lime} />
                </View>
              ) : (
                <>
                  <View style={styles.profileEventSectionHeading}>
                    <Text style={styles.profileEventSectionTitle}>NIGHTS PLANNED</Text>
                  </View>
                  {organizedEvents.length > 0 ? (
                    organizedEvents.map((event) => (
                      <View key={`organized-${event.id}`} style={styles.profileEventRow}>
                        <EventListCard event={event} onPress={handleOpenEvent} />
                      </View>
                    ))
                  ) : (
                    <View style={styles.profileEventEmpty}>
                      <Text style={styles.profileEventEmptyText}>No events organized yet.</Text>
                    </View>
                  )}

                  <View style={styles.profileEventSectionHeading}>
                    <Text style={styles.profileEventSectionTitle}>IN THE ROTATION</Text>
                    <Text style={styles.profileEventSubtitle}>
                      @{profile.username} is down for these parties
                    </Text>
                  </View>
                  {votedEvents.length > 0 ? (
                    votedEvents.map((event) => (
                      <View key={`voted-${event.id}`} style={styles.votedProfileEventRow}>
                        <EventListCard event={event} onPress={handleOpenEvent} />
                        <View style={styles.profileBackingBadge}>
                          <Feather name="zap" size={13} color={AfterhoursTheme.lime} />
                          <Text style={styles.profileBackingText}>
                            @{profile.username} backed this night with{' '}
                            {event.points_spent.toLocaleString('en-US')} pts
                          </Text>
                        </View>
                      </View>
                    ))
                  ) : (
                    <View style={styles.profileEventEmpty}>
                      <Text style={styles.profileEventEmptyText}>No nights backed yet.</Text>
                    </View>
                  )}
                </>
              )}
            </View>
          ) : null}

          {!isEditing && isBusiness && !isBusinessPending ? (
            <View style={styles.profileEvents}>
              {profileEventsError ? (
                <View style={styles.profileEventsError}>
                  <Text style={styles.profileEventsErrorText}>{profileEventsError}</Text>
                  <Pressable
                    onPress={() => void loadBusinessProfileEvents(citiesSignature)}
                    accessibilityRole="button"
                    style={styles.profileEventsRetry}>
                    <Text style={styles.profileEventsRetryText}>TRY AGAIN</Text>
                  </Pressable>
                </View>
              ) : profileEventsLoading &&
                claimedBusinessEvents.length === 0 &&
                availableBusinessEvents.length === 0 ? (
                <View style={styles.profileEventsLoading}>
                  <ActivityIndicator size="small" color={AfterhoursTheme.lime} />
                </View>
              ) : (
                <>
                  <View style={styles.profileEventSectionHeading}>
                    <Text style={styles.profileEventSectionTitle}>
                      YOUR ORGANIZATION&apos;S EVENTS
                    </Text>
                  </View>
                  {claimedBusinessEvents.length > 0 ? (
                    claimedBusinessEvents.map((event) => (
                      <View key={`claimed-${event.id}`} style={styles.votedProfileEventRow}>
                        <EventListCard event={event} onPress={handleOpenEvent} />
                        <View style={styles.claimedEventBadge}>
                          <Feather
                            name="check-circle"
                            size={13}
                            color={AfterhoursTheme.lime}
                          />
                          <Text style={styles.profileBackingText}>
                            CLAIMED BY YOUR ORGANIZATION
                          </Text>
                        </View>
                      </View>
                    ))
                  ) : (
                    <View style={styles.profileEventEmpty}>
                      <Text style={styles.profileEventEmptyText}>
                        Your organization has not claimed an event yet.
                      </Text>
                    </View>
                  )}

                  <View style={styles.profileEventSectionHeading}>
                    <Text style={styles.profileEventSectionTitle}>
                      CHOOSE AN EVENT TO ORGANIZE
                    </Text>
                    <Text style={styles.profileEventSubtitle}>
                      Eligible events need at least {businessVoteThreshold} participants.
                    </Text>
                  </View>
                  {contextCities.length === 0 ? (
                    <View style={styles.profileEventEmpty}>
                      <Text style={styles.profileEventEmptyText}>
                        Add activity cities in Edit Profile to find events to organize.
                      </Text>
                    </View>
                  ) : availableBusinessEvents.length > 0 ? (
                    availableBusinessEvents.map((event) => (
                      <View
                        key={`available-${event.id}`}
                        style={styles.availableBusinessEventRow}>
                        <EventListCard event={event} onPress={handleOpenEvent} />
                        <Pressable
                          onPress={() => void handleClaimBusinessEvent(event)}
                          disabled={claimingBusinessEventId !== null}
                          accessibilityRole="button"
                          accessibilityLabel={`Claim organizing rights for ${event.artist_name}`}
                          style={[
                            styles.claimEventButton,
                            claimingBusinessEventId !== null && styles.buttonDisabled,
                          ]}>
                          {claimingBusinessEventId === event.id ? (
                            <ActivityIndicator color={AfterhoursTheme.textDark} />
                          ) : (
                            <Text style={styles.claimEventButtonText}>
                              CLAIM ORGANIZING RIGHTS
                            </Text>
                          )}
                        </Pressable>
                      </View>
                    ))
                  ) : (
                    <View style={styles.profileEventEmpty}>
                      <Text style={styles.profileEventEmptyText}>
                        No eligible unclaimed events are available in your activity cities.
                      </Text>
                    </View>
                  )}
                </>
              )}
            </View>
          ) : null}

          {!isEditing ? (
            <Pressable onPress={handleSignOut} style={styles.signOutButton}>
              <Feather name="log-out" size={16} color="#FF8888" />
              <Text style={styles.signOutText}>LOG OUT</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <Modal
        visible={showPointsModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPointsModal(false)}>
        <View style={styles.modalBackdrop}>
          {/* Tap outside to dismiss */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setShowPointsModal(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />

          <Animated.View
            style={[
              styles.modalCard,
              {
                opacity: modalAnim,
                transform: [
                  { scale: modalAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
                  { translateY: modalAnim.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
                ],
              },
            ]}>
            <Pressable
              onPress={() => setShowPointsModal(false)}
              hitSlop={12}
              style={styles.modalClose}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Feather name="x" size={16} color={AfterhoursTheme.textSecondary} />
            </Pressable>

            {mockPurchaseComplete ? (
              <>
                <View style={styles.modalSuccessIcon}>
                  <Feather name="check" size={25} color={AfterhoursTheme.textDark} />
                </View>
                <Text style={styles.modalTitle}>ORDER CONFIRMED</Text>
                <Text style={styles.modalText}>
                  Your order for {selectedPackage.points} points is complete. No payment was
                  processed and your balance was not changed.
                </Text>
                <View style={styles.modalReceipt}>
                  <View style={styles.modalReceiptRow}>
                    <Text style={styles.modalReceiptLabel}>ORDER</Text>
                    <Text style={styles.modalReceiptValue}>AH-MOCK-042</Text>
                  </View>
                  <View style={styles.modalReceiptDivider} />
                  <View style={styles.modalReceiptRow}>
                    <Text style={styles.modalReceiptLabel}>TOTAL</Text>
                    <Text style={styles.modalReceiptValue}>{selectedPackage.price}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => setShowPointsModal(false)}
                  style={styles.modalPrimary}
                  accessibilityRole="button">
                  <Text style={styles.modalPrimaryText}>DONE</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>GET MORE POINTS</Text>
                <Text style={styles.modalText}>
                  Choose a pack and preview the checkout experience. This demo never charges you.
                </Text>

                <View style={styles.modalShopList}>
                  {mockPointPackages.map((pack) => {
                    const selected = selectedPackageId === pack.id
                    return (
                      <Pressable
                        key={pack.id}
                        onPress={() => {
                          haptics.selection()
                          setSelectedPackageId(pack.id)
                        }}
                        style={[styles.modalPackage, selected && styles.modalPackageSelected]}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}>
                        <View style={styles.modalPackageInfo}>
                          <View style={styles.modalPackageLabelRow}>
                            <Text style={styles.modalPackageLabel}>{pack.label}</Text>
                            {pack.id === 'popular' && (
                              <View style={styles.modalPackageBadge}>
                                <Text style={styles.modalPackageBadgeText}>POPULAR</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.modalPackagePoints}>{pack.points} POINTS</Text>
                        </View>
                        <View style={styles.modalPackagePriceWrap}>
                          <Text style={styles.modalPackagePrice}>{pack.price}</Text>
                          {selected && (
                            <Feather name="check-circle" size={18} color={AfterhoursTheme.lime} />
                          )}
                        </View>
                      </Pressable>
                    )
                  })}
                </View>

                <View style={styles.modalCheckoutCard}>
                  <View style={styles.modalCheckoutHeader}>
                    <Text style={styles.modalCheckoutTitle}>ORDER SUMMARY</Text>
                    <View style={styles.modalSecureBadge}>
                      <Feather name="lock" size={10} color={AfterhoursTheme.lime} />
                      <Text style={styles.modalSecureText}>SECURE</Text>
                    </View>
                  </View>
                  <View style={styles.modalCheckoutRow}>
                    <Text style={styles.modalCheckoutLabel}>
                      {selectedPackage.points} points pack
                    </Text>
                    <Text style={styles.modalCheckoutValue}>{selectedPackage.price}</Text>
                  </View>
                  <View style={styles.modalCheckoutDivider} />
                  <View style={styles.modalCheckoutRow}>
                    <Text style={styles.modalCheckoutTotalLabel}>TOTAL</Text>
                    <Text style={styles.modalCheckoutTotal}>{selectedPackage.price}</Text>
                  </View>
                  <View style={styles.modalPaymentMethod}>
                    <View style={styles.modalCardIcon}>
                      <Feather name="credit-card" size={15} color={AfterhoursTheme.textDark} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.modalPaymentLabel}>PAYMENT METHOD</Text>
                      <Text style={styles.modalPaymentValue}>VISA •••• 4242</Text>
                    </View>
                    <Feather name="check-circle" size={17} color={AfterhoursTheme.lime} />
                  </View>
                </View>

                <Text style={styles.modalShopNote}>
                  DEMO CHECKOUT · NO PAYMENT WILL BE TAKEN
                </Text>
                <Pressable
                  onPress={() => {
                    haptics.success()
                    setMockPurchaseComplete(true)
                  }}
                  style={styles.modalPrimary}
                  accessibilityRole="button">
                  <Feather name="shopping-bag" size={16} color={AfterhoursTheme.textDark} />
                  <Text style={styles.modalPrimaryText}>
                    COMPLETE CHECKOUT
                  </Text>
                </Pressable>
              </>
            )}
          </Animated.View>
        </View>
      </Modal>

      <ClaimEventSheet
        visible={claimTarget !== null}
        mode="claim"
        eventName={claimTarget?.artist_name ?? ''}
        suggestedDate={claimTarget?.event_at ?? null}
        onSubmit={submitBusinessClaim}
        onClose={() => setClaimTarget(null)}
      />
    </>
  )
}

const styles = StyleSheet.create({
  followStatsWrap: {
    borderTopWidth: 1,
    borderTopColor: AfterhoursTheme.border,
    marginTop: 14,
    // No extra top padding: the stats row pads itself evenly above and below.
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  scrollContent: { flexGrow: 1, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 20 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginTop: 16 },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 30, fontWeight: '900', letterSpacing: -0.5, marginTop: 5, marginBottom: 17 },
  editPageHeader: { marginTop: 12 },
  backButton: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 34 },
  backButtonText: { color: AfterhoursTheme.lime, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  identityCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 17,
    padding: 16,
    marginBottom: 13,
  },
  avatarButton: { width: 68, height: 68 },
  notificationEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  notificationEntryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  notificationEntryTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
  },
  notificationEntryDetail: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  pressed: { opacity: 0.75 },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: AfterhoursTheme.surfaceElevated },
  avatarPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -1,
    width: 25,
    height: 25,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
    borderWidth: 2,
    borderColor: AfterhoursTheme.surface,
    backgroundColor: AfterhoursTheme.lime,
  },
  identityText: { flex: 1, minWidth: 0 },
  roleBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 5 },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  roleBadgeBusiness: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  roleBadgeText: {
    color: AfterhoursTheme.lime,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  roleBadgeTextBusiness: {
    color: AfterhoursTheme.textDark,
  },
  statusBadgePending: {
    borderColor: 'rgba(255, 201, 77, 0.5)',
    backgroundColor: 'rgba(255, 201, 77, 0.1)',
  },
  statusBadgeRejected: {
    borderColor: 'rgba(255, 136, 136, 0.5)',
    backgroundColor: 'rgba(255, 136, 136, 0.1)',
  },
  pendingCard: {
    alignItems: 'center',
    padding: 20,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
    marginBottom: 13,
    gap: 8,
  },
  pendingIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  pendingTitle: { color: AfterhoursTheme.textPrimary, fontSize: 15, fontWeight: '900', letterSpacing: 0.6 },
  pendingText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  username: { color: AfterhoursTheme.textPrimary, fontSize: 18, fontWeight: '900' },
  email: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 3 },
  photoLink: { color: AfterhoursTheme.lime, fontSize: 9, fontWeight: '800', letterSpacing: 0.7, marginTop: 9 },
  pointsCard: {
    padding: 17,
    borderRadius: 17,
    backgroundColor: AfterhoursTheme.lime,
    marginBottom: 13,
  },
  pointsTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  businessCardEyebrow: {
    color: 'rgba(10, 10, 10, 0.72)',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  businessCardTitle: {
    color: AfterhoursTheme.textDark,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 32,
    marginTop: 2,
  },
  businessDashButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.textDark,
    marginTop: 12,
  },
  cardEyebrow: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 1.1 },
  points: { color: AfterhoursTheme.textDark, fontSize: 35, fontWeight: '900', lineHeight: 42, marginTop: 2 },
  pointsIcon: {
    width: 43,
    height: 43,
    borderRadius: 15,
    backgroundColor: 'rgba(10, 10, 10, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsActions: { flexDirection: 'row', gap: 9, marginTop: 11 },
  profileRankCardWrap: { marginBottom: 13 },
  dailyStreakCard: {
    gap: 6,
    marginTop: 12,
    padding: 11,
    borderRadius: 11,
    backgroundColor: 'rgba(10, 10, 10, 0.12)',
  },
  dailyStreakHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dailyStreakHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dailyStreakLabel: {
    color: 'rgba(10, 10, 10, 0.68)',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.75,
  },
  dailyStreakCount: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900' },
  dailyStreakReward: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '800' },
  dailyStreakTiers: {
    color: 'rgba(10, 10, 10, 0.78)',
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 15,
  },
  dailyStreakFootnote: {
    color: 'rgba(10, 10, 10, 0.62)',
    fontSize: 9,
    fontWeight: '600',
    lineHeight: 13,
  },
  smallButton: {
    minHeight: 39,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
  },
  outlineButton: { backgroundColor: AfterhoursTheme.textDark },
  outlineButtonText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  bonusButton: { backgroundColor: 'rgba(10, 10, 10, 0.13)' },
  bonusButtonText: { color: AfterhoursTheme.textDark, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  buttonDisabled: { opacity: 0.6 },
  pointsHint: { color: 'rgba(10, 10, 10, 0.65)', fontSize: 10, marginTop: 9, fontWeight: '600' },
  editProfileButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 11,
    backgroundColor: "black",
    borderColor: AfterhoursTheme.lime,
    borderWidth: 0.5,
    marginTop: 2,
  },
  editProfileButtonText: {
    color: "white",
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  profileEvents: { marginTop: 6 },
  profileEventsLoading: {
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileEventsError: {
    alignItems: 'center',
    gap: 10,
    padding: 18,
    marginTop: 20,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  profileEventsErrorText: {
    color: '#FF8888',
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
  },
  profileEventsRetry: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.lime,
  },
  profileEventsRetryText: {
    color: AfterhoursTheme.textDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  profileEventSectionHeading: { marginTop: 22, marginBottom: 12 },
  profileEventSectionTitle: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  profileEventSubtitle: { color: AfterhoursTheme.textSecondary, fontSize: 12, marginTop: 4 },
  profileEventRow: { marginBottom: 14 },
  votedProfileEventRow: { gap: 8, marginBottom: 15 },
  availableBusinessEventRow: { gap: 8, marginBottom: 15 },
  claimedEventBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.25)',
    backgroundColor: 'rgba(212, 255, 0, 0.07)',
  },
  claimEventButton: {
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.lime,
  },
  claimEventButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  profileBackingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-start',
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.25)',
    backgroundColor: 'rgba(212, 255, 0, 0.07)',
  },
  profileBackingText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '700' },
  profileEventEmpty: {
    minHeight: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    marginBottom: 10,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  profileEventEmptyText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  editCard: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 17,
    padding: 17,
  },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  fieldLabel: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 7 },
  input: {
    height: 45,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(10, 10, 10, 0.5)',
    color: AfterhoursTheme.textPrimary,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  inputDisabled: { color: AfterhoursTheme.textMuted, opacity: 0.8 },
  helperText: { color: AfterhoursTheme.textMuted, fontSize: 10, lineHeight: 15, marginTop: 6 },
  spacedLabel: { marginTop: 17 },
  spacedDateField: { marginTop: 17 },
  sexOptions: { gap: 7 },
  sexOption: {
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    paddingHorizontal: 11,
  },
  sexOptionActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.07)' },
  sexText: { color: AfterhoursTheme.textSecondary, fontSize: 12, fontWeight: '600' },
  sexTextActive: { color: AfterhoursTheme.lime },
  feedback: { fontSize: 12, lineHeight: 18, marginTop: 14, marginBottom: 14, padding: 10, borderRadius: 9 },
  errorFeedback: { color: '#FF8787', backgroundColor: 'rgba(255, 80, 80, 0.1)' },
  successFeedback: { color: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.08)' },
  saveButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: AfterhoursTheme.lime,
    marginTop: 17,
  },
  saveButtonText: { color: AfterhoursTheme.textDark, fontSize: 11, fontWeight: '900', letterSpacing: 0.9 },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 136, 136, 0.27)',
    marginTop: 13,
  },
  signOutText: { color: '#FF8888', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },

  // Points modal
  modalBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: 'rgba(0, 0, 0, 0.78)' },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 30,
    paddingBottom: 20,
    borderRadius: 24,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.22)',
  },
  modalClose: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  modalIconStage: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center' },
  modalHaloOuter: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(212, 255, 0, 0.06)' },
  modalHaloInner: { position: 'absolute', width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(212, 255, 0, 0.12)' },
  modalIcon: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', backgroundColor: AfterhoursTheme.lime },
  modalSoonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: 'rgba(10, 10, 10, 0.6)',
  },
  modalSoonDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: AfterhoursTheme.lime },
  modalSoonText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  modalTitle: { color: AfterhoursTheme.textPrimary, fontSize: 26, fontWeight: '900', letterSpacing: -0.4, marginTop: 14 },
  modalText: { color: AfterhoursTheme.textSecondary, fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8, marginBottom: 20 },
  modalShopList: { alignSelf: 'stretch', gap: 9, marginBottom: 14 },
  modalPackage: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
  },
  modalPackageSelected: {
    borderColor: AfterhoursTheme.lime,
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
  },
  modalPackageInfo: { gap: 3 },
  modalPackageLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  modalPackageLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  modalPackageBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  modalPackageBadgeText: {
    color: AfterhoursTheme.textDark,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  modalPackagePoints: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 17,
    fontWeight: '900',
  },
  modalPackagePriceWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modalPackagePrice: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '900' },
  modalCheckoutCard: {
    alignSelf: 'stretch',
    padding: 13,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
    marginBottom: 12,
  },
  modalCheckoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  modalCheckoutTitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  modalSecureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  modalSecureText: {
    color: AfterhoursTheme.lime,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  modalCheckoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalCheckoutLabel: { color: AfterhoursTheme.textSecondary, fontSize: 11 },
  modalCheckoutValue: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '800' },
  modalCheckoutDivider: {
    height: 1,
    backgroundColor: AfterhoursTheme.border,
    marginVertical: 9,
  },
  modalCheckoutTotalLabel: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  modalCheckoutTotal: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
  },
  modalPaymentMethod: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(10, 10, 10, 0.45)',
  },
  modalCardIcon: {
    width: 31,
    height: 31,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
  },
  modalPaymentLabel: {
    color: AfterhoursTheme.textMuted,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  modalPaymentValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    marginTop: 2,
  },
  modalShopNote: {
    color: AfterhoursTheme.textMuted,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 12,
  },
  modalPrimary: {
    alignSelf: 'stretch',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
  },
  modalPrimaryText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  modalSuccessIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    marginTop: 10,
  },
  modalReceipt: {
    alignSelf: 'stretch',
    padding: 13,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(255, 255, 255, 0.035)',
    marginBottom: 16,
  },
  modalReceiptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalReceiptLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  modalReceiptValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '900',
  },
  modalReceiptDivider: {
    height: 1,
    backgroundColor: AfterhoursTheme.border,
    marginVertical: 10,
  },
})