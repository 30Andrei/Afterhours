import React from 'react'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'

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
  return (
    <View style={styles.container}>
      <WebView
        style={styles.webView}
        originWhitelist={['*']}
        source={{ html: createNearbyEventsMapHtml(center, events, radiusKm) }}
        javaScriptEnabled
        domStorageEnabled
        userAgent="Afterhours/1.0"
        onMessage={(event) => {
          const eventId = parseNearbyEventMapMessage(event.nativeEvent.data)
          if (eventId) onSelectEvent(eventId)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
  },
  webView: { flex: 1 },
})
