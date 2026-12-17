# #27 변경 검토와 커밋 계획

## 기준

- Base `dev` 및 원격 `origin/dev` 모두 `523533d`. Head `feat/#27-trail-route-analysis`의 현재 커밋은 `6b9dfc6`.
- `dev` 대비 커밋된 제품 변경은 13개 파일이다. 작업 트리에 프론트엔드 추적 파일 수정 6개와 신규 파일 3개가 있으며 인덱스는 비어 있다. 문서는 아래에서 별도로 분류한다.
- GitHub #27은 조회 당시 열려 있었다. 초안은 [이슈 본문](R07-R09-issue-27-draft.md)과 [PR 제목·본문](R07-R09-pr-draft.md)에 있다.

## 커밋 순서와 파일별 목적

아래 경로는 저장소 루트 기준이다. 앞의 세 커밋은 현재 브랜치에 이미 존재한다. 같은 파일이 여러 번 나온 경우, 각 기존 커밋에 해당 변경분이 들어 있다.

### 1. `e98f3f4` · `feat(#27): 등산로 경로 등록 및 검수 구현`

| 파일 | 분류와 목적 |
| --- | --- |
| `backend/src/main/java/org/ridgelens/route/RouteController.java` | 백엔드 · 관리자 경로·그룹 조회, 등록 및 검수 API |
| `backend/src/main/java/org/ridgelens/route/RouteService.java` | 백엔드 · 구성 순서·방향·접점 검증, 검수 전환과 원천 서명 기반 유효성 |
| `backend/src/main/resources/db/migration/V18__trail_routes.sql` | DB · 비교 그룹, 경로, 구성 구간 구조 |
| `backend/src/main/resources/db/migration/V19__protect_verified_trail_routes.sql` | DB · 검수 경로 및 구성 불변성, 상태 전환 제약 |
| `backend/src/test/java/org/ridgelens/analysis/snapshot/service/SnapshotPostgisTest.java` | 테스트 · PostGIS 등록·검수·불변성 회귀 |
| `scripts/route-topology.sql` | 검증 SQL · 산별 끝점, 연결 성분, 근접·교차 후보를 읽기 전용으로 진단 |

### 2. `7d2994b` · `feat(#27): 경로별 환경 지표 산출 및 비교 API 구현`

