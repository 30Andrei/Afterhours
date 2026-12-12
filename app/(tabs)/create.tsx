import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { EventCreatePanel } from '@/components/events/EventCreatePanel'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { LogoHeader } from '@/components/LogoHeader'

export default function CreateEventScreen() {
  const { isBusiness } = useAuth()

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={{marginHorizontal: 20, paddingVertical: 12}}>
          <LogoHeader/>
        </View>
        <View style={styles.container}>
          {isBusiness ? (
            <View style={styles.businessNotice}>
              <View style={styles.iconCircle}>
                <Feather name="briefcase" size={24} color={AfterhoursTheme.textDark} />
              </View>
              <Text style={styles.title}>CONT DE BUSINESS</Text>
              <Text style={styles.subtitle}>
                Propunerea de evenimente noi este destinată userilor normali. Din Dashboard poți
                prelua evenimentele care au trecut pragul de voturi în orașele tale.
              </Text>
              <Pressable
                onPress={() => router.replace('/(tabs)/business' as never)}
                style={styles.button}>
                <Text style={styles.buttonText}>MERGI LA DASHBOARD</Text>
              </Pressable>
            </View>
          ) : (
            <EventCreatePanel />
          )}
        </View>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1 },
  businessNotice: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 26,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 20, fontWeight: '900' },
  subtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  button: {
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 11,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  buttonText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
})
