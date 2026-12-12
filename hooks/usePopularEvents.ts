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
  const mounted = useRef(true)
  const loadedOnce = useRef(false)

  const load = useCallback(async (showLoading = true) => {
    const currentRequestId = ++requestId.current
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const nextEvents = await fetchUpcomingEvents(limit, location ?? undefined)
      if (mounted.current && currentRequestId === requestId.current) setEvents(nextEvents)
    } catch (caught) {
      if (!mounted.current || currentRequestId !== requestId.current) return
      console.error('[useUpcomingEvents] Could not load events:', caught)
      setError(caught instanceof Error ? caught.message : 'Unable to load events.')
      setEvents([])
    } finally {
      if (mounted.current && currentRequestId === requestId.current) setLoading(false)
    }
  }, [limit, location?.latitude, location?.longitude])

  // (Re)load once enabled and whenever the location changes. A newer request supersedes an
  // older one through requestId, so the latest one always clears the loading state.
  useEffect(() => {
    if (!enabled) return
    // Only the first load shows the spinner; later ones (new location) refresh in place.
    void load(!loadedOnce.current)
    loadedOnce.current = true
  }, [enabled, load])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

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
