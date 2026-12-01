# Releasing to Google Play & the App Store

Everything in this repo is free/open source. The only unavoidable costs are the stores' own developer accounts
(Google Play: one-time US$25 · Apple Developer Program: US$99/year) — required by the stores, not by this project.

## 0. Prereqs
- Node 20+, Android Studio (JDK bundled), Xcode 16+.
- `npm ci`

## 1. Every release
```bash
npm test && npm run build
npx cap sync
```
Bump versions:
- Android: `android/app/build.gradle` → `versionCode` (+1 every upload) and `versionName`.
- iOS: Xcode → App target → General → Version / Build.

## 2. Icons & splash (only when brand art changes)
```bash
npm run assets
```
Rasterises `brand/*.svg` → `assets/*.png` (sharp), then `@capacitor/assets` writes every native size.

## 3. Google Play
1. Create an upload keystore **once** and keep it out of git (it is git-ignored):
   `keytool -genkey -v -keystore shoo-upload.jks -alias shoo -keyalg RSA -keysize 2048 -validity 10000`
2. Android Studio → *Build › Generate Signed App Bundle* → `.aab`.
3. Play Console → create app → Internal testing → upload `.aab`. Enable **Play App Signing**.
4. Fill Data safety ("No data collected"), content rating questionnaire, privacy URL, listing from `STORE_LISTING.md`.

## 4. App Store
1. `npx cap open ios` → select the *App* target → Signing & Capabilities → your Team; bundle id `io.github.devhusam.shoo`.
2. Product › Archive → Distribute App → App Store Connect.
3. App Store Connect → App Privacy: "Data Not Collected". Add screenshots and copy. Submit for review.

## 5. Web demo (free)
GitHub Pages workflow `.github/workflows/pages.yml` publishes the playable game + `privacy.html` on every push
to `main`. Note: GitHub Pages is free for **public** repositories.
