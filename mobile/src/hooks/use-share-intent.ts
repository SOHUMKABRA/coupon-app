import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { consumeSharedContent } from '@/services/capture';

/**
 * When something was sent to the app through Android's Share menu
 * (ShareActivity stores it and opens the app), route it to the Add screen.
 * Checked on start and whenever the app comes back to the foreground.
 */
export function useShareIntent(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      const shared = consumeSharedContent();
      if (!shared) return;
      const text = [shared.title, shared.text].filter(Boolean).join('\n');
      if (!text && !shared.imageUri) return;
      router.push({ pathname: '/add-coupon', params: { sharedText: text, sharedImage: shared.imageUri ?? '' } });
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, [enabled]);
}
