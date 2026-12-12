import type { Session } from '@supabase/supabase-js'
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

import {
  DEFAULT_BUSINESS_VOTE_THRESHOLD,
  isValidBusinessVoteThreshold,
} from '@/lib/events'
import { supabase } from '@/lib/supabase'

export type AccountType = 'user' | 'business'

export type Profile = {
  id: string
  username: string
  email: string
  phone_number: string
  date_of_birth: string
  sex: 'Male' | 'Female' | 'Other / Prefer not to say'
  points: number
  avatar_path: string | null
  created_at: string
  username_changed_at: string
  last_daily_bonus_at: string | null
  daily_login_streak: number
  account_type?: AccountType
  organization_name?: string | null
  activity_cities?: string[] | null
  is_admin?: boolean
  business_status?: 'pending' | 'approved' | 'rejected' | null
}

/** null = not a business account. */
export type BusinessApproval = 'pending' | 'approved' | 'rejected' | null

type AuthContextValue = {
  session: Session | null
  profile: Profile | null
  accountType: AccountType
  isBusiness: boolean
  /** Business account an admin has not approved (yet): show the waiting state, no business tools. */
  businessApproval: BusinessApproval
  isBusinessPending: boolean
  isAdmin: boolean
  organizationName: string | null
  activityCities: string[]
  businessVoteThreshold: number
  isLoading: boolean
  error: string | null
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const currentUserId = useRef<string | null>(null)

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single()

    if (profileError) throw profileError
    setProfile(data as Profile)
    setError(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    const { data: sessionData } = await supabase.auth.getSession()
    const activeSession = sessionData.session ?? session
    const userId = activeSession?.user.id
    if (!userId) return

    const [{ data: userData, error: userError }] = await Promise.all([
      supabase.auth.getUser(),
      loadProfile(userId),
    ])
    if (userError) throw userError
    if (userData?.user) {
      setSession((current) =>
        current
          ? { ...current, user: userData.user }
          : activeSession
            ? { ...activeSession, user: userData.user }
            : current
      )
    }
  }, [loadProfile, session])

  useEffect(() => {
    let active = true
    const processSession = async (nextSession: Session | null) => {
      if (!active) return
      setSession(nextSession)

      const nextUserId = nextSession?.user.id ?? null
      if (!nextUserId) {
        currentUserId.current = null
        setProfile(null)
        setError(null)
        setIsLoading(false)
        return
      }

      if (nextUserId === currentUserId.current) return
      currentUserId.current = nextUserId
      setProfile(null)
      setIsLoading(true)

      try {
        await loadProfile(nextUserId)
      } catch (profileError) {
        if (currentUserId.current === nextUserId) currentUserId.current = null
        if (active) {
          setError(
            profileError instanceof Error ? profileError.message : 'Unable to load your profile.'
          )
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setTimeout(() => void processSession(nextSession), 0)
    })

    void supabase.auth
      .getSession()
      .then(({ data: sessionData, error: sessionError }) => {
        if (!active) return
        if (sessionError) {
          setError(sessionError.message)
          setIsLoading(false)
          return
        }
        return processSession(sessionData.session)
      })
      .catch((sessionError: Error) => {
        if (!active) return
        setError(sessionError.message)
        setIsLoading(false)
      })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [loadProfile])

  const metadata = session?.user.user_metadata as
    | {
        account_type?: unknown
        organization_name?: unknown
        activity_cities?: unknown
        business_vote_threshold?: unknown
      }
    | undefined

  const accountType: AccountType =
    profile?.account_type === 'business' || metadata?.account_type === 'business'
      ? 'business'
      : 'user'

  const organizationName =
    (typeof profile?.organization_name === 'string' && profile.organization_name.trim()
      ? profile.organization_name.trim()
      : null) ??
    (typeof metadata?.organization_name === 'string' && metadata.organization_name.trim()
      ? metadata.organization_name.trim()
      : null)

  const profileCities = Array.isArray(profile?.activity_cities)
    ? profile.activity_cities.filter(
        (city): city is string => typeof city === 'string' && city.trim().length > 0
      )
    : []
  const metadataCities = Array.isArray(metadata?.activity_cities)
    ? metadata.activity_cities.filter(
        (city): city is string => typeof city === 'string' && city.trim().length > 0
      )
    : []
  const activityCities = profileCities.length > 0 ? profileCities : metadataCities
  const businessVoteThreshold = isValidBusinessVoteThreshold(metadata?.business_vote_threshold)
    ? metadata.business_vote_threshold
    : DEFAULT_BUSINESS_VOTE_THRESHOLD

  // Existing business accounts were approved by the migration; a business without a status
  // (profile not activated yet) is waiting for review too.
  const businessApproval: BusinessApproval =
    accountType !== 'business'
      ? null
      : profile?.business_status === 'approved' ||
          (profile?.account_type === 'business' && !profile?.business_status)
        ? 'approved'
        : profile?.business_status === 'rejected'
          ? 'rejected'
          : 'pending'

  const value: AuthContextValue = {
    session,
    profile,
    accountType,
    isBusiness: accountType === 'business',
    businessApproval,
    isBusinessPending: accountType === 'business' && businessApproval !== 'approved',
    isAdmin: profile?.is_admin === true,
    organizationName,
    activityCities,
    businessVoteThreshold,
    isLoading,
    error,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
