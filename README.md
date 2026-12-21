# CouponVault (working name)

An Android app that gathers every coupon, offer and card discount a user has in one place, and answers
"I want to buy X — where should I buy it, and which coupon and card should I use?"

Target: India, Android only. Shared first as an APK, then published on Google Play.

## What it does

| Feature | How |
|---|---|
| Collect offers automatically | Reads **offer notifications** from the user's apps and, in the APK build, **promotional SMS** from business senders. Each message is parsed for the code, discount, cap, minimum order, expiry, merchant and any bank/card offer. |
| Add offers manually | Paste a message, pick a **screenshot** (read on the device with ML Kit), **Share → CouponVault** from any app, or type the details. |
| Gmail import (optional) | "Connect Gmail" in Settings imports offers from promotional email, read on the phone straight from Google (setup below). |
| Guided setup | Settings → "Get offers from these apps" lists the user's installed merchant apps with one-tap links to each app's notification switch and when its last offer arrived. |
| Expiry reminders | Local notifications the evening before and the morning an offer expires. No push service; scheduled on the phone. |
| Detect installed apps | Recognises 53 Indian shopping, food, grocery, travel, health and payment apps out of the box; their links open straight in the app. |
| Live catalog — no rebuild | The app checks `catalog/catalog.json` (served from this repo on GitHub) once a day. Adding a merchant, bank or public offer there reaches every phone without a new APK: edit the data files, run `node scripts/export-catalog.js` in `mobile/`, push. |
| My cards | User picks bank, card variant, type (credit/debit) and network. **No card number, CVV or expiry is ever stored.** |
| Find deals | Search a product ("sunglasses") → matching categories → stores that sell it → the user's coupons there + offers on the user's cards → estimated saving (coupon first, then card offer) → "Copy code & shop" opens the store's search page in its app or the browser. |
| Privacy | Everything is stored in an on-device SQLite database. No account, no server, no cloud backup. OTPs, personal chats and SMS from people are never read. |

## Can the app read other apps' coupons directly?

No. Android sandboxes each app's data and there are no public APIs for a user's personal coupons. The app
therefore uses the channels Android allows:

- **Notification access** (user grants it in system settings): sees offers as they arrive. Works on Play.
- **READ_SMS** (APK build only): Google Play restricts this permission to default SMS apps and a few exceptions,
  so the Play build removes it. SMS offers are still caught through the SMS app's notifications.
- **Share / paste / screenshot**: works everywhere, no special permission.
- **Gmail import** (optional, user signs in): promotional emails are fetched from Google's API straight to the phone.
- **Catalog** (merchants, categories, banks, public card offers): bundled JSON that can be refreshed from a URL
  (`EXPO_PUBLIC_CATALOG_URL`). Apart from optional Gmail, this is the only network call the app makes, and it carries no user data.

## Project layout

```
mobile/
  app.config.ts               Expo config; APP_VARIANT=sideload (APK, reads SMS) | play (no SMS)
  eas.json                    EAS build profiles: "apk" and "play"
  plugins/with-offer-capture.js   Adds <queries> for catalog apps; adds or blocks READ_SMS
  modules/offer-capture/      Local native module (Kotlin)
    OfferNotificationListener.kt  Notification listener → bounded on-device queue
    OfferCaptureModule.kt         Installed apps, SMS inbox, ML Kit OCR, open link in app
    OfferFilter.kt                Privacy gate: offer keywords only, no OTPs, no chats or people
  src/core/                   Pure TypeScript, unit-tested
    parser/offer-parser.ts    Text → coupon and/or card offer
    parser/dates.ts           Indian date formats and relative expiries
    search/search.ts          Product → categories → merchants → ranked offers
    catalog/data/*.json       Merchants (package names, search URLs), categories, banks, demo card offers
  src/db/                     SQLite schema (versioned migrations) and queries
  src/services/               Capture sync, opening merchants, catalog updates
  src/state/app-data.tsx      App-wide state; syncs whenever the app comes to the foreground
  src/app/                    Screens (Expo Router): Offers, Find deals, My cards, Settings, Add offer, Add card, Offer details
```

