import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';

/**
 * Renders the muted street/graffiti pattern behind screens without stealing focus
 * from foreground cards and buttons.
 */
export function GraffitiBackground({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.root}>
      <Image
        source={require('@/assets/images/graffiti-bg.jpg')}
        style={styles.patternImage}
        resizeMode="cover"
        accessible={false}
      />
      {/* Dark vignette keeps the graffiti texture subtle ("în surdină") */}
      <LinearGradient
        colors={['rgba(10, 10, 10, 0.88)', 'rgba(10, 10, 10, 0.58)', 'rgba(10, 10, 10, 0.94)']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: AfterhoursTheme.bg,
  },
  patternImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.14,
  },
  content: {
    flex: 1,
  },
});
