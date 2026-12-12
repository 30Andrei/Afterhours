import { Feather } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExploreBanner } from '@/components/home/ExploreBanner';
import { GraffitiBackground } from '@/components/home/GraffitiBackground';
import { HeroCarousel } from '@/components/home/HeroCarousel';
import { HomeHeader } from '@/components/home/HomeHeader';
import { NearbyEventsModal } from '@/components/home/NearbyEventsModal';
import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl';
import { AfterhoursTheme } from '@/constants/Colors';
import { useGoingEventIds } from '@/hooks/useGoingEventIds';
import { useAllUpcomingEvents, usePopularEvents } from '@/hooks/usePopularEvents';
import { useUserLocation } from '@/hooks/useUserLocation';
import { useAuth } from '@/lib/auth-context';
import type { EventSummary } from '@/lib/events';
import { useNotifications } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import Heading from '@/components/Heading';

/* Where a user's points balance lives. Change these to match your schema. */
const PROFILES_TABLE = 'profiles';
const POINTS_COLUMN = 'points';
const USER_ID_COLUMN = 'id'; // matches auth.users.id
let nextPointsChannelId = 0;

/**
 * The signed-in user's points balance, kept live:
 * - fetched on mount and every time the screen regains focus
 * - updated instantly through a Supabase Realtime subscription on the user's row
 * - follows sign-in / sign-out
 */
function useMyPoints() {
  const [userId, setUserId] = useState<string | null>(null);
  const [points, setPoints] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  // Track the signed-in user
  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUserId(data.session?.user.id ?? null);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
      if (!session) {
        setPoints(null);
        setLoading(false);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase
      .from(PROFILES_TABLE)
      .select(POINTS_COLUMN)
      .eq(USER_ID_COLUMN, userId)
      .maybeSingle();
    if (error) console.error('[home] points:', error.message);
    const value = (data as any)?.[POINTS_COLUMN];
    setPoints(!error && typeof value === 'number' ? value : null);
    setLoading(false);
  }, [userId]);

  // Refetch whenever the Home tab comes back into focus (also covers first mount)
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Live updates while the screen is mounted
  useEffect(() => {
    if (!userId) return;
    const channelId = ++nextPointsChannelId;
    const channel = supabase
      .channel(`points-${userId}-${channelId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: PROFILES_TABLE,
          filter: `${USER_ID_COLUMN}=eq.${userId}`,
        },
        (payload) => {
          const value = (payload.new as any)?.[POINTS_COLUMN];
          if (typeof value === 'number') setPoints(value);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  return { points, loading, reload: load };
}

/** Compact balance card. Renders nothing when signed out or the balance is unavailable. */
function PointsCard({ points, loading }: { points: number | null; loading: boolean }) {
  if (points === null && !loading) return null;
  return (
    <View style={styles.pointsSection}>
      <View style={styles.pointsCard}>
        <View style={styles.pointsIcon}>
          <Feather name="star" size={18} color={AfterhoursTheme.textDark} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.pointsLabel}>YOUR POINTS</Text>
          <Text style={styles.pointsValue}>
            {points === null ? '—' : points.toLocaleString('en-US')}
          </Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Afterhours Home (Index) Screen
 * - Minimal header (App name + real device city)
 * - Hero carousel
 * - Live points balance (when signed in)
 * - Explore events banner
 */
export default function HomeScreen() {
  const { locationLabel, coordinate, isLoading, refreshLocation } = useUserLocation();
  const { points, loading: pointsLoading, reload: reloadPoints } = useMyPoints();
  const { events, loading: eventsLoading, error: eventsError, reload: reloadEvents } =
    usePopularEvents();
  const { goingIds, reload: reloadGoingIds } = useGoingEventIds();
  const { session, refreshProfile } = useAuth();
  const { unreadCount } = useNotifications(session?.user.id ?? null, coordinate);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [nearbyEventsVisible, setNearbyEventsVisible] = useState(false);
  const {
    events: nearbyEvents,
    loading: nearbyEventsLoading,
    error: nearbyEventsError,
  } = useAllUpcomingEvents(coordinate, nearbyEventsVisible && !isLoading);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    const results = await Promise.allSettled([
      reloadEvents(false),
      reloadPoints(),
      refreshProfile(),
      reloadGoingIds(),
    ]);
    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failedResult) {
      const message =
        failedResult.reason instanceof Error
          ? failedResult.reason.message
          : 'An unexpected error occurred.';
      console.error('[HomeScreen] Could not refresh:', failedResult.reason);
      setRefreshError(`Could not refresh all data: ${message}`);
    }
    setRefreshing(false);
  }, [refreshing, reloadEvents, reloadPoints, refreshProfile, reloadGoingIds]);

  const handleJoinPress = (eventId: EventSummary['id']) => {
    router.push({
      pathname: '/event/[id]',
      params: { id: String(eventId) },
    });
  };

  const handleExplorePress = () => {
    router.push('/(tabs)/explore');
  };

  const handleLocationPress = () => {
    setNearbyEventsVisible(true);
    void refreshLocation();
  };

  const handleNearbyEventPress = (eventId: string) => {
    setNearbyEventsVisible(false);
    router.push({ pathname: '/event/[id]', params: { id: eventId } });
  };

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical
          refreshControl={
            <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }>
          {/* Keep a phone-sized column centered when previewed on web */}
          <View style={styles.phoneColumn}>
            <HomeHeader
              locationLabel={locationLabel}
              isLoadingLocation={isLoading}
              onPressLocation={handleLocationPress}
              locationAccessibilityLabel="Open nearby events map"
              notificationCount={unreadCount}
              onPressNotifications={() => router.push('/notifications')}
            />
            <Heading titlu="let's make it happen!" subtitlu="The most desired parties are waiting for you."/>


            {refreshError ? <Text style={styles.refreshError}>{refreshError}</Text> : null}

            <HeroCarousel
              onJoinPress={handleJoinPress}
              events={events}
              loading={eventsLoading}
              error={eventsError}
              reload={reloadEvents}
              goingIds={goingIds}
            />

            <PointsCard points={points} loading={pointsLoading} />

            <ExploreBanner onExplorePress={handleExplorePress} />
          </View>
        </ScrollView>
      </SafeAreaView>
      <NearbyEventsModal
        visible={nearbyEventsVisible}
        coordinate={coordinate}
        events={nearbyEvents}
        loading={nearbyEventsLoading}
        error={nearbyEventsError}
        locationLoading={isLoading}
        onClose={() => setNearbyEventsVisible(false)}
        onRetryLocation={() => void refreshLocation()}
        onSelectEvent={handleNearbyEventPress}
      />
    </GraffitiBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: 16 },
  phoneColumn: { width: '100%', maxWidth: 460, alignSelf: 'center' },

  pointsSection: { paddingHorizontal: 20, marginTop: 8 },
  pointsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.22)',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  pointsIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  pointsValue: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 1,
  },
  refreshError: {
    color: '#FF8888',
    fontSize: 12,
    marginHorizontal: 20,
    marginBottom: 8,
  },
});