Stack: Expo SDK 58 (React Native 0.88, TypeScript), Expo Router, expo-sqlite, a local Expo module in Kotlin,
Google ML Kit text recognition.

## Develop

```bash
cd mobile
npm install
npm test              # parser, dates and search tests
npm run typecheck
npm run lint
```

The app uses a custom native module, so it does **not** run in Expo Go. Use one of:

```bash
# Local build onto a connected phone or emulator (needs JDK 17 + Android SDK)
npx expo run:android

# Cloud build, no Android SDK needed (needs a free Expo account). Run these inside mobile/.
# First time only: link the project, then paste the printed id into easProjectId in app.config.ts
npx eas-cli@latest init
npx eas-cli@latest build -p android --profile apk    # installable APK, reads SMS
npx eas-cli@latest build -p android --profile play   # Play Store bundle, no SMS permission
```

## Gmail import (optional)

The Settings tab has a "Connect Gmail" option that imports offers from promotional email. The phone talks
directly to Google's Gmail API with the user's own sign-in; mail never passes through any other server.
The build needs a free Google OAuth client id, or the option stays hidden. (If anything in the Gmail card
fails, the card shows "Gmail is unavailable" and the rest of the app keeps working.)

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project (e.g. "CouponVault").
2. **APIs & Services → Library**: search **Gmail API** → **Enable**.
3. **Google Auth Platform** (older UI: *OAuth consent screen*) → **Get started**: app name CouponVault,
   your support email, audience **External**, contact email → Create.
4. **Audience → Test users → Add users**: add every Gmail address that will use Gmail import (up to 100).
   Keep the publishing status on **Testing**. A public release later requires Google's verification of this scope.
5. **Data Access → Add or remove scopes**: add `.../auth/gmail.readonly` (plus `openid` and `email`) → Save.
6. **Clients → Create client → Android**:
   - Package name: `com.couponvault.app` (keep in step with `app.config.ts`).
   - SHA-1 certificate fingerprint of the EAS signing key:
     `8D:DF:3D:4D:50:47:24:D1:FF:3E:18:19:4B:D9:66:A9:47:07:4D:B6`
     (re-check any time with `npx eas-cli@latest credentials -p android` in `mobile/`).
   - After creating it, open the client → **Advanced settings** → tick **Enable custom URI scheme** → Save.
     Without this Google rejects the sign-in with "invalid_request".
7. Copy the **Client ID** (ends in `.apps.googleusercontent.com`). In `mobile/eas.json`, add
   `"EXPO_PUBLIC_GOOGLE_CLIENT_ID": "<client id>"` to the `env` of both the `apk` and `play` profiles, then rebuild.

When signing in, Google shows "Google hasn't verified this app" while the project is in Testing:
tap **Continue**. Only the test users from step 4 can sign in.

## Before the Play Store release

- Change the placeholder application id `com.couponvault.app` and the app name in `app.config.ts`.
  The id can't change after the first upload.
- Fill in Play's Data safety form (all data stays on the device), and declare the notification-listener use.
- Turn the demo card offers off for release. They are off by default in release builds and always labelled "Demo".
- Add a privacy policy URL.

## Known limits / next steps

- **Card offers, fully automated:** today they come from the user's own bank SMS and notifications.
  For offers the user hasn't received, the next piece is a small scheduled job that collects public bank and
  card offers and publishes the catalog JSON the app already knows how to download.
- Gmail import is built (see above) but for a public release Google must verify the restricted
  `gmail.readonly` scope, which includes an annual security assessment. Until then it works in Testing mode.
- WhatsApp Business offers: personal messengers are excluded today for privacy; an opt-in per brand could come later.
- Ads (planned for revenue): keep any ad SDK away from the offer data, and update the Data safety form.
