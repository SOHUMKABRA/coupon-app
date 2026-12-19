import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { migrate } from '@/db/schema';
import { useShareIntent } from '@/hooks/use-share-intent';
import { useTheme } from '@/hooks/use-theme';
import { nativeCaptureAvailable } from '@/services/capture';
import { AppDataProvider, useAppData } from '@/state/app-data';

SplashScreen.preventAutoHideAsync();

// Show expiry reminders as a banner even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

function HideSplashWhenReady() {
  const { ready } = useAppData();
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  return null;
}

function ShareIntentHandler() {
  const { ready } = useAppData();
  // Wait for `ready` so navigation exists before we push the Add screen.
  useShareIntent(ready && nativeCaptureAvailable);
  return null;
}

export default function RootLayout() {
  const scheme = useColorScheme();
  const theme = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, primary: theme.primary, background: theme.background, card: theme.background, text: theme.text, border: theme.border },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <SQLiteProvider
        databaseName="couponvault.db"
        onInit={migrate}
        onError={(e) => {
          console.error('Database failed to open', e);
          void SplashScreen.hideAsync();
        }}>
        <AppDataProvider>
          <HideSplashWhenReady />
          <ShareIntentHandler />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: theme.background },
              headerTintColor: theme.text,
              headerShadowVisible: false,
              contentStyle: { backgroundColor: theme.background },
            }}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="add-coupon" options={{ title: 'Add an offer', presentation: 'modal' }} />
            <Stack.Screen name="add-card" options={{ title: 'Add a card', presentation: 'modal' }} />
            <Stack.Screen name="setup-apps" options={{ title: 'Get offers from your apps' }} />
            <Stack.Screen name="coupon/[id]" options={{ title: 'Offer details' }} />
          </Stack>
        </AppDataProvider>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
