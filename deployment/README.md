# Deployment and recovery

GitHub publication does not deploy this application. No deployment credentials, private keys, production databases, household photos or live environment files are included. Configuration examples need review; they are not an installer.

## Source of truth

All development and live application code must come from the GitHub repository. Commit, test and push changes before deployment. Build the release with `python tools/package_release.py --ref HEAD --output work/releases/pantriportal.zip`. The packager requires a clean checkout and a commit reachable from `origin/main`, and reads application files directly from that commit. It flattens `app/` into the deployed layout and includes `release-source.json` with the full commit and per-file hashes plus `RELEASE-SHA256SUMS`. Model weights and private data remain separately managed.

Upload and extract the artifact into a fresh release directory, retain the existing verified models, and follow the activation checks below. Run `sha256sum --check RELEASE-SHA256SUMS` in that release. Verify the active release's `release-source.json` commit against GitHub and the tested development commit. A static follow-up must be committed and packaged through the same process. Never treat a GitHub push alone as evidence that the live site changed.

## Existing installation

The existing site is https://www.pantriportal.com/. Releases are under `/opt/pantry-portal/releases/`; `/opt/pantry-portal/current` selects static files. Private runtime data is `/var/lib/pantry-portal`, shared generator models are `/opt/pantry-portal/image-models`, and loopback application/transfer ports are 8767/8766. Existing service names are `pantry-app`, `pantry-transfer` and `nginx`.

At source-import time the application is 0.10.0 and the active static release is `/opt/pantry-portal/releases/20261020T174843Z-0.10-kitchen-nav`. Earlier releases and backups remain private on the host. Old local deployment scripts contain historical release assumptions and are deliberately not presented as reusable tools.

## Prepare and activate

1. Clone the repository and run its tests. Keep private runtime directories outside the checkout.
2. Create a fresh release directory containing the **contents** of `app/` directly, with `server.py` at the release root. The source repository retains `app/` for development.
3. Install `app/requirements.txt` into a reviewed runtime. Add AI dependencies and verified weights if generation is needed. Reuse compatible existing production runtimes and models.
4. Restore browser recognition files with `tools/setup_recognition_model.py` and place its generated model directory under the release's `models/`. Include Python modules, static assets, vendor scripts, branding, migration scripts, manifests, `builtin-recipes.json`, `error_catalog.json` and the administrator Word guide.
5. Generate and check release hashes. Use an existing SSH identity and pinned known-host verification; never put keys into Git or terminal output.
6. During a maintenance window, record the current symlink and proxy configuration, stop the application, back up database/media/audit verification material privately, and validate the archive. Snapshot hashes/counts of existing records. Initialize additive schemas against the same private data and compare existing records.
7. Atomically select the new release. Review/test Nginx before reload and restart the application. Verify HTTPS health, authentication, protected assets, services, image readiness and audit signatures. Keep previous code/configuration and verified private backups available.

The Nginx example covers the canonical HTTPS origin and HTTP redirect. Existing alternate-domain/IP migration routes need their own reviewed configuration; do not replace the live configuration wholesale with this example. Provision TLS certificates privately. Systemd examples use a dedicated account and `/opt/pantry-portal/venv`; adjust for the verified target and give that account appropriate private data/cache access. Never enable `PANTRY_DEV` in production. A different public origin also requires review of `ORIGINS` and migration rules in Python.

## Administrator and rollback

The existing production `dcolanduno` account is pinned by immutable ID in private configuration. Preserve its access and deletion protections. The name is reserved from public signup; a fresh installation does not gain a privileged owner by submitting that name. Use the private one-time setup flow for an initial administrator. Owner provisioning/recovery requires private host administration and verification of the real owner's existing identity.

Review data compatibility before rolling code back. An older release may ignore new permission, recipe or purchase semantics. Do not overwrite later user purchases or audit records with an earlier database without an explicit recovery decision. Preserve signing key/checkpoint with the corresponding database snapshot.

Install `requirements-dev.txt` to regenerate the handbook with `python tools/build_error_guide.py`; visually review its Word layout before replacing the shipped guide. Private incident and recovery files are not source artifacts.

## Medicine reference search (0.12.0)

Deploy `medicine_catalog.py` alongside `medicine_ops.py` and `medicine.js` from the same tested release. Reference services require outbound HTTPS to `clinicaltables.nlm.nih.gov` and `api.fda.gov`. Optional Google Places requires `places.googleapis.com` and a private `PANTRY_GOOGLE_PLACES_KEY` service environment setting; never commit it or include it in release metadata. Without that setting the NIH doctor directory remains available. Existing `/api/` proxying and `/medicine.js` static exposure cover these changes. No additional schema tables or packages are introduced; the two optional prescription identity fields are additive JSON properties. Restart the Python application after release activation and check health version 0.12.0 plus the affected signed-in forms.

