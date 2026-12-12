import { supabase } from '@/lib/supabase'

export type BusinessStatus = 'pending' | 'approved' | 'rejected'

export type ReportReason = 'inappropriate' | 'offensive' | 'spam' | 'misleading' | 'other'

export const REPORT_REASONS: { value: ReportReason; label: string; hint: string }[] = [
  { value: 'inappropriate', label: 'Inappropriate content', hint: 'Nudity, violence or explicit material' },
  { value: 'offensive', label: 'Hate or harassment', hint: 'Insults, threats or discrimination' },
  { value: 'spam', label: 'Spam or scam', hint: 'Fake event, ads or a scheme' },
  { value: 'misleading', label: 'Misleading info', hint: 'Wrong artist, venue or date' },
  { value: 'other', label: 'Something else', hint: 'Tell us what is wrong' },
]

export function reportReasonLabel(reason: string) {
  return REPORT_REASONS.find((item) => item.value === reason)?.label ?? reason
}

export type ReportedEvent = {
  event_id: string
  artist_name: string
  venue_name: string
  event_at: string
  creator_id: string | null
  creator_username: string | null
  report_count: number
  reasons: Partial<Record<ReportReason, number>>
  notes: string[]
  latest_report_at: string
}

export type BusinessRequest = {
  id: string
  username: string
  email: string | null
  organization_name: string | null
  activity_cities: string[]
  business_status: BusinessStatus
  requested_at: string | null
  reviewed_at: string | null
}

export type AdminUser = {
  id: string
  username: string
  email: string | null
  account_type: 'user' | 'business'
  organization_name: string | null
  points: number
  avatar_path: string | null
  business_status: BusinessStatus | null
  is_admin: boolean
}

// ---------------------------------------------------------------- reports (any user)

export async function reportEvent(
  eventId: string,
  reporterId: string,
  reason: ReportReason,
  details: string
) {
  const { error } = await supabase.from('event_reports').insert({
    event_id: eventId,
    reporter_id: reporterId,
    reason,
    details: details.trim() ? details.trim().slice(0, 500) : null,
  })
  // Already reported by this user: treat as success.
  if (error && error.code !== '23505') throw error
}

export async function hasReportedEvent(eventId: string, reporterId: string) {
  const { data, error } = await supabase
    .from('event_reports')
    .select('id')
    .eq('event_id', eventId)
    .eq('reporter_id', reporterId)
    .maybeSingle()
  if (error) throw error
  return data !== null
}

// ---------------------------------------------------------------- admin only

export async function fetchReportedEvents(): Promise<ReportedEvent[]> {
  const { data, error } = await supabase.rpc('admin_get_reported_events')
  if (error) throw error
  return ((data ?? []) as ReportedEvent[]).map((row) => ({
    ...row,
    report_count: Number(row.report_count),
    reasons: row.reasons ?? {},
    notes: row.notes ?? [],
  }))
}

export async function dismissEventReports(eventId: string) {
  const { error } = await supabase.rpc('admin_dismiss_event_reports', { p_event_id: eventId })
  if (error) throw error
}

/** Deletes the event and refunds invested points. Returns how many points were refunded. */
export async function adminDeleteEvent(eventId: string): Promise<number> {
  const { data, error } = await supabase.rpc('admin_delete_event', { p_event_id: eventId })
  if (error) throw error
  return typeof data === 'number' ? data : 0
}

export async function fetchBusinessRequests(status: BusinessStatus): Promise<BusinessRequest[]> {
  const { data, error } = await supabase.rpc('admin_list_business_requests', { p_status: status })
  if (error) throw error
  return ((data ?? []) as BusinessRequest[]).map((row) => ({
    ...row,
    activity_cities: row.activity_cities ?? [],
  }))
}

export async function reviewBusiness(profileId: string, approve: boolean) {
  const { error } = await supabase.rpc('admin_review_business', {
    p_profile_id: profileId,
    p_approve: approve,
  })
  if (error) throw error
}

export async function searchUsersAsAdmin(query: string): Promise<AdminUser[]> {
  const { data, error } = await supabase.rpc('admin_search_users', { p_query: query.trim() })
  if (error) throw error
  return (data ?? []) as AdminUser[]
}

/** Positive delta gives points, negative removes them. Returns the new balance. */
export async function adjustUserPoints(profileId: string, delta: number, reason: string) {
  const { data, error } = await supabase.rpc('admin_adjust_points', {
    p_profile_id: profileId,
    p_delta: delta,
    p_reason: reason.trim() || null,
  })
  if (error) throw error
  return typeof data === 'number' ? data : null
}

export function adminErrorMessage(caught: unknown, fallback: string) {
  if (caught && typeof caught === 'object' && 'message' in caught) {
    const message = String((caught as { message: unknown }).message)
    if (message.includes('Could not find the function') || message.includes('does not exist')) {
      return 'Admin tools are not set up on the server yet (apply the latest migration).'
    }
    return message || fallback
  }
  return fallback
}
