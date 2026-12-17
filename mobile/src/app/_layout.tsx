import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { migrate } from '@/db/schema';
import { useTheme } from '@/hooks/use-theme';
import { AppDataProvider, useAppData } from '@/state/app-data';

SplashScreen.preventAutoHideAsync();

function HideSplashWhenReady() {
  const { ready } = useAppData();
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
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
            <Stack.Screen name="coupon/[id]" options={{ title: 'Offer details' }} />
          </Stack>
        </AppDataProvider>
      </SQLiteProvider>
    </ThemeProvider>
  );
}
