# R17 운영 관리 및 관리자 화면 검증

2026-12-16~17 · `feat/#35-operations-admin-ui` · 기준 `d90fbf4`

**최종 R17 PASS.** 초기 정적 검사 뒤 R01 복원자료에서 관리자 인증·CSRF·세션, 운영 3탭·화면 회귀와 공개 건수·리비전 경합 결함을 재검증했다. 공개 요약과 오래된 리비전 방지는 PASS다. 실제 검수·공개·복원 쓰기와 Worker 신규 계산은 **NOT_RUN**이다. 최초 검증 당시의 NOT_RUN 결과는 아래 시간순 기록에 보존한다.

- 기존 관리자 페이지를 원천자료, 분석 작업 및 결과, 현장점검 기록 세 탭으로 통합했다. 원천자료는 MountainInputs/SourceFiles/AnalysisJobs, 작업 탭은 기존 AnalysisJobs의 작업과 검수 패널, 점검 탭은 FieldInspectionPage를 재사용한다. 위성영상/환경설정 접근 버튼을 유지했다.
- 기존 session/login/logout, CSRF 흐름을 그대로 사용하고 로그인 시안에 Figma 브랜드 영역과 인증 양식을 반영했다. 8:1522/8:1609 프레임을 조회했다.
- 수정: `frontend/src/pages/admin/AdminPage.tsx`, `frontend/src/pages/admin/admin.css`. DB/API 변경 없음.
- **PASS** frontend `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd run build`. 빌드 메인 청크 약 1.15MB 경고.
- **PASS** `git diff --check`.
- **NOT_RUN** 인증 및 운영 상호작용, 세 해상도 캡처, R15/R16 브라우저 회귀. Docker API 접근 문제가 앞서 확인되었으며 이 단계에서 fixture 브라우저 검증을 수행하지 못했다. 실제 DB/볼륨에 연결하거나 변경하지 않았다.
- 화면은 API 기존 범위만 제공한다. 작업 목록은 기존 최근 100건이며 점검 새 계획이나 자동화는 추가하지 않았다. 정적 검사만으로 기능 검증은 완료되지 않는다.
- **R17 PARTIAL / R18 BLOCKED**. API/인증, 브라우저 세 크기와 기존 기능 회귀를 실행할 수 있는 격리 실행 환경에서 검증을 보완한다.

## R01 복원본 잔여 검증 · 2026-12-17

**R17 FAIL.** 인증과 화면 전환은 통과했다. 운영 화면의 활성 공개 건수와 다른 작업 행의 공개 요청 리비전이 실제 복원자료에서 일치하지 않았다. 검증 범위에서 제품 코드를 수정하지 않았다.

| 항목 | 판정 | 실제 결과 |
| --- | --- | --- |
| 미인증·로그인·세션 | PASS | 세션 없는 관리자 GET 401, 로그인 목적 헤더 없는 요청 403, 격리 기존 계정 로그인 200, 동일 쿠키 세션 GET 200. 브라우저 로그인 양식에서 운영 화면으로 전환 |
| CSRF | PASS | 토큰 없는 분석 POST·검수 POST 403. 올바른 토큰이 있는 읽기 전용 환경 분석 POST 200. 읽기 전용 DB에서 별도로 시도한 미등록 작업 검수는 `SELECT FOR UPDATE` 제약에 걸려 500을 반환했으며 실제 검수의 통과 근거로 사용하지 않았다 |
| 만료·로그아웃 | PASS | 60초 유휴 만료 설정의 보조 백엔드에서 같은 쿠키로 최초 200, 75초 유휴 후 401. 브라우저 로그아웃 후 로그인 폼과 세션 401 확인 |
| 운영 3탭 | PASS | 원천자료·분석 작업 및 결과·현장점검 기록 전환. 관악산 등산로 291, DSM 0, 과거 NDVI 작업 4건과 공개 상세 및 이력, 점검 계획 `API 미제공`과 기록 조회의 구간 선택 안내 확인. 두 산의 실제 기록 조회는 빈 배열 |
| 공개 요약 | FAIL | 관악산 공개 대상 4건이 모두 `visible=true`이고 리비전이 1·1·3·3인데 화면은 `현재 활성 0`을 표시했다. 요약 계산은 현재 공개 대상을 조회하는 대신 작업의 `appliedAt`을 센다 |
| 공개 리비전 | FAIL | 리비전 1의 `b0f3b124…`를 상세 조회하자 공개 버튼 4개가 모두 활성화됐다. 브라우저에서 전송을 막고 리비전 3의 `2f7d1d49…` 행을 누르자 해당 작업의 URL에 `expectedRevision=1`이 사용됐다. 실제 POST는 서버에 보내지 않았다 |
| 기존 자료 검수·발행·복원 및 Worker | NOT_RUN | 성공 작업의 검수 시각, 실행 시도 및 공개·이력은 조회했다. 검수 변경·신규 공개·복원·Worker 작업 실행은 하지 않았다 |
| 메뉴 회귀 및 화면 | PASS | 운영→위성영상 관리→환경 모니터링 이동. 저장된 자산의 봄 영상 지도 연결·겨울 자료 버전 불일치 안내 확인. 로그인·운영 화면의 1440×900, 1920×1080, 2560×1600 PNG 6장과 각 탭 증거를 남겼다 |

