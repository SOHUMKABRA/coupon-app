/**
 * Config plugin for the local `offer-capture` native module.
 *
 * - Declares <queries> for every merchant app in the catalog, so the app can detect which of
 *   them are installed (Android 11+ package visibility) without QUERY_ALL_PACKAGES.
 * - Adds READ_SMS only when `enableSms` is true (sideloaded APK). Google Play restricts that
 *   permission, so the Play Store build turns it off and blocks it explicitly.
 */
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');
const path = require('path');

const SMS_PERMISSIONS = ['android.permission.READ_SMS'];

function catalogPackages() {
  const merchants = require(path.join(__dirname, '..', 'src', 'core', 'catalog', 'data', 'merchants.json'));
  return [...new Set(merchants.flatMap((m) => m.packages))].sort();
}

const withOfferCapture = (config, { enableSms = false } = {}) => {
  config = enableSms
    ? AndroidConfig.Permissions.withPermissions(config, SMS_PERMISSIONS)
    : AndroidConfig.Permissions.withBlockedPermissions(config, SMS_PERMISSIONS);

  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const packages = catalogPackages();

    manifest.queries = manifest.queries ?? [];
    let query = manifest.queries[0];
    if (!query) {
      query = {};
      manifest.queries.push(query);
    }
    query.package = query.package ?? [];
    const existing = new Set(query.package.map((p) => p.$['android:name']));
    for (const name of packages) {
      if (!existing.has(name)) query.package.push({ $: { 'android:name': name } });
    }
    return cfg;
  });
};

module.exports = withOfferCapture;
