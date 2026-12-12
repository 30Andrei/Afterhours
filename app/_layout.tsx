import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import { AppIntro } from '@/components/AppIntro';
import { ImageViewerProvider } from '@/components/ImageViewer';
import { FriendsGoingProvider } from '@/components/social/FriendsGoing';
import { AuthProvider } from '@/lib/auth-context';
import { TutorialProvider } from '@/lib/tutorial';
import { loadHapticsPreference } from '@/lib/haptics';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  // Expo Router uses Error Boundaries to catch errors in the navigation tree.
  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) {
    return null;
  }

  // The native splash stays up until the intro overlay (same logo, same spot) is on screen,
  // then the intro scales the logo up and fades it out over the app.
  return (
    <View style={{ flex: 1, backgroundColor: '#0A0A0A' }}>
      <RootLayoutNav />
      <AppIntro onReady={() => void SplashScreen.hideAsync()} />
    </View>
  );
}

function RootLayoutNav() {
  useEffect(() => {
    void loadHapticsPreference();
  }, []);

  return (
    <AuthProvider>
      <ThemeProvider value={DarkTheme}>
        <ImageViewerProvider>
        <FriendsGoingProvider>
        <TutorialProvider>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#0A0A0A' } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="event/[id]" />
          <Stack.Screen name="event-analytics/[id]" />
          <Stack.Screen name="notifications" />
          {/* Fade in so the search bar's own grow-in animation is the star of the transition */}
          <Stack.Screen name="search" options={{ animation: 'fade', animationDuration: 200 }} />
          <Stack.Screen name="settings" />
          <Stack.Screen name="follows/[id]" />
          <Stack.Screen name="admin" />
          <Stack.Screen name="modal" options={{ presentation: 'modal', headerShown: true }} />
        </Stack>
        </TutorialProvider>
        </FriendsGoingProvider>
        </ImageViewerProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
