# Mobile publication readiness

Publisher brand: **Batpig Studios**. The owner confirmed this is a brand/trade name, not a registered legal entity. Neither Apple Developer nor Google Play Console enrollment has been completed. No store fee has been charged. No credentials, identification or billing data belong in this repository.

## Account enrollment

Apple requires sole proprietors/trade names to enroll as individuals; the seller is the owner's legal name, not Batpig Studios. Membership is currently USD 99/year (regional prices may vary). Start at https://developer.apple.com/programs/enroll/ using the owner's Apple Account with two-factor authentication. The owner must enter legal identity information, verify identity, approve agreements and pay. If the owner wants a corporate seller name, first establish an eligible legal entity and obtain the matching D-U-N-S record; a trade name alone is insufficient.

Google Play's current account policy requires organization enrollment for health apps. Because PantriPortal includes prescription, medicine and benefit records, treat this as a publication blocker until Google confirms the classification or the owner establishes an eligible organization with a D-U-N-S number. Do not silently register a personal account to evade that requirement. Registration currently costs USD 25 once. Start at https://play.google.com/console/signup after resolving account type. Public developer contact details, legal identity, linked payments profile and verification must be provided by the owner. New personal accounts can also have closed-testing and device-verification requirements; use the requirements shown in the actual account.

Create an owner-controlled Expo account at https://expo.dev/signup for EAS cloud builds, or use local native builds. Signing into accounts, accepting legal terms, identity documents, OTPs and payment are owner steps. Browser access failed during this implementation; no registration form was submitted.

References checked November 23, 2026:

- https://developer.apple.com/help/account/membership/program-enrollment/
- https://support.google.com/googleplay/android-developer/answer/10788890?hl=en
- https://support.google.com/googleplay/android-developer/answer/13628312?hl=en
- https://support.google.com/googleplay/android-developer/answer/6112435?hl=en
- https://developer.apple.com/app-store/review/guidelines/
- https://docs.expo.dev/build/introduction/

## Required before submission

1. Complete eligible developer enrollments and owner-controlled Expo setup. Verify the proposed bundle/package identifier, sign-in and developer access. Commit the public EAS project ID; keep private signing material outside Git.
2. Complete native feature parity or explicitly approve the initial release scope described in `mobile/README.md`. Do not advertise unimplemented OCR, offline support, pharmacy pricing or browser-only administration as native features.
3. Finalize and publish an accurate privacy policy with an operational support contact and actual backup retention period. `app/mobile-privacy.html` is an explicit draft, not a final store notice. The deletion page must be public and functional. Verify the sole-household-owner retention/deletion treatment against store policy before submission; shared records and audit history are intentionally retained.
4. Complete Apple App Privacy and Google Data safety/Health apps declarations from actual behavior: account identifiers, user content/photos, household data, optional sensitive health/benefit data, diagnostics/security logs, and third-party reference searches. No ads, analytics or tracking SDK is included. Recheck each dependency's privacy manifest and the installed binary's permission inventory. Do not claim no data collection.
5. Build signed production `.ipa` and `.aab` files from a clean, tested, pushed commit. Record provenance and hashes. EAS build/submit requires account setup and valid signing; source export is not a signed native build.
6. Test on physical iPhone and Android devices: fresh registration, existing login, pending approval, restart/session expiry, sign-out, revoked session, account switching, every native workflow, permission denial/recovery, camera autofocus/barcode accuracy, background camera shutdown, keyboard/safe area, large text, screen reader, slow/offline network and duplicate checkout. Test tablet layouts and Android back behavior. Use synthetic data.
7. Test account deletion with synthetic ordinary users, including private photos and records; verify protected admin cannot be removed and another household remains intact. Ensure the web deletion page works independently of the app. Do not delete production users for QA.
8. Supply real screenshots for required device sizes, app icon review, support URL, final privacy URL, age/content rating, health declaration, category, territories, review notes and a dedicated limited synthetic review account. No real medicine data or administrator credentials in store review notes.
9. Distribute via TestFlight and Play internal/closed testing first. Resolve native crashes and reviewer feedback before requesting public release. No automatic public rollout is configured.

## Store listing draft

Name: PantriPortal

Short description: Organize your pantry, plan meals and shop with confidence.

Description: Keep household inventory, favorite recipes and shopping plans in one place. Scan product barcodes, track quantities and best-by dates, cook step by step, plan servings and confirm purchases before adding them to inventory. Private medicine, doctor and appointment records help keep everyday details close at hand. Invite your household while keeping personal records private. Internet access and a PantriPortal account are required. Medicine reference information is for organization and information, not diagnosis or treatment; verify medicines and instructions with your pharmacist or clinician.

Support contact, legal publisher, screenshots, final policy and review account: pending owner setup. Do not submit placeholders.
