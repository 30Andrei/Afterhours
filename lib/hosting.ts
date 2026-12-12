import { supabase } from '@/lib/supabase'

/** Shown when the host hasn't announced the date / tickets yet. */
export const DATE_TBA_LABEL = 'DATE DROPPING SOON'
export const TICKETS_TBA_LABEL = 'TICKETS DROPPING SOON'

export type EventHosting = {
  business_id: string
  organization_name: string
  username: string
  avatar_path: string | null
  /** null = date not announced yet */
  hosted_at: string | null
  /** null = tickets not out yet */
  ticket_url: string | null
  claimed_at: string
}

export type DropStatus = 'pending' | 'approved' | 'rejected'

export type MyHostedEvent = {
  event_id: string
  claimed_at: string
  hosted_at: string | null
  ticket_url: string | null
  drop_status: DropStatus | null
  drop_admin_note: string | null
}

export type ClaimDropRequest = {
  request_id: string
  event_id: string
  artist_name: string
  venue_name: string
  event_at: string
  business_id: string
  organization_name: string | null
  business_username: string | null
  reason: string
  request_status: DropStatus
  admin_note: string | null
  requested_at: string
  reviewed_at: string | null
}

/**
 * Supabase errors are plain objects, not Error instances: read message / details / hint so the
 * real reason reaches the user instead of a generic fallback.
 */
export function describeError(caught: unknown, fallback: string): string {
  if (caught instanceof Error && caught.message) return caught.message
  if (caught && typeof caught === 'object') {
    const { message, details, hint } = caught as { message?: unknown; details?: unknown; hint?: unknown }
    const parts = [message, details, hint].filter(
      (part): part is string => typeof part === 'string' && part.trim().length > 0
    )
    if (parts.length > 0) return parts.join(' — ')
  }
  if (typeof caught === 'string' && caught.trim()) return caught
  return fallback
}

function missingFunction(error: { message?: string } | null) {
  return !!error?.message && error.message.toLowerCase().includes('could not find the function')
}

export function formatHostedDate(value: string | null) {
  if (!value) return DATE_TBA_LABEL
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value))
}

/** Accepts "iabilet.ro/x" too; returns null for empty input. Throws on obviously bad links. */
export function normalizeTicketUrl(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(withScheme) || withScheme.length > 500) {
    throw new Error('That ticket link does not look right.')
  }
  return withScheme
}

export async function fetchEventHosting(eventId: string): Promise<EventHosting | null> {
  const { data, error } = await supabase.rpc('get_event_hosting', { p_event_id: eventId })
  if (missingFunction(error)) return null
  if (error) throw error
  const rows = (data ?? []) as EventHosting[]
  return rows[0] ?? null
}

/** Claims the event for the signed-in business, then saves date + ticket link. */
export async function claimEventWithDetails(
  eventId: string,
  hostedAt: Date | null,
  ticketUrl: string | null
) {
  const { error } = await supabase.rpc('claim_event_for_organization', { p_event_id: eventId })
  if (error) {
    if (missingFunction(error)) {
      throw new Error('Organization claiming is not available yet. Please try again later.')
    }
    throw new Error(describeError(error, 'Could not claim this event.'))
  }
  try {
    await saveClaimDetails(eventId, hostedAt, ticketUrl)
  } catch (caught) {
    throw new Error(
      `You claimed the event, but the date and ticket link were not saved: ${
        describeError(caught, 'unknown error')
      }. You can add them from the dashboard.`
    )
  }
}

export async function saveClaimDetails(eventId: string, hostedAt: Date | null, ticketUrl: string | null) {
  const { error } = await supabase.rpc('set_my_claim_details', {
    p_event_id: eventId,
    p_hosted_at: hostedAt ? hostedAt.toISOString() : null,
    p_ticket_url: ticketUrl,
  })
  if (missingFunction(error)) {
    throw new Error('Event details are not set up on the server yet (apply the latest migration).')
  }
  if (error) throw error
}

/** What a host can change on a claimed event (besides date and ticket link). */
export type HostedEventDetails = {
  artistName: string
  venueName: string
  latitude: number
  longitude: number
}

/** Host edit: artist, venue / location, date and ticket link in one transaction. */
export async function updateHostedEvent(
  eventId: string,
  details: HostedEventDetails,
  hostedAt: Date | null,
  ticketUrl: string | null
) {
  const { error } = await supabase.rpc('update_hosted_event', {
    p_event_id: eventId,
    p_artist_name: details.artistName.trim(),
    p_venue_name: details.venueName.trim(),
    p_latitude: details.latitude,
    p_longitude: details.longitude,
    p_hosted_at: hostedAt ? hostedAt.toISOString() : null,
    p_ticket_url: ticketUrl,
  })
  if (missingFunction(error)) {
    throw new Error('Editing events is not set up on the server yet (apply the latest migration).')
  }
  if (error) throw new Error(describeError(error, 'Could not update this event.'))
}

export async function fetchMyHostedEvents(): Promise<MyHostedEvent[]> {
  const { data, error } = await supabase.rpc('get_my_hosted_events')
  if (missingFunction(error)) return []
  if (error) throw error
  return (data ?? []) as MyHostedEvent[]
}

export async function requestClaimDrop(eventId: string, reason: string) {
  const { error } = await supabase.rpc('request_claim_drop', {
    p_event_id: eventId,
    p_reason: reason.trim(),
  })
  if (missingFunction(error)) {
    throw new Error('Drop requests are not set up on the server yet (apply the latest migration).')
  }
  if (error) throw error
}

export type DropDecision = {
  request_id: string
  event_id: string
  request_status: DropStatus
  admin_note: string | null
  reviewed_at: string
}

/** Approved drop requests of the last 30 days (the claim itself no longer exists). */
export async function fetchMyDropDecisions(): Promise<DropDecision[]> {
  const { data, error } = await supabase.rpc('get_my_drop_decisions')
  if (missingFunction(error)) return []
  if (error) throw error
  return (data ?? []) as DropDecision[]
}

// ---------------------------------------------------------------- admin

export async function fetchClaimDropRequests(status: DropStatus): Promise<ClaimDropRequest[]> {
  const { data, error } = await supabase.rpc('admin_list_claim_drop_requests', { p_status: status })
  if (error) throw error
  return (data ?? []) as ClaimDropRequest[]
}

export async function reviewClaimDrop(requestId: string, approve: boolean, note: string) {
  const { error } = await supabase.rpc('admin_review_claim_drop', {
    p_request_id: requestId,
    p_approve: approve,
    p_note: note.trim() || null,
  })
  if (error) throw error
}
