import {
  fetchEventSummariesByIds,
  fetchEventsByCreatorId,
  fetchUpcomingEvents,
  type EventSummary,
} from '@/lib/events'
import { eventMatchesSelectedCities } from '@/lib/cities'
import { supabase } from '@/lib/supabase'

export type ProfileVotedEvent = EventSummary & {
  points_spent: number
}

export type BusinessProfileEvents = {
  claimedEvents: EventSummary[]
  availableEvents: EventSummary[]
}

export async function fetchProfileEvents(userId: string): Promise<{
  organizedEvents: EventSummary[]
  votedEvents: ProfileVotedEvent[]
  totalPointsSpent: number
}> {
  const [organizedEvents, votesResult] = await Promise.all([
    fetchEventsByCreatorId(userId),
    supabase.from('event_votes').select('event_id, points_spent').eq('user_id', userId),
  ])
  if (votesResult.error) throw votesResult.error

  const voteRows = votesResult.data ?? []
  const totalPointsSpent = voteRows.reduce((total, vote) => total + vote.points_spent, 0)
  const votedEventSummaries = await fetchEventSummariesByIds(
    voteRows.map((vote) => vote.event_id)
  )
  const pointsByEventId = new Map(voteRows.map((vote) => [vote.event_id, vote.points_spent]))
  // Your own events already show under "Nights planned": keep them out of "In the rotation".
  // Their points still count toward totalPointsSpent (rank).
  const votedEvents = votedEventSummaries.filter((event) => event.creator_id !== userId).map((event) => {
    const pointsSpent = pointsByEventId.get(event.id)
    if (pointsSpent === undefined) {
      throw new Error(`Could not load points invested for event ${event.id}.`)
    }
    return { ...event, points_spent: pointsSpent }
  })

  return { organizedEvents, votedEvents, totalPointsSpent }
}

/**
 * Events a business account has claimed (hosts), for its public profile.
 * Upcoming events first (soonest first), then past events (most recent first).
 */
export async function fetchBusinessClaimedEvents(businessId: string): Promise<EventSummary[]> {
  const { data, error } = await supabase.rpc('get_business_claimed_event_ids', {
    p_business_id: businessId,
  })
  if (error) throw error
  const ids = ((data ?? []) as { event_id: string }[]).map((row) => row.event_id)
  const events = await fetchEventSummariesByIds(ids)
  const now = Date.now()
  const upcoming = events.filter((event) => Date.parse(event.event_at) >= now)
  const past = events.filter((event) => Date.parse(event.event_at) < now).reverse()
  return [...upcoming, ...past]
}

export async function fetchBusinessProfileEvents(
  activityCities: string[],
  businessVoteThreshold: number
): Promise<BusinessProfileEvents> {
  if (activityCities.length === 0) {
    return { claimedEvents: [], availableEvents: [] }
  }

  const upcomingEvents = await fetchUpcomingEvents()
  const relevantEvents = upcomingEvents.filter((event) =>
    eventMatchesSelectedCities(event, activityCities)
  )
  const eventsWithClaimStatus: Array<{
    event: EventSummary
    claimedByMe: boolean
    claimedByOrganization: boolean
    participantCount: number
  }> = []
  const batchSize = 8

  for (let start = 0; start < relevantEvents.length; start += batchSize) {
    const batch = relevantEvents.slice(start, start + batchSize)
    const batchResults = await Promise.all(
      batch.map(async (event) => {
        const { data, error } = await supabase.rpc('get_event_demand_summary', {
          p_event_id: event.id,
        })
        if (error) throw error
        if (
          !data ||
          typeof data !== 'object' ||
          Array.isArray(data)
        ) {
          throw new Error('Could not load organizer status for this event.')
        }

        const claimedOrgName = data.claimed_org_name
        const participantCount =
          typeof data.total_rsvps === 'number' ? data.total_rsvps : 0
        return {
          event,
          claimedByMe: data.claimed_by_me === true,
          claimedByOrganization: typeof claimedOrgName === 'string' && claimedOrgName.length > 0,
          participantCount,
        }
      })
    )
    eventsWithClaimStatus.push(...batchResults)
  }

  return {
    claimedEvents: eventsWithClaimStatus
      .filter(({ claimedByMe }) => claimedByMe)
      .map(({ event }) => event),
    availableEvents: eventsWithClaimStatus
      .filter(
        ({ event, claimedByMe, claimedByOrganization, participantCount }) =>
          !claimedByMe &&
          !claimedByOrganization &&
          participantCount >= businessVoteThreshold
      )
      .map(({ event }) => event),
  }
}
