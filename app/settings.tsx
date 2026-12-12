import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { AfterhoursTheme } from '@/constants/Colors'
import { haptics, setHapticsEnabled, useHapticsEnabled } from '@/lib/haptics'
import { useTutorial } from '@/lib/tutorial'

export default function SettingsScreen() {
  const hapticsEnabled = useHapticsEnabled()
  const { available: tourAvailable, start: startTour } = useTutorial()
  const [saveError, setSaveError] = useState<string | null>(null)

  const handleBack = () => {
    haptics.light()
    if (router.canGoBack()) router.back()
    else router.replace('/(tabs)/profile')
  }

  const handleToggleHaptics = async (next: boolean) => {
    setSaveError(null)
    try {
      await setHapticsEnabled(next)
      // Confirm the switch with a buzz only when it is turned on
      if (next) haptics.success()
    } catch (caught) {
      console.error('[SettingsScreen] Could not save the haptics setting:', caught)
      setSaveError('Your choice applies now, but could not be saved for next time.')
    }
  }

  const handleReplayTour = () => {
    haptics.medium()
    // The tour's first step navigates back to Home, which closes Settings.
    startTour()
  }

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back">
            <Feather name="arrow-left" size={24} color={AfterhoursTheme.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>SETTINGS</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.sectionLabel}>FEEDBACK</Text>
          <View style={styles.group}>
            <View style={styles.row}>
              <Pressable
                onPress={() => void handleToggleHaptics(!hapticsEnabled)}
                accessibilityRole="switch"
                accessibilityState={{ checked: hapticsEnabled }}
                accessibilityLabel="Haptic feedback"
                style={({ pressed }) => [styles.rowMain, pressed && styles.rowPressed]}>
                <View style={styles.rowIcon}>
                  <Feather name="smartphone" size={18} color={AfterhoursTheme.lime} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowTitle}>Haptic feedback</Text>
                  <Text style={styles.rowHint}>
                    Vibrations when you switch tabs, hype events, say you’re going and more.
                  </Text>
                </View>
              </Pressable>
              <Switch
                value={hapticsEnabled}
                onValueChange={(next) => void handleToggleHaptics(next)}
                trackColor={{ false: '#3A3A3D', true: AfterhoursTheme.lime }}
                thumbColor={hapticsEnabled ? AfterhoursTheme.textDark : '#E5E5E5'}
                ios_backgroundColor="#3A3A3D"
                accessibilityLabel="Haptic feedback"
              />
            </View>
          </View>
          {saveError ? <Text style={styles.error}>{saveError}</Text> : null}

          {tourAvailable ? (
            <>
              <Text style={[styles.sectionLabel, styles.sectionSpacing]}>HELP</Text>
              <View style={styles.group}>
                <Pressable
                  onPress={handleReplayTour}
                  accessibilityRole="button"
                  accessibilityLabel="Replay the app tour"
                  style={({ pressed }) => [styles.rowMain, styles.rowFull, pressed && styles.rowPressed]}>
                  <View style={styles.rowIcon}>
                    <Feather name="compass" size={18} color={AfterhoursTheme.lime} />
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowTitle}>Replay the app tour</Text>
                    <Text style={styles.rowHint}>
                      A quick walk through the tabs and features that matter most.
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={AfterhoursTheme.textSecondary} />
                </Pressable>
              </View>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  headerTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  headerSpacer: { width: 24 },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 30 },
  sectionLabel: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 8,
    marginLeft: 4,
  },
  group: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.92)',
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 14 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, paddingRight: 0 },
  rowFull: { paddingRight: 14 },
  rowPressed: { opacity: 0.7 },
  sectionSpacing: { marginTop: 24 },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212, 255, 0, 0.1)',
  },
  rowText: { flex: 1, gap: 3 },
  rowTitle: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  rowHint: { color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 16 },
  error: { color: '#FF8888', fontSize: 12, lineHeight: 17, marginTop: 10, marginLeft: 4 },
})
