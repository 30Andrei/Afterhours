import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GraffitiBackground } from '@/components/home/GraffitiBackground';
import { AccountPanel } from '@/components/profile/AccountPanel';
import { AuthPanel } from '@/components/profile/AuthPanel';
import { AfterhoursTheme } from '@/constants/Colors';
import { useAuth } from '@/lib/auth-context';
import { LogoHeader } from '@/components/LogoHeader';

export default function ProfileTabScreen() {
  const { session, profile, isLoading, error, refreshProfile } = useAuth();

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={{marginHorizontal: 20, paddingVertical: 12}}>
          <LogoHeader/>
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
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 26 },
  loadingText: { color: AfterhoursTheme.textSecondary, marginTop: 12, fontSize: 13 },
  errorTitle: { color: AfterhoursTheme.textPrimary, fontSize: 20, fontWeight: '900' },
  errorText: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 10 },
  retry: { color: AfterhoursTheme.lime, fontSize: 12, fontWeight: '900', marginTop: 18 },
});
