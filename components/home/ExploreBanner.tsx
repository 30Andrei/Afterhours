import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import { ButonPrimary } from '../ButonPrimary';
import { useAuth } from '@/lib/auth-context';

interface ExploreBannerProps {
  onExplorePress: () => void;
}

/**
 * Explore section below the hero carousel.
 * Tall photo card, text anchored to the bottom over a dark fade, one lime action.
 */
export function ExploreBanner({ onExplorePress }: ExploreBannerProps) {
  // 1. Apelăm useAuth() ÎN INTERIORUL componentei
  const { isBusiness } = useAuth();

  // 2. Returnăm null (nu "") dacă este cont de tip business
  if (isBusiness) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View
        style={styles.bannerCard}
        accessibilityRole="button"
        accessibilityLabel="Find your vibe tonight, explore events">
        <Image
          source={require('@/assets/images/club1.jpg')}
          style={styles.bannerImage}
          resizeMode="cover"
        />

        {/* Darkens the left side (where the text sits) and fades to black at the bottom */}
        <LinearGradient
          colors={['rgba(10, 10, 10, 0.78)', 'rgba(10, 10, 10, 0.25)', 'rgba(10, 10, 10, 0)']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(10, 10, 10, 0)', 'rgba(10, 10, 10, 0.55)', 'rgba(10, 10, 10, 0.95)']}
          locations={[0.15, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.bannerContent}>
          <View style={styles.textColumn}>
            <Text style={styles.bannerTitle}>FIND YOUR{'\n'}VIBE TONIGHT</Text>
            <Text style={styles.bannerSubtitle}>Lights low. Volume up.</Text>
          </View>

          <ButonPrimary onPress={onExplorePress}>
            <Text style={styles.ctaText}>EXPLORE</Text>
            <Feather name="arrow-up-right" size={16} color={AfterhoursTheme.textDark} />
          </ButonPrimary>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  bannerCard: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.18)',
    minHeight: 220,
    justifyContent: 'flex-end',
    backgroundColor: AfterhoursTheme.surface,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  bannerImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  chip: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(10, 10, 10, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: AfterhoursTheme.lime,
  },
  chipText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  bannerContent: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingBottom: 18,
    paddingTop: 56,
  },
  textColumn: {
    flex: 1,
  },
  bannerTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '900',
    letterSpacing: -0.6,
    textTransform: 'uppercase',
  },
  bannerSubtitle: {
    color: '#D1D5DB',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 8,
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: {
    color: AfterhoursTheme.textDark,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
}); 