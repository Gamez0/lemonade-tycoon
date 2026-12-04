# Android internal debug build

See the [Android release roadmap](android-roadmap.md) for the next task and release acceptance gates.

The Android app embeds the current Willow Lane Lemonade reboot. The Android Vite target uses the audited desktop asset set, including fonts and their license files. Android WebView serves those files at the stable app-local origin `https://appassets.androidplatform.net/game/`. The app declares no network permission and retains company saves in WebView DOM storage across launches. Keep the application ID and origin stable so future internal builds can read these saves. Clearing app data or uninstalling removes the saves.

## Build and verification

Open **Android internal debug APK** in the pull request checks. It runs on Android or game-source changes. The `android-debug-apk` artifact contains the debug APK and its SHA-256. The build verifies the debug signature and compares the packaged web assets byte for byte with the audited Vite output. The artifact is uploaded before running the emulator job, so a smoke-test failure still leaves the APK available.

The emulator job installs the build, disables Wi-Fi and mobile data, and sends touch events through Chromium's DevTools Input API. It buys all four supplies, opens the stand, uses the in-game SKIP control, checks the day 1 report, opens day 2 preparation, force-stops the app and checks day, cash and report after relaunch. Screenshots and logcat are uploaded as `android-emulator-evidence` when available.

Cloud reproduction with SDK 35, build-tools 35.0.0, JDK 17 and Node 22:

```sh
npm ci
npm run build:android-assets
cd android
./gradlew --no-daemon :app:assembleDebug
```

## Verified internal build — 2026-12-04 KST

- Implementation commit: `3f6c817`, based on main `105e3ef`. [PR #312](https://github.com/Gamez0/lemonade-tycoon/pull/312)
- APK build, debug-signature check, byte-for-byte asset comparison and API 35
  emulator smoke test passed. The emulator ran offline. Touch input reached day 2
  and force-stop/relaunch restored the day, cash and day 1 report.
  [Android CI](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47311999330)
- The ZIP contains `app-debug.apk` and `SHA256SUMS`. The build artifact expires
  December 18, 2026 at 19:03 KST. [Download APK](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47311999330/artifacts/15829113517)
- The emulator evidence includes the preparation, selling, report, next-day and
  restored-report screenshots and logcat. [Download evidence](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47311999330/artifacts/15829940498)

Earlier CI exposed unsupported Playwright browser-context overrides,
a screenshot buffer overflow and WebView target replacement at launch.
The smoke test preserves WebView defaults, writes screenshots directly to disk
and follows the active target before starting touch input. Replaced activities
dispose of their WebView. The successful run used a Pixel 6 API 35 AOSP emulator
with 4 GB RAM and software graphics.

## Regression checks

Codex Cloud passed 125 model and storage tests, 12 portable release tests,
typechecking, reboot lint and all 103 Chromium browser tests. Three
Windows-specific release cases were skipped by the Linux suite. A separate
393×760 Chromium touch check reached day 2 and restored the save on reload.
The Android and Windows Vite outputs were byte-identical (51 files). The
Windows package, packaged save/recovery suites, archive audit and ZIP checksum
verification passed. [Windows package workflow](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47311996548)
The PR's web and Windows regression jobs both passed on the implementation
commit. [Reboot checks](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47311999457)

## Scope still to verify

Android file-picker import and backup export, physical devices and audio interruption/return require separate checks. Mobile browser acceptance remains tracked by #160.