Optional FineRx nearby price lookup requires an issued API key from FineRx (`https://www.finerxfinder.com/en/developers`). Configure only in the private service environment with `PANTRY_FINERX_ENABLED=1` and `PANTRY_FINERX_API_KEY`; restart `pantry-app` afterward. Without both settings, the existing LowerScript public lookup remains in use. The key is sent in the server-side `X-Api-Key` header to the fixed HTTPS `finerxfinder.com` API endpoint; it is never sent to the browser, placed in a URL, or logged. FineRx requires visible price attribution and an observed-price disclaimer. Price requests contain only the drug name, optional strength and saved ZIP, use the 20-mile radius parameter, and are not cached. Validate a real authorized key and a provider response before claiming FineRx is active. Never add credentials to the release artifact.


## Prescription label scanner (0.13.0)

Expose `/prescription-label.js` and `/prescription-scan.js` through both canonical and compatibility proxy configurations. Use the same commit's bootstrap, medicine frontend and Python modules. The browser uses the existing local ZXing/Tesseract libraries and their recognition-runtime downloads. NDC reference requests use `api.fda.gov/drug/ndc.json`; no photos or raw label text are posted to an OCR backend. The additional saved JSON properties do not rewrite existing records. Check signed-in scanner loading, public product lookup, private save/review, telephone links, and account-change cleanup. Camera hardware requires a real phone test; desktop photo OCR is a separate verification.

## Prescription label OCR recovery (0.15.3)

The live scanner enlarges a center crop and runs whole-frame and label-focused layouts. Preserve useful lower-confidence lines for cross-pass agreement, and show a marked strongest-candidate fallback for manual review instead of silently returning blank. Check the signed-in photo and continuous-camera flows, OCR text review, field extraction and mandatory confirmation. Real bottle/camera OCR still needs physical-device QA; synthetic tests do not prove patient-label accuracy.

## Version footer (0.15.4)

The shared page footer reads the current version and short commit build identifier from `/api/health` with caching disabled. The server derives the build identifier from the deployed `release-source.json`; local source checkouts without release metadata report `local`. Keep the release metadata beside `server.py` when packaging and deploying so the label reflects the active release.

## Continuous GS1 package barcode scan (0.15.10)

Deploy the same commit's `prescription-scan.js`, `prescription-label.js`, `medicine.js`, bootstrap, and Python application. The rear camera is handed directly to ZXing BrowserMultiFormatReader continuous decoding for GS1 DataMatrix or linear package codes as soon as the scanner opens. Exact NDC matches use the FDA NDC Directory, then the official DailyMed catalog. GS1 healthcare GTINs with the reserved prefix 3 are resolved through their embedded 10-digit NDC and verified against those same official sources; both individual-unit GTIN-12 and case-level GTIN-14 formats are supported. Retail product catalogs are not used. Pharmacy-created Rx tracking barcodes are not treated as medicine identifiers. A valid package code fills only its checked NDC or GTIN, expiration, lot and serial values. Barcode data never becomes an Rx number. OCR remains a manual photo fallback. No prescription image or OCR text is uploaded. Preserve all existing private runtime storage; there is no schema migration. Check `/api/health` reports version 0.15.10 and the active commit, all application/transfer/proxy services remain active, the scanner assets match release hashes, signed-in access and review-before-save still work, and health/data/admin protections remain unchanged. A physical-phone camera and accuracy check is still required after rollout.

## Continuous prescription label scanning (0.15.2)

The signed-in label scanner requests the rear camera as soon as it opens, then reads frames locally until stopped. Keep the same NDC privacy boundary: raw images and OCR text never go to the application server. Deploy the same commit's scanner, parser, bootstrap, medicine modules and versioned server. Verify camera permission handling, continuous frame reading, deduplication of unchanged views, multi-view field preservation, explicit review/save and camera shutdown. Physical phone autofocus and actual bottle accuracy still require a real device check.


## Benefits and comparison screens (0.14.0)

Expose `/medicine-benefits.js` in canonical and compatibility Nginx routes. Deploy medicine_benefits.py and medicine_pricing.py with the same commit's frontend, bootstrap and medicine operations. Additive profile/quote tables must remain private in runtime backups. GoodRx partner access is optional and disabled without explicit private configuration; see docs/PHARMACY_PRICING.md. Source tests use synthetic provider responses; no live authenticated pricing claim is permitted until credentials and a real matched request are verified.

## Native mobile support (0.16.0)

Deploy `mobile_ops.py` with the matching `server.py`. Native clients use `/api/mobile/login` and `/api/mobile/register` to obtain the same expiring sessions as the website, stored on the phone in protected credential storage. Bearer requests retain origin, CSRF, approval, disabled-account, household and owner checks. Existing cookie sessions continue to work; browser login responses do not include bearer tokens. No schema migration is introduced.

