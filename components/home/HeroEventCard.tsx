import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import { formatEventDate, isHypedEvent, type EventSummary } from '@/lib/events'
import { FriendsGoingBadge } from '@/components/social/FriendsGoing';
import { CARD_MEDIA_HEIGHT } from './heroCarouselLayout';
import { ButonPrimary } from '../ButonPrimary';

interface HeroEventCardProps {
  event: EventSummary;
  width: number;
  scale: Animated.AnimatedInterpolation<number>;
  blurOpacity: Animated.AnimatedInterpolation<number>;
  dimOpacity: Animated.AnimatedInterpolation<number>;
  onJoinPress: (eventId: EventSummary['id']) => void;
  /** The signed-in user already marked "I'm going" on this event. */
  going?: boolean;
  isBusiness?: boolean;
}

/**
 * Single event card inside the hero carousel.
 * Active center card stays sharp; side cards scale down, blur their photo via native
 * Image blurRadius, and dim cleanly without GPU white artifacts.
 */
export function HeroEventCard({
  event,
  width,
  scale,
  blurOpacity,
  dimOpacity,
  onJoinPress,
  going = false,
  isBusiness = false,
}: HeroEventCardProps) {
  // Scheduled events keep GET TICKETS for regular users; otherwise show the user's RSVP status
  const showGoing = going && !event.scheduled;
  const dateLabel = useMemo(() => formatEventDate(event.event_at), [event.event_at]);
  const imageSource = { uri: event.artist_image_url };
  const subtitle = [event.venue_name, dateLabel].filter(Boolean).join(' • ');

  return (
    <Animated.View style={[styles.animatedWrapper, { width, transform: [{ scale }] }]}>
      <Pressable
        onPress={() => onJoinPress(event.id)}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${event.artist_name} event details`}>
        {/* Event artwork */}
        <View style={styles.mediaWrapper}>
          <Image source={imageSource} style={styles.image} resizeMode="cover" />

          {/* Blurred duplicate image cross-faded in when the card sits on the side */}
          <Animated.View style={[styles.fill, { opacity: blurOpacity }]} pointerEvents="none">
            <Image
              source={imageSource}
              style={styles.image}
              resizeMode="cover"
              blurRadius={14}
            />
          </Animated.View>

          {/* Smooth dark fade into the bottom info section */}
          <LinearGradient
            colors={['rgba(10, 10, 10, 0.25)', 'rgba(10, 10, 10, 0.05)', AfterhoursTheme.surface]}
            locations={[0, 0.52, 1]}
            style={StyleSheet.absoluteFill}
          />

          {/* Date pill in top-left corner */}
          <View style={styles.pointsPill}>
            <Text style={styles.statsText}>{event.total_points} POINTS</Text>
          </View>

          <View
            style={[
              styles.genrePill,
              (event.scheduled || isHypedEvent(event)) && styles.genrePillWithScheduled,
            ]}>
            <Feather name="music" size={12} color={AfterhoursTheme.lime} />
            <Text style={styles.statsText}>{event.genre.toUpperCase()}</Text>
          </View>

          {event.scheduled ? (
            <View style={styles.scheduledPill}>
              <Feather name="tag" size={12} color={AfterhoursTheme.textDark} />
              <Text style={styles.scheduledPillText}>UP NEXT</Text>
            </View>
          ) : isHypedEvent(event) ? (
            <View style={styles.hypedPill}>
              <Feather name="zap" size={12} color="#FFFFFF" />
              <Text style={styles.hypedPillText}>HYPED</Text>
            </View>
          ) : null}

          <FriendsGoingBadge
            eventId={event.id}
            eventName={event.artist_name}
            variant="pill"
            style={styles.friendsPill}
          />
        </View>

        {/* Bottom info & primary JOIN action */}
        <View style={styles.footer}>
          <View style={styles.infoColumn}>
            <Text style={styles.title} numberOfLines={3}>
              {event.artist_name.length <= 32 ? event.artist_name : event.artist_name.substring(0, 31) + "..."}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={2}>
                {subtitle}
              </Text>
            ) : null}
          </View>

          {!isBusiness || !event.scheduled ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                event.scheduled
                  ? 'View scheduled event tickets'
                  : showGoing
                    ? "You're going. View event"
                    : 'View event'
              }
              onPress={() => onJoinPress(event.id)}
              style={[styles.actionButton, showGoing && styles.goingButton]}>
              {showGoing ? (
                <View style={styles.goingContent}>
                  <Feather name="check" size={13} color={AfterhoursTheme.textPrimary} />
                  <Text style={[styles.actionButtonText, styles.goingButtonText]}>I’M GOING</Text>
                </View>
              ) : (
                <Text style={styles.actionButtonText}>
                  {event.scheduled ? 'GET TICKETS' : 'VIEW EVENT'}
                </Text>
              )}
            </Pressable>
          ) : null}
        </View>

        {/* Clean dark scrim over the whole card when positioned on the left/right edges */}
        <Animated.View
          pointerEvents="none"
          style={[styles.sideDimmer, { opacity: dimOpacity }]}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  animatedWrapper: {
    borderRadius: 20,
  },
  card: {
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  cardPressed: {
    opacity: 0.94,
  },
  mediaWrapper: {
    height: CARD_MEDIA_HEIGHT,
    width: '100%',
    position: 'relative',
  },
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    backgroundColor: '#1A1A1A',
  },
  statsPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10, 10, 10, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  friendsPill: {
    position: 'absolute',
    left: 12,
    bottom: 14,
  },
  pointsPill: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10, 10, 10, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  genrePill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10, 10, 10, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  genrePillWithScheduled: {
    top: 52,
  },
  scheduledPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFD84D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.82)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scheduledPillText: {
    color: AfterhoursTheme.textDark,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  hypedPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FF4D00',
    borderWidth: 1,
    borderColor: '#FF9A72',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  hypedPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  statsText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    // Overlap the artwork by 2px with a solid background. Without it, the image's bottom edge
    // lands on a sub-pixel while the card scales/tilts during swipe and a hairline flickers.
    marginTop: -2,
    backgroundColor: AfterhoursTheme.surface,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 16,
    gap: 12,
  },
  infoColumn: {
    flex: 1,
  },
  actionButton: {
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  goingButton: {
    backgroundColor: '#3A3A3D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 10,
  },
  goingContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  goingButtonText: {
    color: AfterhoursTheme.textPrimary,
  },
  actionButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 23,
    fontWeight: '900',
    letterSpacing: -0.4,
    textTransform: 'uppercase',
  },
  subtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 4,
    textTransform: 'uppercase',
    lineHeight: 15,
  },
  sideDimmer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#0A0A0A',
  },
});