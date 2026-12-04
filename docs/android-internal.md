# Android internal debug build

The Android app embeds the current Willow Lane Lemonade reboot. The Android Vite target uses the audited desktop asset set, including fonts and their license files. Android WebView serves those files at the stable app-local origin `https://appassets.androidplatform.net/game/`. The app declares no network permission and retains company saves in WebView DOM storage across launches. Keep the application ID and origin stable so future internal builds can read these saves. Clearing app data or uninstalling removes the saves.

## Build and verification

Run **Android internal debug APK** from GitHub Actions on the Android branch. The `android-debug-apk` artifact contains the debug APK and its SHA-256. The build verifies the debug signature and compares the packaged web assets byte for byte with the audited Vite output. The artifact is uploaded before running the emulator job, so a smoke-test failure still leaves the APK available.

The emulator job disables Wi-Fi and mobile data, installs the build and sends touch events through Chromium's DevTools Input API. It buys all four supplies, opens the stand, uses the in-game SKIP control, checks the day 1 report, opens day 2 preparation, force-stops the app and checks day, cash and report after relaunch. Screenshots and logcat are uploaded as `android-emulator-evidence` when available.

Cloud reproduction with SDK 35, build-tools 35.0.0, JDK 17 and Node 22:

```sh
npm ci
npm run build:android-assets
cd android
./gradlew --no-daemon :app:assembleDebug
```

## Scope still to verify

Android file-picker import and backup export, physical devices and audio interruption/return require separate checks. Mobile browser acceptance remains tracked by #160.
