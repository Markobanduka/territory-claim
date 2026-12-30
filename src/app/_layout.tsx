import { ClerkProvider } from '@clerk/expo';
import { resourceCache } from '@clerk/expo/resource-cache';
import { tokenCache } from '@clerk/expo/token-cache';
import { BagelFatOne_400Regular } from '@expo-google-fonts/bagel-fat-one/400Regular';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { SessionProvider, useSession } from '@/features/auth/session';
import { useDarkMode, usePalette } from '@/features/settings/darkMode';
import { fonts } from '@/theme';

SplashScreen.preventAutoHideAsync();

const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
if (!publishableKey) {
  throw new Error('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is missing. Copy .env.example to .env.local and add it.');
}

export default function RootLayout() {
  const dark = useDarkMode();
  return (
    <ClerkProvider
      publishableKey={publishableKey!}
      tokenCache={tokenCache}
      // Restores a signed-in player with no signal. Backed by the device keychain, so native only.
      __experimental_resourceCache={Platform.OS === 'web' ? undefined : resourceCache}>
      <SessionProvider>
        <Navigator />
        <StatusBar style={dark ? 'light' : 'dark'} />
      </SessionProvider>
    </ClerkProvider>
  );
}

function Navigator() {
  const { status } = useSession();
  const { panel } = usePalette();
  const [fontLoaded, fontError] = useFonts({ [fonts.display]: BagelFatOne_400Regular });
  const ready = status !== 'loading' && (fontLoaded || !!fontError);
  const playing = status === 'signedIn' || status === 'guest';

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: panel } }}>
      <Stack.Protected guard={playing}>
        <Stack.Screen name="index" />
      </Stack.Protected>
      <Stack.Protected guard={!playing}>
        <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}