Expose `/mobile-account.html` and `/mobile-privacy.html` with exact static routes on canonical and compatibility proxies. The privacy page is explicitly a draft until support contact and actual backup retention are finalized; do not submit it as a final store policy. The browser and native app both use password-confirmed `/api/mobile/account` deletion. The protected main administrator cannot be deleted. Personal records are removed; shared household records used by other approved members are reassigned to a remaining account so inventory remains visible. A sole active household's inventory and recipes are removed on its owner's confirmed deletion. Immutable security audit history is preserved. Ordinary household owners can explicitly transfer household ownership with password confirmation through `/api/mobile/household-transfer`; site administrator permissions are unchanged.

Follow the existing private backup, audit verification and record-hash comparison procedure. Use only synthetic isolated accounts to validate destructive flows. Verify unauthenticated mobile APIs deny access, existing cookie sessions still work, native login returns its token only on its explicit route, logout revokes bearer access, and no application/transfer/proxy service or existing record/photo changes during deployment.

The native source artifact can be built from the same pushed commit with `python tools/package_release.py --ref HEAD --component mobile --output work/releases/pantriportal-mobile-source.zip`. This includes the mobile app and the two shared application resources, plus commit/file-hash metadata. It is source for signed native builds, not an `.ipa` or `.aab`. Preserve EAS/native build IDs and signed artifact hashes separately. See `docs/MOBILE_STORES.md` for enrollment blockers and pending device/store validation.

## Account recovery and administration (0.17.0)

Deploy the matching Python, JavaScript, error catalog and Word handbook from the same Git artifact. The initialization adds `recovery_addresses` and `recovery_links` without changing existing account rows. Preserve these private tables in backups. The protected administrator stays pinned.

Configure a trusted SMTP relay with `PANTRY_SMTP_HOST`, `PANTRY_SMTP_FROM`, optional `PANTRY_SMTP_PORT` (default 587), and `PANTRY_SMTP_USERNAME` and `PANTRY_SMTP_PASSWORD` if the relay requires authentication. Supply these in the private service environment and restart `pantry-app`. Port 465 uses implicit TLS. Other submission ports require STARTTLS. The application verifies the relay certificate and links to the canonical PantriPortal HTTPS origin. Use a sender authorized by the relay. Keep credentials outside the release. Validate verification and reset using a synthetic account and a mailbox you control before announcing email recovery.

Users enroll from **My dashboard → Manage recovery email** with their current password. **Forgot password?** and the full administrator's **Send password reset email** use verified recovery addresses. Resetting revokes existing web and mobile sessions. Accounts with no verified address require identity-verified support. Incidents appear under `PP-RECOVERY-MAIL` and `PP-RECOVERY-LINK` in the admin error reference. The native sign-in link opens the web recovery screen and requires an updated native build.

## Verified registration (0.18.0)

Initialization adds `pending_signups` and an email lookup index. Existing users and sessions keep access. Prompt users with no verified email to enroll under **My dashboard → Verify email for account recovery**. Ambiguous legacy email addresses require username sign-in until the accounts verify distinct addresses.

Provision the private SMTP relay documented above before accepting new registrations. This release refuses signup when mail is unavailable. Unverified registrations create neither an account nor a session. A username is optional. Users open the single-use link and re-enter their signup password to activate the account. Household approval still applies to invited members. Verify a new account with a mailbox you control, then test username and email sign-in plus email password reset. Updated native builds require an email field in registration and use the same website verification link.

## Administrator account credentials (0.18.1)

Initialization adds the private `password_alerts` queue. Password changes commit the notification record alongside the password update and session revocation. A background worker retries mail failures and records `PP-RECOVERY-MAIL` for investigation. Back up the queue with the database and verify delivery with an isolated test account.

## Signup profiles and recipe onboarding (0.19.0)

Initialization adds `pending_signup_profiles` without changing prior pending links or users. Signup saves the name and optional recipe preferences only when the recipient verifies the email link. The web onboarding flow opens the recipe-services dashboard after sign-in. Users select providers and import supported recipe exports or public links. No third-party credentials are collected or used.

## Recipe service picker and archive import (0.19.1)

Signup and account settings use a searchable service picker. The single-request archive import accepts up to 1,500 recipes within existing file and expansion limits, saves privately by default, and records identical uploads so a retry cannot create duplicates. The legacy parse and JSON import routes remain available. This release requires no database schema changes.

## Grocery store comparison

Nearby US grocery locations use the USDA SNAP Retailer Locator and ZIP centroids via Zippopotam.us. The shopping list supports comparing prices entered by the shopper. Optional automatic shelf prices require `PANTRY_KROGER_CLIENT_ID` and `PANTRY_KROGER_CLIENT_SECRET` in the private `pantry-app` service environment for a Kroger developer app with Products and Locations access. Restart the service after configuration. The app looks up exact barcodes at the chosen Kroger-family location and prices countable packages. Store totals are ranked only when every remaining item has a price. Keep the client credentials out of Git, backups shared with developers and release artifacts.