| 파일 | 분류와 목적 |
| --- | --- |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/controller/RouteAnalysisController.java` | 백엔드 · 관리자 경로 분석 목록·상세 API, 조건 매개변수 |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/repository/AnalysisSnapshotRepository.java` | 백엔드 · 확정 집계와 근거 슬롯의 저장·조회 |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/service/AnalysisSnapshotService.java` | 백엔드 · 스냅샷 확정 집계에 일조 슬롯 근거 연결 |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/service/RouteAnalysisService.java` | 백엔드 · 거리, 길이 가중 NDVI, 자료 품질, 동일 조건 비교 및 context·버전 일치 |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/service/RouteExposure.java` | 백엔드 · 이동시간 및 시간 슬롯 기반 잠재 일조 노출 계산 |
| `backend/src/main/java/org/ridgelens/route/RouteService.java` | 백엔드 · 경로 분석에 필요한 그룹·검수 상태 정보 연계 |
| `backend/src/test/java/org/ridgelens/analysis/snapshot/service/RouteExposureTest.java` | 테스트 · 이동·일조 계산과 결측 검산 |
| `backend/src/test/java/org/ridgelens/analysis/snapshot/service/SnapshotPostgisTest.java` | 테스트 · 확정 집계·경로 분석·비교 회귀 |

### 3. `6b9dfc6` · `fix(#27): 경로 분석 무결성 및 시간 경계 보완`

| 파일 | 분류와 목적 |
| --- | --- |
| `backend/src/main/resources/db/migration/V20__protect_confirmed_analysis_and_routes.sql` | DB · 보호 테이블 TRUNCATE 방어와 동일 선형 중복 검수 방지 |
| `backend/src/main/java/org/ridgelens/route/RouteService.java` | 백엔드 · 방향과 순서를 유지한 동일 선형 검수 제약 연동 |
| `backend/src/main/java/org/ridgelens/analysis/snapshot/service/RouteExposure.java` | 백엔드 · 누적 나노초 정밀도로 정각 도착과 슬롯 경계 처리 |
| `backend/src/test/java/org/ridgelens/analysis/snapshot/service/RouteExposureTest.java` | 테스트 · 정각·소수 속도·날짜 경계 회귀 |
| `backend/src/test/java/org/ridgelens/analysis/snapshot/service/SnapshotPostgisTest.java` | 테스트 · V20 데이터 보존, TRUNCATE, 중복 검수 회귀 |

### 4. 신규 제안 · `feat(#27): 경로 비교 화면과 409 복구 구현`

| 파일 | 목적 |
| --- | --- |
| `frontend/src/app/App.tsx` | 산별 대시보드 진입, 경로 선택·지도·상세 상태 연결, 수동 갱신 |
| `frontend/src/app/dashboard.css` | 대시보드 경로 후보 배치 |
| `frontend/src/features/analysis/RouteCandidates.tsx` | 지표별 후보·결측·복구 안내와 수동 새로고침 |
| `frontend/src/features/analysis/routeAnalysis.ts` | 인증 API, 경로 응답 타입, 동일 context·버전, 요청 취소, 409 자동 복구 상한 |
| `frontend/src/features/map/TrailMap.tsx` | EPSG:4326 GeoJSON 경로 표시·강조·클릭과 기존 구간 레이어 연동 |
| `frontend/src/features/map/map.css` | 지도 경로 안내 스타일 |
| `frontend/src/pages/analysis/RouteComparison.tsx` | 그룹·시각·속도, 경로 목록·비교표·상세 및 구성 순서·방향 |
| `frontend/src/pages/analysis/TrailComparisonPage.tsx` | 기존 구간·경로 비교 화면과 새 경로 화면의 연결 |
| `frontend/src/pages/analysis/trail-comparison.css` | 경로 조건·목록·비교표·상세 스타일 |

화면과 409 수정이 같은 파일 네 곳에 함께 들어 있다. 409 반복 재현이 있었던 중간 상태를 별도 커밋으로 복원하면 검증되지 않은 중간 이력이 생긴다. 최종 검증을 받은 제품 상태 그대로 위 9개 파일을 한 커밋에 포함한다.

### 5. 문서 · 별도 선택 사항

문서를 버전 관리에 포함할 경우 `docs(#27): R07~R09 검증 결과와 이관 범위 기록`을 사용한다. 정리 후보는 `docs/codex/R07-R09-final-verification.md`와 `docs/codex/progress.md`다. 두 파일에는 이전 작업의 환경 경로, 검증 중간 기록 및 다른 단계의 인계가 섞여 있다. 그대로 추가하기 전에 공개용 요약을 선별하고 로컬 경로와 계정 관련 설명을 제거한다. 기존 Codex 제외 요청을 반영해 기본 제품 커밋에는 포함하지 않는다.

## 제외 및 확인

- `docs/codex/`의 미추적 명세·진행 기록과 이번 초안은 일괄 추가하지 않는다. 이후 단계 명세, 이슈·PR 붙여넣기용 초안, 작업별 로그를 제품 변경에 섞지 않는다.
- `data/`의 원천 SHP·래스터·DB 덤프, 검증 스크립트·로그·화면 캡처는 Git 무시 상태다. 격리 관리자 로그인용 임시 `session.js`는 현재 파일이 없다. 화면 증거가 필요하면 공개 범위를 검토한 캡처를 별도 첨부한다.
- 로컬 `.env`, `frontend/.env.local`, Compose override, IDE 파일, `backend/build/`, `frontend/dist/`는 제품 커밋 제외 대상이다. 추적 중인 `.env.example`과 기존 개발 계정 프로필에는 이번 변경이 없다. 변경 제품 파일에서 비밀키·토큰·비밀번호 대입, 로컬 주소, 디버그 출력 패턴을 확인한 결과 일치 항목이 없었다.
- `dev` 대비 Flyway는 V18~V20 신규 파일만 있다. V1~V17 변경은 없고, 작업 트리에서 V18~V20에 추가 변경도 없다. 로컬 DB는 V19 성공이고 경로 그룹·경로·구성원 각각 0건이다. V20은 격리 설치·업그레이드에서 검증했으며 로컬 적용 상태와 구분한다.
- `git diff --check` 통과. GitHub Actions의 FE/BE 검사는 PR 이벤트에서 실행된다. 현재 PR 검사 결과는 아직 없다.
