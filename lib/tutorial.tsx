import AsyncStorage from '@react-native-async-storage/async-storage'
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { TutorialOverlay } from '@/components/tutorial/TutorialOverlay'
import { useAuth } from '@/lib/auth-context'

export { TutorialTarget } from '@/lib/tutorial-targets'

const PENDING_KEY_PREFIX = 'afterhours.tutorial.pending.'
/** Lets the new account's first screen and the launch intro settle before the tour starts. */
const AUTO_START_DELAY_MS = 1200

/**
 * Marks a freshly registered regular account so the tour opens automatically the first time
 * it is signed in (right away, or after email confirmation).
 */
export async function markTutorialPending(userId: string) {
  try {
    await AsyncStorage.setItem(PENDING_KEY_PREFIX + userId, '1')
  } catch (caught) {
    console.warn('[tutorial] Could not schedule the first-run tour:', caught)
  }
}

type TutorialContextValue = {
  active: boolean
  /** Whether this account can see the tour (regular users and guests, never businesses). */
  available: boolean
  start: () => void
  stop: () => void
}

const TutorialContext = createContext<TutorialContextValue>({
  active: false,
  available: false,
  start: () => {},
  stop: () => {},
})

/** Hosts the guided tour. The overlay renders above the whole app while it runs. */
export function TutorialProvider({ children }: { children: ReactNode }) {
  const { session, profile, isBusiness, isLoading } = useAuth()
  const [active, setActive] = useState(false)
  const userId = session?.user.id ?? null
  // The tour explains the regular-user app; business accounts never get it.
  const available = !isBusiness

  const start = useCallback(() => {
    if (available) setActive(true)
  }, [available])
  const stop = useCallback(() => setActive(false), [])

  // A business switch (or sign-out into one) closes a running tour.
  useEffect(() => {
    if (!available) setActive(false)
  }, [available])

  // First sign-in of a newly registered regular account: open the tour once.
  useEffect(() => {
    if (isLoading || !userId || !profile || isBusiness) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const key = PENDING_KEY_PREFIX + userId

    void (async () => {
      try {
        const pending = await AsyncStorage.getItem(key)
        if (cancelled || pending !== '1') return
        await AsyncStorage.removeItem(key)
        timer = setTimeout(() => {
          if (!cancelled) setActive(true)
        }, AUTO_START_DELAY_MS)
      } catch (caught) {
        console.warn('[tutorial] Could not read the first-run tour flag:', caught)
      }
    })()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [isBusiness, isLoading, profile, userId])

  const value = useMemo(() => ({ active, available, start, stop }), [active, available, start, stop])

  return (
    <TutorialContext.Provider value={value}>
      {children}
      {active && available ? <TutorialOverlay onFinish={stop} /> : null}
    </TutorialContext.Provider>
  )
}

export function useTutorial() {
  return useContext(TutorialContext)
}
