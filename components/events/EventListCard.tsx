import { Feather } from '@expo/vector-icons'
import React, { PureComponent } from 'react'
import { Image, Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native'

import { FriendsGoingBadge } from '@/components/social/FriendsGoing'
import { AfterhoursTheme } from '@/constants/Colors'
import { formatEventDate, isHypedEvent, type EventSummary } from '@/lib/events'

export interface EventListCardProps {
  event: EventSummary
  onPress: (eventId: string) => void
  /** The signed-in user already marked "I'm going" on this event. */
  going?: boolean
  /** Optional line under the meta rows, e.g. how many points someone invested. */
  text?: string
  /** The user backed this event with points but then said they can't make it. */
  notGoing?: boolean
}

export class EventListCard extends React.Component<EventListCardProps> {
  private handlePress = (): void => {
    const { event, onPress } = this.props
    onPress(event.id)
  }

  private getCardStyle = ({ pressed }: PressableStateCallbackType) => [
    styles.card,
    pressed && styles.pressed,
  ]

  private renderStatusBadge() {
    const { event } = this.props

    if (event.scheduled) {
      return (
        <View style={styles.scheduledBadge}>
          <Feather name="tag" size={11} color={AfterhoursTheme.textDark} />
          <Text style={styles.scheduledBadgeText}>UP NEXT</Text>
        </View>
      )
    }

    if (isHypedEvent(event)) {
      return (
        <View style={styles.hypedBadge}>
          <Feather name="zap" size={11} color="#FFFFFF" />
          <Text style={styles.hypedBadgeText}>HYPED</Text>
        </View>
      )
    }

    return null
  }

  render() {
    const { event, going = false, notGoing = false } = this.props
    const accessibilityLabel = `View ${event.artist_name} at ${event.venue_name}${
      going ? ". You're going" : notGoing ? ". You're not going" : ''
    }${this.props.text ? `. ${this.props.text}` : ''}`

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={this.handlePress}
        style={this.getCardStyle}>
        <Image source={{ uri: event.artist_image_url }} style={styles.image} resizeMode="cover" />
        <View style={styles.info}>
          <View style={styles.titleRow}>
            <Text style={styles.artist} numberOfLines={1}>
              {event.artist_name}
            </Text>
            {this.renderStatusBadge()}
          </View>

          <View style={styles.metaRow}>
            <Feather name="map-pin" size={13} color={AfterhoursTheme.lime} />
            <Text style={styles.metaText} numberOfLines={1}>
              {event.venue_name}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <Feather name="calendar" size={13} color={AfterhoursTheme.lime} />
            <Text style={styles.metaText} numberOfLines={1}>
              {formatEventDate(event.event_at)}
            </Text>
          </View>

          <FriendsGoingBadge eventId={event.id} eventName={event.artist_name} />

          {this.props.text !== undefined ? 
            <View style={{display: "flex", flexDirection: "row", alignItems: "center", gap: 7}}>
              <Feather name="zap" size={13} color={AfterhoursTheme.lime} />
              <Text style={styles.profileBackingText}>{this.props.text}</Text>
            </View> : null
          }

          <View style={styles.pointsRow}>
            <Text style={styles.points}>{event.total_points} POINTS</Text>
            {going ? (
              <View style={styles.goingBadge}>
                <Feather name="check" size={11} color={AfterhoursTheme.textPrimary} />
                <Text style={styles.goingBadgeText}>I’M GOING</Text>
              </View>
            ) : notGoing ? (
              <View style={styles.notGoingBadge}>
                <Feather name="x" size={11} color="#FF8888" />
                <Text style={styles.notGoingBadgeText}>NOT GOING</Text>
              </View>
            ) : (
              <Feather name="arrow-up-right" size={15} color={AfterhoursTheme.textSecondary} />
            )}
          </View>
        </View>
      </Pressable>
    )
  }
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: 14,
    padding: 12,
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 16,
  },
  pressed: { opacity: 0.82 },
  image: { width: 100, height: 128, borderRadius: 11, backgroundColor: AfterhoursTheme.surfaceElevated },
  info: { flex: 1, justifyContent: 'center', gap: 9 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  artist: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    flex: 1,
  },
  scheduledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFD84D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  scheduledBadgeText: {
    color: AfterhoursTheme.textDark,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  hypedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FF4D00',
    borderWidth: 1,
    borderColor: '#FF9A72',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  hypedBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  goingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#3A3A3D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  goingBadgeText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  notGoingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 136, 136, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 136, 136, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  notGoingBadgeText: {
    color: '#FF8888',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  metaText: { flex: 1, color: AfterhoursTheme.textSecondary, fontSize: 12 },
  pointsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  points: { flex: 1, color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  profileBackingText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '700' }
})