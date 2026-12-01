# Releasing Shoo! to Google Play & the App Store

Everything here is free and open source: GitHub Actions (free for public repos), Fastlane (MIT),
Playwright (Apache-2.0), Nunito (SIL OFL). The only unavoidable costs are the stores' own developer
accounts — Google Play: one-time US$25 · Apple Developer Program: US$99/year.

**Golden rule:** keystores, `.p12` certificates, provisioning profiles, `.p8` API keys and passwords
never go into git. They live in a password manager and in GitHub **Actions secrets**. The repo's
`.gitignore` already blocks the usual file types.

```
npm run release:patch ──▶ commit "Release v1.0.1" + tag v1.0.1 ──▶ git push --follow-tags
                                                                         │
                     ┌───────────────────────────────────────────────────┴──────────────┐
          Release · Android (ubuntu)                                       Release · iOS (macOS)
  test → build web → cap sync → signed .aab                  test → build web → cap sync → archive
  → artifact → (optional) Play internal track                → signed .ipa → artifact → (optional) TestFlight
```

---

## 0. Prerequisites (local)
- Node 22, `npm ci`
- Android: Android Studio (bundles a JDK). For command-line builds:
  `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
- iOS: Xcode (current stable), an Apple Developer Program membership.
- Optional, only to run lanes locally: Ruby + `bundle install` (Fastlane from the `Gemfile`).

---

## 1. Versioning (single source of truth: `package.json`)

`package.json` → `version` (plain `x.y.z`) is the only number you ever edit — and you don't even edit
it by hand. `scripts/bump-version.mjs` copies it into the native projects:

| Where | Field | Value for 1.2.3 |
|---|---|---|
| `android/app/build.gradle` | `versionName` / `versionCode` | `1.2.3` / `1002003` |
| `ios/App/App.xcodeproj` | `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` | `1.2.3` / `1002003` |

The build number is **derived**: `major × 1 000 000 + minor × 1 000 + patch`. It always increases with
the version, which is exactly what Play (`versionCode`) and App Store Connect (`CFBundleVersion`) need.
Keep minor/patch below 1000.

| Command | What it does |
|---|---|
| `npm run release:patch` (`:minor`, `:major`) | Bumps `package.json` + lockfile, syncs both native projects, commits `Release vX.Y.Z` and creates tag `vX.Y.Z` (via `npm version`). Needs a clean working tree. |
| `npm run version:sync` | Re-writes the native files from `package.json` (no bump). |
| `npm run version:check` | Fails if the native files drift from `package.json` (runs in CI). |
| `node scripts/bump-version.mjs 2.0.0` | Set an explicit version, then sync (no commit/tag). |

> Each store upload needs a **new** version. If a build was rejected or you need to re-upload,
> just release the next patch.

---

## 2. One-time setup — Android

### 2.1 Create the upload keystore (once, keep it forever)
```bash
keytool -genkeypair -v -keystore shoo-upload.jks -alias shoo -keyalg RSA -keysize 2048 -validity 10000
```
Store `shoo-upload.jks`, its store password and key password in your password manager. With
**Play App Signing** (step 2.3) this is only the *upload* key — if it's ever lost, Google can reset it.

### 2.2 Local signed builds (optional)
Create `android/keystore.properties` (git-ignored):
```properties
storeFile=/absolute/path/to/shoo-upload.jks
storePassword=…
keyAlias=shoo
keyPassword=…
```
Then `npm run cap:sync && cd android && ./gradlew bundleRelease`
→ `android/app/build/outputs/bundle/release/app-release.aab`.
Without that file (or the env vars below) release builds are produced **unsigned** and debug builds
are unaffected. Release builds use R8 (code shrinking/obfuscation) and resource shrinking; the R8
`mapping.txt` lands in `android/app/build/outputs/mapping/release/`.

### 2.3 Play Console (manual, can't be automated)
1. [Play Console](https://play.google.com/console) → **Create app** → name *Shoo! — Arrow Puzzle*,
   game, free. Package name comes from the first upload: `io.github.devhusam.shoo`.
2. **Setup → App signing:** use Play App Signing (default).
3. **Testing → Internal testing → Create release:** upload the first `.aab` **by hand** (the API can't
   create the first release of a brand-new app). Add yourself as a tester.
4. Fill in the app content forms: Privacy policy URL
   `https://dev-husam.github.io/shoo/privacy.html`, Data safety → *No data collected / shared*, Ads → No,
   Content rating questionnaire, Target audience, Store listing (copy in `docs/STORE_LISTING.md`,
   graphics in `store/`).

