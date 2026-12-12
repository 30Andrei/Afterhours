import React, { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'

import {
  createNearbyEventsMapHtml,
  type NearbyEventMapItem,
} from '@/components/events/nearbyEventsMapHtml'
import { parseNearbyEventMapMessage, type MapCoordinate } from '@/lib/events'

interface NearbyEventsMapProps {
  center: MapCoordinate | null
  events: NearbyEventMapItem[]
  radiusKm: number
  onSelectEvent: (eventId: string) => void
}

export function NearbyEventsMap({
  center,
  events,
  radiusKm,
  onSelectEvent,
}: NearbyEventsMapProps) {
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      const eventId = parseNearbyEventMapMessage(event.data)
      if (eventId) onSelectEvent(eventId)
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onSelectEvent])

  return (
    <View style={styles.container}>
      {React.createElement('iframe', {
        ref: frame,
        title: 'Nearby events map',
        srcDoc: createNearbyEventsMapHtml(center, events, radiusKm),
        style: { display: 'block', width: '100%', height: '100%', border: 0 },
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
})
