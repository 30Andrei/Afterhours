import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GraffitiBackground } from '@/components/home/GraffitiBackground';
import { AccountPanel } from '@/components/profile/AccountPanel';
import { AuthPanel } from '@/components/profile/AuthPanel';
import { AfterhoursTheme } from '@/constants/Colors';
import { useAuth } from '@/lib/auth-context';
import { LogoHeader } from '@/components/LogoHeader';
import { haptics } from '@/lib/haptics';
import { useTutorial } from '@/lib/tutorial';

export default function ProfileTabScreen() {
  const { session, profile, isLoading, error, refreshProfile, isAdmin } = useAuth();
  const { start: startTutorial } = useTutorial();

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.topBar}>
          <LogoHeader/>
          <View style={styles.topActions}>
          {/* TEMPORARY: manual entry point for the guided tour while it's being tested */}
          <Pressable
            onPress={() => {
              haptics.medium();
              startTutorial();
            }}
            hitSlop={10}
            style={({ pressed }) => [styles.tourButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Start the app tour">
            <Ionicons name="sparkles-outline" size={14} color={AfterhoursTheme.textDark} />
            <Text style={styles.tourButtonText}>TOUR</Text>
          </Pressable>
          {session && isAdmin ? (
            <Pressable
              onPress={() => {
                haptics.light();
                router.push('/admin' as never);
              }}
              hitSlop={10}
              style={({ pressed }) => [styles.settingsButton, styles.adminButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Open admin panel">
              <Ionicons name="shield-checkmark-outline" size={19} color={AfterhoursTheme.lime} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => {
              haptics.light();
              router.push('/settings' as never);
            }}
            hitSlop={10}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Open settings">
            <Ionicons name="settings-outline" size={20} color={AfterhoursTheme.textPrimary} />
          </Pressable>
          </View>
        </View>
        {isLoading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={AfterhoursTheme.lime} />
            <Text style={styles.loadingText}>Loading your profile…</Text>
          </View>
        ) : !session ? (
          <AuthPanel />
        ) : profile ? (
          <AccountPanel profile={profile} />
        ) : (
          <View style={styles.loading}>
            <Text style={styles.errorTitle}>PROFILE UNAVAILABLE</Text>
            <Text style={styles.errorText}>
              {error ?? 'Your profile could not be loaded. Please try again.'}
            </Text>
            <Text onPress={() => void refreshProfile()} style={styles.retry}>
              TRY AGAIN
            </Text>
          </View>
        )}
      </SafeAreaView>
    </GraffitiBackground>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    paddingVertical: 12,
  },
  settingsButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  adminButton: { backgroundColor: 'rgba(212,255,0,0.12)' },
  tourButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    backgroundColor: AfterhoursTheme.lime,
  },
  tourButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  pressed: { opacity: 0.7 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 26 },
  loadingText: { color: AfterhoursTheme.textSecondary, marginTop: 12, fontSize: 13 },
  errorTitle: { color: AfterhoursTheme.textPrimary, fontSize: 20, fontWeight: '900' },
  errorText: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 10 },
  retry: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '900', marginTop: 18 },
});
