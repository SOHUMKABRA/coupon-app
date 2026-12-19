/**
 * Adds a "Developed by" branding image to the bottom of the Android launch screen
 * (Android 12+ `windowSplashScreenBrandingImage`; older versions simply don't show it).
 *
 * The image is a 200x80 dp box per Android's guidelines; the source PNG is 800x320 px,
 * so it is placed in drawable-xxxhdpi (4x) and scaled down for other screens.
 */
const { withAndroidStyles, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const DRAWABLE = 'splash_branding';

const withSplashBranding = (config, { image }) => {
  if (!image) throw new Error('with-splash-branding: `image` is required');

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const src = path.resolve(cfg.modRequest.projectRoot, image);
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'drawable-xxxhdpi');
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(src, path.join(dir, `${DRAWABLE}.png`));
      return cfg;
    },
  ]);

  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults.resources.style ?? [];
    const splash = styles.find((s) => s.$.name === 'Theme.App.SplashScreen');
    if (!splash) {
      // expo-splash-screen creates this style; without it there is nothing to brand.
      console.warn('with-splash-branding: Theme.App.SplashScreen not found; skipping branding image');
      return cfg;
    }
    splash.item = (splash.item ?? []).filter((i) => i.$.name !== 'android:windowSplashScreenBrandingImage');
    splash.item.push({ $: { name: 'android:windowSplashScreenBrandingImage' }, _: `@drawable/${DRAWABLE}` });
    return cfg;
  });
};

module.exports = withSplashBranding;
