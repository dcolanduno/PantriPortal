# PantriPortal for iOS and Android

Native React Native/Expo application for the existing PantriPortal service, branded Batpig Studios. This is a native UI, not an embedded website. The Python backend remains the source of truth for household and personal data. The website remains available.

## Development

Use Node 22.13 or newer, npm, and this repository (the mobile app shares the checked GS1 parser with `app/`). From `mobile/`:

```sh
npm ci
npm run check
npx expo start
```

Use a development build on a real device for camera, photo permissions, credential storage and background behavior. `npx expo run:android` requires Java/Android SDK; `npx expo run:ios` requires macOS/Xcode. Generated platform projects are reproducible outputs of the Expo configuration and are excluded from Git.

The production API is fixed to `https://www.pantriportal.com`. The matching backend release must be deployed before native sign-in works. Production credentials and data are never copied into the project. Tests use synthetic accounts in isolated databases. No account tokens or patient details go into build configuration.

## Implemented native workflows

- Register/login, pending household approval, SecureStore session restore, sign-out with server revocation, authenticated images, CSRF and session expiry.
- Dashboard, Kitchen/Home inventory, search, add/edit/remove, quantities, best-by dates, native barcode camera and selected photo/camera upload.
- Personal/household recipes, public URL import, creation/editing with verified ingredients, step-by-step cooking and dated meal plans with servings.
- Multiple shopping lists, product search, needs from plans, basket amount review and explicit repeat-safe purchase confirmation.
- Private medicine, doctor and zoned appointment records, reference search, official product label reading, GS1 medicine package scanning with review, archival, phone/maps, private benefit cards and saved quote viewing.
- Household approval, invite code, storage locations, recipe preferences and password-confirmed account deletion in app and browser.

Administration/backup/role management remains on the secure website. Prescription photo OCR, advanced pharmacy comparison, local image generation, recipe export-file import, per-step photo editing and all browser-only administration flows have not yet been ported into native screens. No offline mutation queue, background sync, push notifications, widgets or biometric unlock is claimed. Network errors preserve server data and request explicit retry. Camera/medical matching still requires physical-device accuracy verification.

## Build and submit

See [store readiness](../docs/MOBILE_STORES.md). `eas.json` defines an internal APK, internal development builds, and production Android App Bundle/iOS archive builds. Package identifiers are proposed as `com.batpigstudios.pantriportal`; verify availability before first registration because store identifiers are effectively permanent.

Once the owner has an Expo account and completed the required store enrollments:

```sh
npx eas-cli login
npx eas-cli init
npx eas-cli build:configure
npx eas-cli build --platform all --profile production
npx eas-cli submit --platform ios --profile production
npx eas-cli submit --platform android --profile production
```

Commit the resulting public Expo project ID before building. Signing credentials belong in the owner's secure account, never Git. Google submission defaults to an internal draft. Uploading is separate from store review/release. Record the exact pushed commit, EAS build ID, bundle version, artifact SHA-256 and distribution status for each build. No signed binary or store submission exists yet.