### 2.4 Service account for automatic uploads (optional)
1. Google Cloud Console → create (or pick) a project → **enable the Google Play Android Developer API**.
2. IAM → Service accounts → **Create**, no roles needed → Keys → **Add key → JSON** → download.
3. Play Console → **Users and permissions → Invite new user** → the service account's e-mail →
   *App permissions*: Shoo! → grant **Release to testing tracks** (and production if you want).

### 2.5 GitHub secrets (Android)
Repo → *Settings → Secrets and variables → Actions → New repository secret*:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `base64 -i shoo-upload.jks \| pbcopy` (macOS) · `base64 -w0 shoo-upload.jks` (Linux) |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password |
| `ANDROID_KEY_ALIAS` | `shoo` (or whatever alias you used) |
| `ANDROID_KEY_PASSWORD` | key password |
| `PLAY_SERVICE_ACCOUNT_JSON` | *(optional)* full contents of the service-account JSON file |

Optional repository **variable** (not secret) `PLAY_RELEASE_STATUS`: set to `draft` while the app has
never been rolled out (Play rejects `completed` releases for draft apps); remove it afterwards
(default `completed`).

---

## 3. One-time setup — iOS

### 3.1 App Store Connect & certificates (manual)
1. [developer.apple.com](https://developer.apple.com/account) → *Identifiers* → register App ID
   `io.github.devhusam.shoo` (no extra capabilities needed).
2. *Certificates* → **Apple Distribution** certificate: create a CSR in Keychain Access
   (*Certificate Assistant → Request a Certificate From a Certificate Authority*), upload, download,
   double-click to install. In Keychain Access, export the certificate **with its private key** as
   `dist.p12` and choose an export password.
3. *Profiles* → **App Store Connect** distribution profile for `io.github.devhusam.shoo` using that
   certificate → download `Shoo_AppStore.mobileprovision`. (Profiles expire yearly — renew, then update
   the secret.)
4. [App Store Connect](https://appstoreconnect.apple.com) → **My Apps → +** → new iOS app, bundle id
   above, SKU e.g. `shoo`.
5. *(optional, for TestFlight uploads)* App Store Connect → **Users and Access → Integrations → App Store
   Connect API → Team Keys → +**, role **App Manager**. Note the **Key ID** and **Issuer ID**, download
   `AuthKey_XXXX.p8` (downloadable only once).

### 3.2 GitHub secrets (iOS)

| Secret | Value |
|---|---|
| `IOS_DIST_CERT_P12_BASE64` | `base64 -i dist.p12 \| pbcopy` |
| `IOS_DIST_CERT_PASSWORD` | the `.p12` export password |
| `IOS_PROVISION_PROFILE_BASE64` | `base64 -i Shoo_AppStore.mobileprovision \| pbcopy` |
| `ASC_KEY_ID` | *(optional)* API key ID |
| `ASC_ISSUER_ID` | *(optional)* issuer ID |
| `ASC_KEY_P8_BASE64` | *(optional)* `base64 -i AuthKey_XXXX.p8 \| pbcopy` |

The team ID, profile name and UUID are read from the profile itself, so they need no secrets.
`Info.plist` declares `ITSAppUsesNonExemptEncryption = false` (the game uses no encryption), so
TestFlight builds don't wait on the export-compliance question.

---

## 4. Cutting a release
```bash
git switch main && git pull
npm test
npm run release:patch          # or release:minor / release:major
git push --follow-tags         # pushes the commit AND the vX.Y.Z tag
```
The tag starts both release workflows. Both also have a **Run workflow** button
(*Actions → Release · Android / Release · iOS*) for manual runs on any branch, with an option to skip
the store upload.

### What the workflows do
**`.github/workflows/release-android.yml`** (ubuntu, ~5 min)
1. `npm ci`, `npm test`, `npm run version:check`; on tags, checks the tag equals `v` + `package.json` version.
2. `npm run build` → `npx cap sync android`.
3. Decodes the keystore into the runner's temp dir, `./gradlew bundleRelease` (R8 + resource shrinking),
   verifies the signature, deletes the keystore.
4. Uploads `app-release.aab` + `mapping.txt` as the workflow artifact `shoo-android-<version>-signed`
   (kept 30 days).
5. If `PLAY_SERVICE_ACCOUNT_JSON` is set: `bundle exec fastlane android upload` → Play **internal** track
   (manual runs can pick alpha/beta/production), including the R8 mapping for readable crash reports.
- Without `ANDROID_KEYSTORE_BASE64` it still builds, but an **unsigned** bundle (warning in the run).

**`.github/workflows/release-ios.yml`** (macOS, ~10–15 min)
1. Same test / version / tag checks, `npm run build` → `npx cap sync ios`, latest stable Xcode.
2. **No signing secrets →** runs an unsigned `xcodebuild archive` (proves the project builds), writes a
   note to the run summary and finishes green. Nothing is exported or uploaded.
3. **With signing secrets →** `bundle exec fastlane ios build`: temporary keychain, imports the `.p12`,
   installs the profile, switches only the *App* target to manual signing, archives and exports
   `Shoo.ipa` (+ dSYMs) → artifact `shoo-ios-<version>`.
4. If the `ASC_*` secrets are set: `bundle exec fastlane ios upload` → TestFlight (doesn't wait for
   processing, doesn't submit for review). Signing files and the keychain are removed afterwards.

### After CI (manual store steps)
- **Play:** Internal testing → check the new release → *Promote release* to closed/open testing or
  production when ready. New personal developer accounts must run a **closed test with ≥12 testers
  for 14 days** before production access is granted.
- **App Store:** TestFlight → the build appears after processing (~10–30 min) → test → App Store tab →
  *+ Version* → pick the build → **Submit for Review**. First submission: fill in App Privacy
  (*Data Not Collected*), age rating, pricing (Free), category (Games › Puzzle), screenshots.

---

## 5. Store screenshots & feature graphic
```bash
npm run screenshots                     # build + render everything (~1–2 min)
npm run screenshots -- --no-build       # reuse dist/
npm run screenshots -- --only ipad-13   # iphone-6.9 | ipad-13 | android-phone | feature-graphic
```
`scripts/screenshots.mjs` serves the production build with `vite preview`, drives the real game in
headless Chromium (Playwright) with seeded save data and a fake clock (fixed date, deterministic
animations), and frames each capture with a cream background and an ink Nunito Black headline.
First run on a new machine: `npx playwright install chromium`.

| Output | Size | Store slot |
|---|---|---|
| `store/screenshots/iphone-6.9/*.png` | 1320×2868 | App Store iPhone 6.9" |
| `store/screenshots/ipad-13/*.png` | 2064×2752 | App Store iPad 13" (required: the app targets iPad) |
| `store/screenshots/android-phone/*.png` | 1080×1920 | Play phone screenshots |
| `store/feature-graphic.png` | 1024×500 | Play feature graphic |
| `assets/store-icon-512.png` | 512×512 | Play app icon (from `npm run assets`) |

All files are opaque 24-bit PNGs (App Store Connect rejects alpha). Shot list and captions follow
`docs/STORE_LISTING.md`; edit `SHOTS` in the script to change them. Re-run after visible UI changes.
Upload them by hand in each console (the Fastlane lanes deliberately skip metadata and images).

---

## 6. Icons & splash (only when brand art changes)
```bash
npm run assets
```
Rasterises `brand/*.svg` → `assets/*.png` (sharp), then `@capacitor/assets` writes every native size.

## 7. Web demo
`.github/workflows/pages.yml` publishes the playable game + `privacy.html` to
https://dev-husam.github.io/shoo/ on every push to `main` (free for public repos).

## Troubleshooting
| Symptom | Fix |
|---|---|
| `Tag vX does not match package.json` | Tag was made by hand. Delete it (`git tag -d vX && git push origin :vX`) and use `npm run release:*`. |
| `Native versions are out of sync` | `npm run version:sync`, commit. |
| Play: *"Only releases with status draft may be created on draft app"* | Set repo variable `PLAY_RELEASE_STATUS=draft` until the first rollout. |
| Play: *"Version code … has already been used"* | Release the next patch. |
| iOS: *"No profile for team … matching …"* | Profile must be **App Store** type for `io.github.devhusam.shoo` and include the certificate in `IOS_DIST_CERT_P12_BASE64`. |
| iOS: *"Invalid Pre-Release Train / bundle version"* | That version/build was already uploaded — release the next patch. |
