# Cloud development handoff

## Finding the current work

Use the [code map](CODEMAP.md) to locate the relevant files and tests. Check
the live queue and issue before resuming work. The dated entries below record
observations at the time of each check. For older Windows, release and economy
evidence, search the [history through November 4](archive/cloud-work-through-2026-11-04.md)
by issue number or topic.

The handoff split preserves all prior entries and their relative links.
Only documentation and navigation changed. Device acceptance and release
gates remain as recorded below and in the [roadmap](roadmap.md).

## Selecting checks

[Reboot checks](../.github/workflows/checks.yml) selects suites using
[changed paths](../scripts/check-scope.cjs). Documentation changes skip browser
and Windows runners. Browser-only and Windows-only test changes run their
respective suites. Shared inputs and manual runs keep both. Android changes
have [separate checks](../.github/workflows/android-debug.yml). The focused
selection tests cover documentation, platform-specific and mixed changes.
For a release, confirm both full jobs passed for the exact source revision.

## Android bilingual controls and system text — 2026-12-05 KST

[PR #340](https://github.com/Gamez0/lemonade-tycoon/pull/340) covers English
and Korean accessible names and a Korean touch flow after changing Android's
system font scale to 130%. The first API 35 run measured the Help label growing
from 12.95 to 16.76 CSS px. It stopped before day 2 sales with depleted stock,
so the flow now buys fresh ingredients before opening. The two focused local
browser tests for locale changes and narrow Korean layouts passed.

Target-device performance, audio output, readability and TalkBack remain in
[issue #317](https://github.com/Gamez0/lemonade-tycoon/issues/317#issuecomment-7419108538).

## Android audio and performance — 2026-12-05 KST

[PR #339](https://github.com/Gamez0/lemonade-tycoon/pull/339) adds startup,
audio and selling-frame observations to the API 35 smoke test. The
[first run](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47381064588)
passed APK packaging and the emulator flow, including suspension after Home
and new notes after foregrounding without another tap. The startup time includes
ADB and CDP setup. The soundless emulator verifies Web Audio behavior.

Local simulation (125 tests), typecheck, reboot lint and Android asset audit
passed. [Issue #317](https://github.com/Gamez0/lemonade-tycoon/issues/317)
remains open for target-device performance criteria and measurements, audible
playback, Korean and English readability, system font scaling and TalkBack.

## Android internal build — 2026-12-04 KST

Started from remote main `105e3ef` on an isolated Android branch for the current
game. PR #307 remains the earlier web-payload spike. The Android module wraps
the audited production reboot in a local WebView and adds an APK workflow
with a separate emulator job. PR #312's APK build and API 35 offline touch
run passed, including a force-stop and restore of day 2, cash and the report.
Download links, Windows regression evidence and pending physical-device
acceptance are tracked in [Android internal build](android-internal.md).
The [Android release roadmap](android-roadmap.md) links five GitHub milestones
and 18 issues. The [Android execution queue](https://github.com/users/Gamez0/projects/2/views/11)
shows task 020 as Ready. Diagnose the emulator failure on `d54a159` and verify
the current candidate before integrating the baseline. [Issue #314](https://github.com/Gamez0/lemonade-tycoon/issues/314)
