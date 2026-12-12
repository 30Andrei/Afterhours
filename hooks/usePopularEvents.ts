import { useCallback, useEffect, useRef, useState } from 'react'

import { fetchUpcomingEvents, type EventSummary, type MapCoordinate } from '@/lib/events'

const MAX_EVENTS = 5

function useUpcomingEvents(
  limit?: number,
  location?: MapCoordinate | null,
  enabled = true
) {
  const [events, setEvents] = useState<EventSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)
  const hasLoaded = useRef(false)

  const load = useCallback(async (showLoading = true) => {
    const currentRequestId = ++requestId.current
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const nextEvents = await fetchUpcomingEvents(limit, location ?? undefined)
      if (currentRequestId === requestId.current) setEvents(nextEvents)
    } catch (caught) {
      if (currentRequestId !== requestId.current) return
      console.error('[useUpcomingEvents] Could not load events:', caught)
      setError(caught instanceof Error ? caught.message : 'Unable to load events.')
      setEvents([])
    } finally {
      if (currentRequestId === requestId.current) setLoading(false)
    }
  }, [limit, location?.latitude, location?.longitude])

  useEffect(() => {
    if (enabled && !hasLoaded.current) {
      hasLoaded.current = true
      void load()
    }
    return () => {
      requestId.current += 1
    }
  }, [enabled, load])

  return { events, loading, error, reload: load }
}

export function usePopularEvents() {
  return useUpcomingEvents(MAX_EVENTS)
}

export function useAllUpcomingEvents(
  location?: MapCoordinate | null,
  enabled = true
) {
  return useUpcomingEvents(undefined, location, enabled)
}
