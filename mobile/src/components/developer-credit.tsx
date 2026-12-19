import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

const LOGO = require('@/assets/images/developer-logo.png');
const LOGO_LIGHT = require('@/assets/images/developer-logo-light.png');
/** Width / height of the cropped wordmark (600 x 164). */
const LOGO_RATIO = 600 / 164;

/** "Developed by ASIAN" footer with the app version. Picks the logo colour for light/dark mode. */
export function DeveloperCredit() {
  const scheme = useColorScheme();
  const version = Constants.expoConfig?.version;
  return (
    <View style={styles.wrap} accessible accessibilityLabel="Developed by ASIAN">
      <ThemedText type="caption" themeColor="textSecondary" style={styles.label}>
        DEVELOPED BY
      </ThemedText>
      <Image source={scheme === 'dark' ? LOGO_LIGHT : LOGO} style={styles.logo} contentFit="contain" />
      {version ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {`CouponVault · v${version}`}
        </ThemedText>
      ) : null}
    </View>
  );
}

const LOGO_HEIGHT = 26;

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.four, paddingBottom: Spacing.three },
  label: { letterSpacing: 1.5, fontSize: 11 },
  logo: { height: LOGO_HEIGHT, width: LOGO_HEIGHT * LOGO_RATIO },
});
