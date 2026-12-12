import { supabase } from '@/lib/supabase'

export type EventQuestion = {
  id: string
  prompt: string
  type: 'text' | 'choice'
  options?: string[]
}

export type EventRecord = {
  id: string
  creator_id: string
  artist_name: string
  venue_name: string
  details: string
  event_at: string
  latitude: number
  longitude: number
  artist_image_path: string
  organizer_questions: EventQuestion[]
  total_points: number
  created_at: string
  genre_id: number
  genre: string
  scheduled: boolean
  /** Set by the server when no venue claimed the event in its claim window. */
  expired_at?: string | null
}

export type EventSummary = EventRecord & {
  artist_image_url: string
}

export type MapCoordinate = {
  latitude: number
  longitude: number
}

const eventColumns = "*";

export const EVENT_SEARCH_RADIUS_KM = 100
export const BUSINESS_VOTE_THRESHOLD_MIN = 50
export const BUSINESS_VOTE_THRESHOLD_MAX = 500
export const BUSINESS_VOTE_THRESHOLD_STEP = 10
export const DEFAULT_BUSINESS_VOTE_THRESHOLD = 50
export const HYPED_POINTS_THRESHOLD = 100
/** A proposed event has this many days (or until its date, if sooner) to be claimed by a venue. */
export const CLAIM_WINDOW_DAYS = 30
/** Share of the invested points returned when an event expires unclaimed. */
export const EXPIRED_REFUND_RATE = 0.25
const DAY_MS = 24 * 60 * 60 * 1000

const EVENT_PAGE_SIZE = 500
const EARTH_RADIUS_KM = 6371.0088

export function isValidBusinessVoteThreshold(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= BUSINESS_VOTE_THRESHOLD_MIN &&
    value <= BUSINESS_VOTE_THRESHOLD_MAX &&
    (value - BUSINESS_VOTE_THRESHOLD_MIN) % BUSINESS_VOTE_THRESHOLD_STEP === 0
  )
}

function getBoundingBox(center: MapCoordinate, radiusKm: number) {
  const angularRadius = radiusKm / EARTH_RADIUS_KM
  const latitudeRadians = (center.latitude * Math.PI) / 180
  const latitudeDelta = (angularRadius * 180) / Math.PI
  const longitudeRatio = Math.sin(angularRadius) / Math.cos(latitudeRadians)
  const longitudeDelta =
    longitudeRatio >= 1 ? 180 : (Math.asin(longitudeRatio) * 180) / Math.PI
  const minLatitude = Math.max(-90, center.latitude - latitudeDelta)
  const maxLatitude = Math.min(90, center.latitude + latitudeDelta)
  const minLongitude = center.longitude - longitudeDelta
  const maxLongitude = center.longitude + longitudeDelta
  const longitudeBoundsAreValid =
    longitudeDelta < 180 &&
    minLatitude > -90 &&
    maxLatitude < 90 &&
    minLongitude >= -180 &&
    maxLongitude <= 180

  return {
    minLatitude,
    maxLatitude,
    minLongitude: longitudeBoundsAreValid ? minLongitude : undefined,
    maxLongitude: longitudeBoundsAreValid ? maxLongitude : undefined,
  }
}

export function distanceInKilometers(first: MapCoordinate, second: MapCoordinate) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDifference = radians(second.latitude - first.latitude)
  const longitudeDifference = radians(second.longitude - first.longitude)
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first.latitude)) *
      Math.cos(radians(second.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, haversine)))
}

function compareEventPopularity(first: EventRecord, second: EventRecord) {
  return (
    Number(second.scheduled) - Number(first.scheduled) ||
    second.total_points - first.total_points ||
    Date.parse(first.event_at) - Date.parse(second.event_at) ||
    first.id.localeCompare(second.id)
  )
}

async function attachGenreNames(events: EventRecord[]): Promise<EventRecord[]> {
  if (events.length === 0) return []

  const genreIds = [...new Set(events.map((event) => event.genre_id))]
  const { data, error } = await supabase
    .from('genres')
    .select('id, genre')
    .in('id', genreIds)

  if (error) throw error

  const genreNames = new Map(
    ((data ?? []) as { id: number; genre: string }[])
      .map(({ id, genre }) => [id, genre])
  )

  return events.map((event) => ({
    ...event,
    genre: genreNames.get(event.genre_id) ?? '',
  }))
}

function toEventSummary(event: EventRecord): EventSummary {
  return {
    ...event,
    artist_image_url: supabase.storage.from('event-artists').getPublicUrl(event.artist_image_path)
      .data.publicUrl,
  }
}

