import * as Notifications from 'expo-notifications';
// Direct path import: the lint namespace check can't see re-exports of `export *` chains.
import { AndroidImportance } from 'expo-notifications/build/NotificationChannelManager.types';
import { Platform } from 'react-native';

import { planExpiryReminders } from '@/core/reminders';
import type { Coupon } from '@/core/types';

/**
 * Local "offers are expiring" notifications. Everything is scheduled on the phone;
 * there is no push service and nothing leaves the device.
 */
const CHANNEL_ID = 'expiry-reminders';
let channelReady = false;

async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Expiry reminders',
    importance: AndroidImportance.DEFAULT,
  });
  channelReady = true;
}

/** Asks for Android 13+ notification permission when needed. True when notifications may be shown. */
export async function ensureReminderPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Replaces all scheduled reminders with ones matching the current coupons.
 * Called whenever the coupon list changes; cheap because plans are capped.
 */
export async function rescheduleExpiryReminders(coupons: Coupon[], enabled: boolean): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!enabled) return;
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await ensureChannel();
    for (const plan of planExpiryReminders(coupons, Date.now())) {
      await Notifications.scheduleNotificationAsync({
        identifier: plan.id,
        content: { title: plan.title, body: plan.body },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: plan.fireAt, channelId: CHANNEL_ID },
      });
    }
  } catch (e) {
    console.warn('Could not schedule expiry reminders', e);
  }
}
