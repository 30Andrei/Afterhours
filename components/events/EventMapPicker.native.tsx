import React from 'react'
import { StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'

import { eventMapHtml } from '@/components/events/eventMapHtml'
import { parseMapMessage, type MapCoordinate } from '@/lib/events'

export function EventMapPicker({ onSelect }: { onSelect: (coordinate: MapCoordinate) => void }) {
  return (
    <View style={styles.container}>
      <WebView
        style={styles.webView}
        originWhitelist={['*']}
        source={{ html: eventMapHtml }}
        javaScriptEnabled
        domStorageEnabled
        userAgent="Afterhours/1.0"
        onMessage={(event) => {
          const coordinate = parseMapMessage(event.nativeEvent.data)
          if (coordinate) onSelect(coordinate)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    height: 250,
    overflow: 'hidden',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  webView: { flex: 1 },
})