export async function fetchUpcomingEvents(
  limit?: number,
  location?: MapCoordinate
): Promise<EventSummary[]> {
  const upcoming = new Date().toISOString()
  let rows: EventRecord[]

  if (limit !== undefined && !location) {
    const { data, error } = await supabase
      .from('events')
      .select(eventColumns)
      .gte('event_at', upcoming)
      .order('scheduled', { ascending: false })
      .order('total_points', { ascending: false })
      .order('event_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(limit)

    if (error) throw error
    rows = ((data ?? []) as EventRecord[]).filter((event) => !isExpiredEvent(event))
  } else {
    const bounds = location ? getBoundingBox(location, EVENT_SEARCH_RADIUS_KM) : null
    const allRows: EventRecord[] = []
    let offset = 0
    let totalCount: number | null = null

    while (true) {
      let query = supabase
        .from('events')
        .select(eventColumns, { count: 'exact' })
        .gte('event_at', upcoming)

      if (bounds) {
        query = query
          .gte('latitude', bounds.minLatitude)
          .lte('latitude', bounds.maxLatitude)
        if (bounds.minLongitude !== undefined && bounds.maxLongitude !== undefined) {
          query = query
            .gte('longitude', bounds.minLongitude)
            .lte('longitude', bounds.maxLongitude)
        }
      }

      const { data, count, error } = await query
        .order('event_at', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + EVENT_PAGE_SIZE - 1)

      if (error) throw error
      const page = (data ?? []) as EventRecord[]
      if (page.length === 0) break
      if (offset === 0) totalCount = count

      allRows.push(...page)
      offset += page.length
      if (
        (totalCount !== null && offset >= totalCount) ||
        (totalCount === null && page.length < EVENT_PAGE_SIZE)
      ) {
        break
      }
    }

    rows = location
      ? allRows.filter(
          (event) =>
            distanceInKilometers(location, {
              latitude: event.latitude,
              longitude: event.longitude,
            }) <= EVENT_SEARCH_RADIUS_KM
        )
      : allRows
    rows = rows.filter((event) => !isExpiredEvent(event))
    rows.sort(compareEventPopularity)
    if (limit !== undefined) rows = rows.slice(0, limit)
  }

  const eventsWithGenres = await attachGenreNames(rows)
  return eventsWithGenres.map(toEventSummary)
}

export async function fetchEventSummariesByIds(ids: string[]): Promise<EventSummary[]> {
  if (ids.length === 0) return []

  const { data, error } = await supabase
    .from('events')
    .select(eventColumns)
    .in('id', ids)
    .order('event_at', { ascending: true })

  if (error) throw error
  const eventsWithGenres = await attachGenreNames((data ?? []) as EventRecord[])
  return eventsWithGenres.map(toEventSummary)
}

export async function fetchEventsByCreatorId(creatorId: string): Promise<EventSummary[]> {
  const rows: EventRecord[] = []
  let offset = 0

  while (true) {
    const { data, count, error } = await supabase
      .from('events')
      .select(eventColumns, { count: 'exact' })
      .eq('creator_id', creatorId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + EVENT_PAGE_SIZE - 1)

    if (error) throw error

    const page = (data ?? []) as EventRecord[]
    rows.push(...page)
    offset += page.length

    if (
      page.length === 0 ||
      (count !== null && offset >= count) ||
      (count === null && page.length < EVENT_PAGE_SIZE)
    ) {
      break
    }
  }

  return rows.map(toEventSummary)
}

/** IDs of the events the user has marked "I'm going" on (has an RSVP for). */
export async function fetchGoingEventIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('event_rsvps')
    .select('event_id')
    .eq('user_id', userId)

  if (error) throw error
  return new Set(((data ?? []) as { event_id: string }[]).map((row) => row.event_id))
}

/**
 * Withdraws the signed-in user's "I'm going" for an upcoming event. Their budget and answers
 * are deleted so business demand data stays accurate; invested points stay on the event.
 */
export async function cancelEventRsvp(eventId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_event_rsvp', { p_event_id: eventId })
  if (error) throw error
}

export function parseMapMessage(value: unknown): MapCoordinate | null {
  if (typeof value !== 'string') return null

  let message: unknown
  try {
    message = JSON.parse(value)
  } catch {
    return null
  }

  if (typeof message !== 'object' || message === null) return null
  const candidate = message as { type?: unknown; latitude?: unknown; longitude?: unknown }
  if (
    candidate.type !== 'event-map-pin' ||
    typeof candidate.latitude !== 'number' ||
    typeof candidate.longitude !== 'number' ||
    !Number.isFinite(candidate.latitude) ||
    !Number.isFinite(candidate.longitude) ||
    candidate.latitude < -90 ||
    candidate.latitude > 90 ||
    candidate.longitude < -180 ||
    candidate.longitude > 180
  ) {
    return null
  }

  return { latitude: candidate.latitude, longitude: candidate.longitude }
}

export function parseNearbyEventMapMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null

  let message: unknown
  try {
    message = JSON.parse(value)
  } catch {
    return null
  }

  if (typeof message !== 'object' || message === null) return null
  const candidate = message as { type?: unknown; id?: unknown }
  return candidate.type === 'nearby-event' && typeof candidate.id === 'string'
    ? candidate.id
    : null
}

export function formatEventDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function isHypedEvent(event: Pick<EventRecord, 'scheduled' | 'total_points'>) {
  return !event.scheduled && event.total_points >= HYPED_POINTS_THRESHOLD
}

/** Expired = the claim window closed with no venue; the server already refunded 25%. */
export function isExpiredEvent(event: Pick<EventRecord, 'expired_at'>) {
  return !!event.expired_at
}

/**
 * When the claim window closes: CLAIM_WINDOW_DAYS after the event was proposed, or the event
 * date if that comes first. Mirrors private.expire_unclaimed_events() on the server.
 */
export function getClaimDeadline(event: Pick<EventRecord, 'created_at' | 'event_at'>) {
  const windowEnd = Date.parse(event.created_at) + CLAIM_WINDOW_DAYS * DAY_MS
  return new Date(Math.min(windowEnd, Date.parse(event.event_at)))
}

/** Whole days left to claim (0 on the last day). */
export function getClaimDaysLeft(event: Pick<EventRecord, 'created_at' | 'event_at'>) {
  return Math.max(0, Math.floor((getClaimDeadline(event).getTime() - Date.now()) / DAY_MS))
}

export function getExpiredRefund(pointsInvested: number) {
  return Math.floor(pointsInvested * EXPIRED_REFUND_RATE)
}
