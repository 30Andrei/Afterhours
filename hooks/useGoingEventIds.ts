import { useFocusEffect } from 'expo-router'
import { useCallback, useRef, useState } from 'react'

import { useAuth } from '@/lib/auth-context'
import { fetchGoingEventIds } from '@/lib/events'

const EMPTY = new Set<string>()

/**
 * Events the signed-in user has marked "I'm going" on. Refetched whenever the screen
 * regains focus, so RSVPs made or withdrawn on the event page show up on return.
 */
export function useGoingEventIds() {
  const { session } = useAuth()
  const userId = session?.user.id ?? null
  const [goingIds, setGoingIds] = useState<Set<string>>(EMPTY)
  const requestId = useRef(0)

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current
    if (!userId) {
      setGoingIds(EMPTY)
      return
    }
    try {
      const ids = await fetchGoingEventIds(userId)
      if (currentRequestId === requestId.current) setGoingIds(ids)
    } catch (caught) {
      // Non-critical: cards simply fall back to "VIEW EVENT"
      console.error('[useGoingEventIds] Could not load RSVPs:', caught)
    }
  }, [userId])

  useFocusEffect(
    useCallback(() => {
      void load()
      return () => {
        requestId.current += 1
      }
    }, [load])
  )

  return { goingIds, reload: load }
}
