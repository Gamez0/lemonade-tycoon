# 레몬에이드 타이쿤 Android 출시 로드맵

2026-12-04 KST 기준. 현재 Willow Lane Lemonade를 Android에서 플레이할 수 있는
앱으로 출시하고, 출시 후 첫 업데이트까지 이어갈 수 있게 준비한다. PC 트랙과
같이 날짜보다 완료 조건으로 관리한다. 쿠키타이쿤 출시와 공용 템플릿화는
Android 착수의 선행 조건이 아니다.

기준 구현은 main `105e3ef`에서 분기한 Android `3f6c817`이다. 내부 디버그 APK의
오프라인 플레이와 API 35 에뮬레이터의 강제 종료 후 복원을 확인했다.
통합 검토가 다음 작업이다. [PR #312](https://github.com/Gamez0/lemonade-tycoon/pull/312) ·
[APK와 검증 기록](android-internal.md)

## 다음 작업 선택

Android 작업은 [Android — 바로 실행](https://github.com/users/Gamez0/projects/2/views/11)에서 고른다. 이 보기는
Android의 열린 `Running`·`Ready` 이슈를 `Execution` 내림차순(진행 중 먼저),
`Order` 오름차순으로 표시한다. 각 이슈에 완료 조건과 선행 작업을 연결했으며
Projects에서 `Next action`과 `Blocked by`를 확인할 수 있다.
[Android 전체 이슈](https://github.com/Gamez0/lemonade-tycoon/issues?q=is%3Aissue%20label%3Aarea%3Aandroid)

저장소 전체 작업 큐의 운영 규칙은 [백로그 #237](https://github.com/Gamez0/lemonade-tycoon/issues/237)에서 관리한다.

1. Android에서 `Running`이 있으면 이어간다. 없으면 선행 조건을 통과한
   `Ready` 중 현재 마일스톤의 가장 낮은 번호를 시작한다.
2. 마치면 이슈에 재현 절차, 구현 커밋, CI·아티팩트·기기 검증 근거를 남긴다.
   완료 조건을 충족한 작업만 닫고, 의존성이 풀린 첫 작업을 `Ready`로 갱신한다.
3. 실기기·사람 검증은 `Manual`, 사용자 승인이나 계정·스토어 심사 대기는
   `Blocked` 또는 `Deferred`로 기록한다. 대기 사유와 재개 조건을 적는다.
   같은 단계에서 독립적으로 진행 가능한 첫 작업을 이어간다.
4. 앞 단계의 필수 조건이 열려 있으면 이후 단계는 독립적인 조사·초안·자동화
   준비까지만 진행한다. 모든 수용 조건에 근거가 붙어야 마일스톤을 닫는다.

**지금 시작할 작업은 020이다.** `d54a159`의 Android 에뮬레이터 실패를
재현·분석하고 새 후보에서 오프라인 플레이와 강제 종료 후 복원을 검증한다.
통합 수용 후 110으로 넘어간다. [020 이슈 #314](https://github.com/Gamez0/lemonade-tycoon/issues/314) ·
[에뮬레이터 실패 검사](https://github.com/Gamez0/lemonade-tycoon/actions/runs/47322839520/job/145007403713)
예정 단계의 계정 등록, 배포 서명, 스토어 업로드·공개 및 비용 지출에는
해당 단계에서 별도 사용자 승인이 필요하다.

## A1 — 오프라인 내부 APK

[GitHub 마일스톤 A1](https://github.com/Gamez0/lemonade-tycoon/milestone/14)

| 순서 | 작업 | 완료 조건 | 현재 |
| --- | --- | --- | --- |
| [010](https://github.com/Gamez0/lemonade-tycoon/issues/313) | 현재 게임을 Android 앱으로 패키징 | APK에 프로덕션 자산을 포함하고, CI에서 서명·내용 검증 및 다운로드 아티팩트를 생성한다. 에뮬레이터에서 오프라인 준비 → 판매 → 정산 → 다음 날, 강제 종료 후 날짜·현금·장부 복원을 확인한다. | 검증 완료. PR #312에 증거 기록 |
| [020](https://github.com/Gamez0/lemonade-tycoon/issues/314) | 앱 기준선 수용과 통합 | PR의 APK와 웹·Windows 회귀 결과를 검토하고 적용할 커밋과 보존할 증거를 확정한다. 통합 후 기준 커밋에서 APK 재생성 경로를 확인한다. | Ready |

## A2 — 모바일 조작과 저장 안정화

[GitHub 마일스톤 A2](https://github.com/Gamez0/lemonade-tycoon/milestone/15)

| 순서 | 작업 | 완료 조건 | 선행 |
| --- | --- | --- | --- |
| [110](https://github.com/Gamez0/lemonade-tycoon/issues/315) | Android 지원 범위와 재현표 작성 | 최소 지원 후보·최신 Android/WebView·작은 화면과 화면 방향을 명시한다. 첫 실행, 3일 플레이, 확대·스크롤·키보드·시스템 뒤로 가기에서 잘림과 터치 실패를 재현해 우선순위를 정한다. | 020 |
| [120](https://github.com/Gamez0/lemonade-tycoon/issues/318) | 화면·입력 결함 수정 | 재현된 차단 결함을 수정하고 준비·판매·정산 전환과 모든 주요 조작을 검증한다. 기존 웹과 Windows 회귀 검사를 통과한다. | 110 |
| [130](https://github.com/Gamez0/lemonade-tycoon/issues/316) | 저장·백업·앱 수명주기 | 거래 중과 정산 직후 종료, 잠금·백그라운드·프로세스 종료, 재실행과 앱 업데이트 후 날짜·재고·현금·장부 일치를 검증한다. 백업 가져오기·내보내기, 이전 저장과 손상 데이터의 복구를 확인한다. | 110 |
| [140](https://github.com/Gamez0/lemonade-tycoon/issues/317) | 오디오·성능·접근성 | 오디오 시작·중단·복귀, 한국어·영어 가독성, 글꼴 확대 및 보조기술에서 핵심 조작을 확인한다. 목표 기기에서 콜드 스타트 시간과 판매 중 성능을 측정하고 수용 기준을 기록한다. | 110 |
| [150](https://github.com/Gamez0/lemonade-tycoon/issues/319) | Android 알파 수용 | 120–140의 필수 결함이 해결되고 지원 범위의 설치·실행·저장 자동 회귀가 통과한다. 실기기와 자동 검증의 근거를 구분한다. | 120–140 |

## A3 — 기기·플레이테스트 베타

[GitHub 마일스톤 A3](https://github.com/Gamez0/lemonade-tycoon/milestone/16)

| 순서 | 작업 | 완료 조건 | 선행 |
| --- | --- | --- | --- |
| [210](https://github.com/Gamez0/lemonade-tycoon/issues/321) | 실제 기기 검증 | 지원 하한과 최신 범위, 작은 화면에서 설치·오프라인 플레이·수명주기·백업·업데이트를 확인한다. 에뮬레이터 결과와 기기 모델·OS·WebView별 결과를 기록한다. | 150 |
| [220](https://github.com/Gamez0/lemonade-tycoon/issues/320) | 신규 플레이어 검증 | 신규 플레이어가 안내를 받아 첫 영업을 마치는 과정과 여러 날의 진행을 관찰한다. 막힌 조작, 설명, 가독성과 진행 문제를 재현 이슈로 등록한다. | 150 |
| [230](https://github.com/Gamez0/lemonade-tycoon/issues/322) | 베타 결함 정리 및 기능 동결 | 210·220의 출시 차단 결함을 수정·재검증하고, 남은 이슈는 근거와 함께 후속으로 넘긴다. 출시 후보에 포함할 기능 범위를 확정한다. | 210, 220 |

## A4 — 출시 후보와 스토어 제출 준비

[GitHub 마일스톤 A4](https://github.com/Gamez0/lemonade-tycoon/milestone/17)

| 순서 | 작업 | 완료 조건 | 선행 |
| --- | --- | --- | --- |
| [310](https://github.com/Gamez0/lemonade-tycoon/issues/323) | 배포 사양 확정 | 앱 ID, 버전 정책, 지원 OS, 저장 이전과 디버그 빌드에서의 전환 정책을 확정한다. 제출 시점의 Play 대상 API, AAB·서명 요구사항과 계정별 테스트 요건을 공식 문서에서 확인한다. | 230 |
| [320](https://github.com/Gamez0/lemonade-tycoon/issues/325) | 출시 후보 빌드 및 회귀 | 승인된 서명 절차로 릴리스 AAB를 재현하고 버전·체크섬·빌드 커밋을 기록한다. 릴리스 설정에서 오프라인 핵심 흐름·기존 저장·설치와 업데이트를 검증한다. | 310, 서명 승인 |
| [330](https://github.com/Gamez0/lemonade-tycoon/issues/324) | 스토어 자료와 정책 준비 | 앱 설명·아이콘·스크린샷·지원 연락처·릴리스 노트를 준비한다. 실제 앱의 권한·데이터 처리와 라이선스에 맞춰 개인정보 안내, 데이터 보안 및 콘텐츠 등급 답변을 검토한다. | 230 |
| [340](https://github.com/Gamez0/lemonade-tycoon/issues/326) | 제출 준비 검토 | 출시 후보·스토어 자료·지원 범위·미해결 결함·출시 중단 기준을 한곳에서 검토한다. 계정이나 서명 승인 대기 시 310·330의 독립 산출물을 먼저 마친다. | 320, 330 |

## A5 — Play 테스트 트랙, 제출과 공개 출시

[GitHub 마일스톤 A5](https://github.com/Gamez0/lemonade-tycoon/milestone/18)

| 순서 | 작업 | 완료 조건 | 선행 |
| --- | --- | --- | --- |
| [410](https://github.com/Gamez0/lemonade-tycoon/issues/327) | Play Console과 테스트 트랙 | 사용자 승인 후 앱과 서명 설정을 연결한다. 해당 계정에 적용되는 내부·비공개 테스트와 프로덕션 접근 요건을 충족한다. Play로 받은 빌드의 설치·업데이트·저장 복원 및 사전 출시 보고서를 검토한다. | 340, 계정·업로드 승인 |
| [420](https://github.com/Gamez0/lemonade-tycoon/issues/328) | 제출·심사 대응 | 승인된 후보와 스토어 자료를 제출한다. 심사 수정 요청은 이슈로 추적하고, 변경한 후보는 영향을 받는 수용 조건을 재검증한다. | 410, 제출 승인 |
| [430](https://github.com/Gamez0/lemonade-tycoon/issues/329) | 공개 출시 확인 | 승인된 국가·공개 범위에서 프로덕션 출시를 실행하고 스토어 페이지, 실제 설치·업데이트, 오프라인 실행을 확인한다. 공개 버전·날짜·스토어 링크와 중단·수정 배포 절차를 기록한다. | 420, 공개 승인 |
| [440](https://github.com/Gamez0/lemonade-tycoon/issues/330) | 초기 운영 인수인계 | 초기 장애·충돌·저장 문제를 분류하고 첫 업데이트 후보와 재검증 범위를 기록한다. 업데이트에서도 기존 저장을 유지한다. | 430 |

웹 모바일 브라우저 실기기 수용은 기존 [#160](https://github.com/Gamez0/lemonade-tycoon/issues/160)에서
추적한다. 네이티브 앱의 검증 결과는 위 Android 완료 조건에 기록한다.
