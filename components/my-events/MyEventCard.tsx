import React from 'react'

import { EventListCard } from '@/components/events/EventListCard'
import type { EventSummary } from '@/lib/events'

export function MyEventCard({
  event,
  onPressDetails,
}: {
  event: EventSummary
  onPressDetails: (eventId: string) => void
}) {
  return <EventListCard event={event} onPress={onPressDetails} />
}
