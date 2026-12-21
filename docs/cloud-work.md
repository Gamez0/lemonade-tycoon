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

## Android 세로 화면 셸과 하루 마감

[세로 플레이 경량화 명세](android-portrait-gameplay-spec.md)에 따라 상단 정보,
고정된 맵, 탭과 내부 스크롤이 있는 하단 콘솔을 구현했다. 마감 팝업 한
장에서 실적과 다음 날 예보·뉴스를 보여 주고, 버튼 한 번으로 이미 저장된
다음 날 준비를 연다. 온도와 뉴스는 다음 날 준비의 날씨 버튼에서 다시
확인할 수 있다. 브라우저에서 `?layout=portrait`로 세로 화면을 미리 본다.

브라우저 320×520·390×760에서 재료 구매, 영업, 정산, 다음 날, 새로고침을
확인했다. 실기기와 Android WebView 실행은 별도 검증 대상이다. 자동 구매와
지역 진행의 운영 규칙은 명세의 미결 항목에 남겨 두었다.

모바일 단일 저장 화면과 게임 하단에서 수동 저장 파일 가져오기·내보내기
버튼을 숨겼다. 기기 자동 저장과 손상 시 복구 재시도를 유지한다.
Android 자산 빌드, 타입 검사, 브라우저 세로 화면 테스트 4건을 통과했다.
Android WebView 실기기 검증은 남아 있다.

모바일 장소 탭은 ‘여기 선택’ 버튼으로 개점 장소를 정한다.
선택하면 준비 중인 맵과 가판대가 바뀌고 새로고침해도 선택이 유지된다.
이동비와 임대료는 영업 시작 시 청구된다. 타입 검사, Android 자산 빌드,
장소 선택·복귀·청구에 대한 브라우저 테스트를 통과했다.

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
