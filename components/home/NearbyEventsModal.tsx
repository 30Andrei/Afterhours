import { Feather } from '@expo/vector-icons'
import React, { useMemo } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { NearbyEventsMap } from '@/components/events/NearbyEventsMap'
import { AfterhoursTheme } from '@/constants/Colors'
import { EVENT_SEARCH_RADIUS_KM, type EventSummary, type MapCoordinate } from '@/lib/events'

interface NearbyEventsModalProps {
  visible: boolean
  coordinate: MapCoordinate | null
  events: EventSummary[]
  loading: boolean
  error: string | null
  locationLoading: boolean
  onClose: () => void
  onRetryLocation: () => void
  onSelectEvent: (eventId: string) => void
}

export function NearbyEventsModal({
  visible,
  coordinate,
  events,
  loading,
  error,
  locationLoading,
  onClose,
  onRetryLocation,
  onSelectEvent,
}: NearbyEventsModalProps) {
  const scheduledEvents = useMemo(
    () => events.filter((event) => event.scheduled),
    [events]
  )

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onClose}
            hitSlop={12}
            style={({ pressed }) => [
              styles.backButton,
              pressed && styles.pressed,
            ]}>
            <Feather name="arrow-left" size={22} color={AfterhoursTheme.textPrimary} />
          </Pressable>
          <View style={styles.headerTitleRow}>
            <View style={styles.headerIcon}>
              <Feather name="map-pin" size={19} color={AfterhoursTheme.textDark} />
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>DISCOVER</Text>
              <Text style={styles.title} numberOfLines={1}>
                SCHEDULED PARTIES NEAR YOU
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.statusRow}>
          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                coordinate ? styles.statusDotActive : styles.statusDotInactive,
              ]}
            />
            <Text style={styles.statusText}>
              {coordinate
                ? `${scheduledEvents.length} SCHEDULED WITHIN ${EVENT_SEARCH_RADIUS_KM} KM`
                : 'LOCATION UNAVAILABLE'}
            </Text>
          </View>
        </View>

        <View style={styles.mapContainer}>
          <NearbyEventsMap
            center={coordinate}
            events={scheduledEvents}
            radiusKm={EVENT_SEARCH_RADIUS_KM}
            onSelectEvent={onSelectEvent}
          />
          {loading || locationLoading ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color={AfterhoursTheme.lime} />
              <Text style={styles.loadingText}>
                {locationLoading ? 'LOCATING YOU...' : 'LOADING EVENTS...'}
              </Text>
            </View>
          ) : null}
        </View>

        {error ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>Couldn’t load nearby events: {error}</Text>
          </View>
        ) : null}
        {!locationLoading && !coordinate ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              Allow location access to center the map on you.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry location permission"
              onPress={onRetryLocation}
              style={styles.retryButton}>
              <Text style={styles.retryText}>TRY AGAIN</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0A0A0A',
  },
  header: {
    minHeight: 126,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 10,
    flexDirection: 'column',
    alignItems: 'flex-start',
  },
  headerTitleRow: {
    width: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  eyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.6,
    marginBottom: 2,
  },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  statusRow: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  statusPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusDotActive: {
    backgroundColor: AfterhoursTheme.lime,
  },
  statusDotInactive: {
    backgroundColor: AfterhoursTheme.textMuted,
  },
  statusText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  backButton: {
    width: 42,
    height: 42,
    marginBottom: 12,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  mapContainer: {
    flex: 1,
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.24)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.34,
    shadowRadius: 24,
    elevation: 12,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10,10,10,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 10,
  },
  notice: {
    marginHorizontal: 20,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  noticeText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  retryText: {
    color: AfterhoursTheme.lime,
    fontSize: 12,
    fontWeight: '900',
  },
})