활성 요약은 `AnalysisJobs.tsx`의 `published` 계산, 공개 버튼은 선택된 상세의 `currentVersion`을 모든 행에서 참조하는 부분에서 재현했다. 증거는 `data/verification/r17-r18-isolated-20261217/`의 `db-catalog-publication.log`, `api-expiry-isolated.log`, `browser-real-logout.log`, `browser-simulated-publication.log` 및 `screen/real-publication-detail.png`, `screen/simulated-cross-row-publication.png`에 있다. [R18 최종 통합 검증](R18-final-verification.md)

## 공개 화면 수정 후 재검증 · 2026-12-17

**확인된 R17 화면 결함 2건 PASS.** 복원자료 읽기, 브라우저 요청 차단 및 409 모의 응답으로 확인했다. 실제 검수·공개·복원과 Worker 신규 계산은 **NOT_RUN**이다.

| 결함 | 수정과 재검증 결과 |
| --- | --- |
| 공개 상태별 건수 | `appliedAt`은 원천 등록 작업의 적용 시각이다. 읽기 전용 `GET /api/admin/jobs/publication-summary`에서 미검수 성공 분석, NDVI `visible` 및 일조 `analysisId`, 현재보다 앞선 공개 이력의 건수를 집계한다. 최근 100개 작업 응답의 제한은 요약 건수에 적용되지 않는다. 관악산 API·화면에서 검수 대기 0, 현재 활성 4, 이전 개정 8을 확인했다. 작업별 실제 공개 API의 활성 4건과 일치했고 북한산 2건, 전체 6건도 확인했다 |
| 오래된 리비전 | 공개 버튼은 작업 ID가 열린 상세와 일치할 때만 활성화된다. 공개·이력 복원 직전 해당 작업의 최신 리비전을 읽고 상세의 리비전과 비교한다. 차이가 있으면 쓰기 요청 없이 목록·상세·요약을 갱신한다. 사전 조회 이후 서버가 409를 반환해도 자동 재시도 없이 갱신하고 사용자에게 새 리비전 확인을 안내한다 |

브라우저에서 R1 상세를 열었을 때 R3 버튼 비활성화를 확인했다. R3을 직접 열어 놓고 사전 조회를 R4로 모의 변경하면 목록·요약·상세를 갱신하고 공개 POST는 0건이었다. 별도 모의 경합에서는 `expectedRevision=3` 요청을 한 번 가로채 409를 반환했다. 목록·요약·상세 재조회, 새 리비전 표시 및 안내 문구를 확인했고 POST 자동 재시도는 0건이었다. 모의 POST는 서버에 전달하지 않았으며 검증 게이트웨이도 공개 쓰기 경로를 차단했다.

증거는 `data/verification/r17-r18-screen-fixes-20261217/`의 `api.log`, `browser-publication.log`, `screen/real-publication-summary.png`, `screen/simulated-publication-conflict.png`에 있다. 기존 R17 `AdminPage.tsx`와 `admin.css` 변경을 보존했다.
