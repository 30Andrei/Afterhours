import { Feather, Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import { LogoHeader } from '../LogoHeader';
import { haptics } from '@/lib/haptics';
import { TutorialTarget } from '@/lib/tutorial-targets';

interface HomeHeaderProps {
  locationLabel: string;
  isLoadingLocation: boolean;
  onPressLocation: () => void;
  locationAccessibilityLabel?: string;
  notificationCount?: number;
  onPressNotifications?: () => void;
}

/**
 * Top bar with the live device city on the left, centered logo, and notifications on the right.
 */
export function HomeHeader({
  locationLabel,
  isLoadingLocation,
  onPressLocation,
  locationAccessibilityLabel = 'Refresh current city location',
  notificationCount = 0,
  onPressNotifications,
}: HomeHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.titleBlock}>
        <View style={styles.logoContainer}>
          <LogoHeader width={110} height={22} />
        </View>

        <Pressable
          onPress={() => {
            haptics.light();
            onPressLocation();
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.locationButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={locationAccessibilityLabel}>
          {isLoadingLocation ? (
            <ActivityIndicator size="small" color={AfterhoursTheme.lime} style={styles.loader} />
          ) : null}
          <Text style={styles.locationText} numberOfLines={1}>
            {locationLabel}
          </Text>
          <Feather name="arrow-down-right" size={14} color={AfterhoursTheme.lime} />
        </Pressable>
      </View>

      <View style={styles.rightActions}>
          {onPressNotifications ? (
            <TutorialTarget id="header-bell">
            <Pressable
              onPress={() => {
                haptics.light();
                onPressNotifications();
              }}
              hitSlop={10}
              style={({ pressed }) => [styles.notificationButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Open notifications">
              <Ionicons
                name="notifications-outline"
                size={21}
                color={AfterhoursTheme.textPrimary}
              />
              {notificationCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {notificationCount > 99 ? '99+' : notificationCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
            </TutorialTarget>
          ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  rightActions: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoContainer: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginBottom: 0,
    paddingLeft: 6,
  },
  notificationButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -5,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: AfterhoursTheme.textDark,
    fontSize: 9,
    fontWeight: '900',
  },
  locationText: {
    color: AfterhoursTheme.lime,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  loader: {
    marginRight: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
