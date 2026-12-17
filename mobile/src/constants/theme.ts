import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#14121F',
    textSecondary: '#6B6880',
    background: '#F7F6FB',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#ECE9F7',
    border: '#E6E3F0',
    primary: '#5B3DF5',
    primarySoft: '#EEE9FF',
    onPrimary: '#FFFFFF',
    success: '#13915F',
    successSoft: '#E3F6EE',
    warning: '#A86200',
    warningSoft: '#FFF3DC',
    danger: '#D93B3B',
    dangerSoft: '#FDE8E8',
  },
  dark: {
    text: '#F4F3FA',
    textSecondary: '#A9A6BD',
    background: '#0E0D14',
    backgroundElement: '#1A1924',
    backgroundSelected: '#262433',
    border: '#2B2938',
    primary: '#8B74FF',
    primarySoft: '#2A2350',
    onPrimary: '#FFFFFF',
    success: '#3CCB8E',
    successSoft: '#12301F',
    warning: '#F0B450',
    warningSoft: '#3A2C12',
    danger: '#FF6B6B',
    dangerSoft: '#3A1717',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Theme = { [K in ThemeColor]: string };

export const Fonts = Platform.select({
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Space reserved at the bottom of tab screens for the native tab bar. */
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
