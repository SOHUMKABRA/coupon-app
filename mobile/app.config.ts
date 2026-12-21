import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Two Android build flavours from one codebase:
 *   APP_VARIANT=sideload (default) → APK shared directly; reads promotional SMS.
 *   APP_VARIANT=play               → Google Play build; READ_SMS removed (Play policy).
 *                                     SMS offers still arrive through notification capture.
 */
const variant = process.env.APP_VARIANT === 'play' ? 'play' : 'sideload';
const smsEnabled = variant === 'sideload';

/**
 * EAS (cloud build) project id. `eas init` prints it but can't write to a dynamic config,
 * so paste it here once. It is an identifier, not a secret.
 */
const easProjectId = '48ee6034-57eb-487d-8e7a-121b8ac85ad5';

/** Placeholder application id: change it before the first Play Store upload (it can't change later). */
const androidPackage = 'com.couponvault.app';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'CouponVault',
  slug: 'coupon-vault',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  // Second scheme = the package name: Google sign-in (Gmail) returns to `<package>:/oauthredirect`.
  scheme: ['couponvault', androidPackage],
  userInterfaceStyle: 'automatic',
  platforms: ['android'],
  android: {
    package: androidPackage,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#EEE9FF',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // The app keeps all user data on the device; no Android auto-backup to the cloud.
    allowBackup: false,
    // Not needed by the app; added by default templates and questioned in Play review.
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW'],
  },
  plugins: [
    'expo-router',
    // "Developed by ASIAN" at the bottom of the launch screen (Android 12+).
    // Must be listed BEFORE expo-splash-screen: mods run in reverse order, so this then
    // runs after the splash plugin has written its style and can add to it.
    ['./plugins/with-splash-branding', { image: './assets/images/splash-branding.png' }],
    ['expo-splash-screen', { backgroundColor: '#5B3DF5', image: './assets/images/splash-icon.png', imageWidth: 76 }],
    'expo-sqlite',
    ['expo-image-picker', { cameraPermission: false, microphonePermission: false }],
    ['./plugins/with-offer-capture', { enableSms: smsEnabled }],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    variant,
    smsEnabled,
    /** Optional URL of a newer catalog JSON (merchants, categories, banks, card offers). */
    // Left out when unset: Expo serialises null as {}, which would look like a configured URL.
    ...(process.env.EXPO_PUBLIC_CATALOG_URL ? { catalogUrl: process.env.EXPO_PUBLIC_CATALOG_URL } : {}),
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
});
