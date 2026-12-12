import React from 'react'

import { EventListCard } from '@/components/events/EventListCard'
import type { EventSummary } from '@/lib/events'

export function MyEventCard({
  event,
  onPressDetails,
  investedPoints,
  going,
}: {
  event: EventSummary
  onPressDetails: (eventId: string) => void
  /** Points the user invested (BACKED IT). Omitted on MY OWN. */
  investedPoints?: number
  /** Whether the user is still on the list. Only meaningful together with investedPoints. */
  going?: boolean
}) {
  if (investedPoints === undefined) {
    return <EventListCard event={event} onPress={onPressDetails} />
  }

  return (
    <EventListCard
      event={event}
      onPress={onPressDetails}
      going={going}
      notGoing={!going}
      text={`You invested ${investedPoints.toLocaleString('en-US')} pts`}
    />
  )
}
