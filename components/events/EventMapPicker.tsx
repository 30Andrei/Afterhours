import React, { useEffect, useRef } from 'react'
import { StyleSheet, View } from 'react-native'

import { eventMapHtml } from '@/components/events/eventMapHtml'
import { parseMapMessage, type MapCoordinate } from '@/lib/events'

export function EventMapPicker({ onSelect }: { onSelect: (coordinate: MapCoordinate) => void }) {
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      const coordinate = parseMapMessage(event.data)
      if (coordinate) onSelect(coordinate)
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onSelect])

  return (
    <View style={styles.container}>
      {React.createElement('iframe', {
        ref: frame,
        title: 'Select event location',
        srcDoc: eventMapHtml,
        style: { display: 'block', width: '100%', height: '100%', border: 0 },
      })}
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
})
