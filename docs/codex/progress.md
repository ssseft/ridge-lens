# 단계별 진행 기록

이 파일은 V2 단계별 작업 기록이며 기존 GitHub 작업의 완료를 판정하지 않는다.

| 단계 | 상태 | 선행 확인/비고 |
|---|---|---|
| R00 | 완료(부분 검증) | `baseline-review.md` 참조. 소스·문서 기준선 대조 완료; Compose/Docker·DB·원격 이슈/PR은 미확인 |
| R01 | 부분 완료 | 격리 DB에서 실제 등산로·NDVI·일조·관리자·브라우저 검증. STAC 실호출과 기상 실자료 등은 아래 추가 검증 기록 참조 |
| R02 | 부분 완료 | 지도 대시보드에서 산 선택 기본 흐름과 고급 시점 조건을 정비하고 세 viewport와 실자료 흐름을 검증. 직접 지도 클릭·인증 후 운영 화면 등 미검증 항목 남음 |
| R03~R06 | 미착수 | 통합 조회 및 분석 UI |
| R07~R09 | 미착수 | 연결 경로 및 비교 |
| R10 | 미착수 | 점검 계획 연계 |
| R11~R13 | 미착수 | 운영 자동화 |
| R14 | 미착수 | 핵심 기능 검증 |
| R15~R16 | 선택/미착수 | 적설/현장 모델 검증 |

## 승인 결정

| ID | 결정값 | 승인 여부/일자 | 근거 및 영향 |
|---|---|---|---|
| D04/D06/D08 | 산 선택 기본 조회, 독립 시간 기준, 계절 대표 영상 및 단계적 과거 동일 계절 탐색 | 방향 합의 (2026-12-11 대화) | 06-seasonal-source-policy.md; 수치 설정/대표 모의일 운영 승인 별도 |
| D10/D21 및 나머지 | 01-decisions.md 참고 | 구체 정책 검증/승인 필요 | 80%·3년·수집 주기 등 초기 제안, 실제 실행 전 검증 |

## R00 — 2026-12-11

- 상태: 부분 완료. 소스 트리, Git 기준선, V2 요구 및 문서·마이그레이션 구조 대조 완료. 런타임·자료 인벤토리 검증은 환경 제약으로 미완료.
- 기준 브랜치/커밋: `feat/#25-mountain-environment-analysis` / `a9fab4195665212eeb58db4e46b61cab43876af1`; `origin/dev` 기준 `28b8ba9ffb198212df948a1b0cf9d5922cdc153d`가 HEAD 조상임을 확인.
- 산출물: `02-baseline.md`, `01-decisions.md`, `baseline-review.md`, `AGENTS.md`, `README.md`.
- 확인 명령: `git status --short`, `git log -5 --oneline --decorate`, `git merge-base HEAD origin/dev`, 소스/마이그레이션 목록 및 Controller 매핑 `rg`; Python 3.13.17; `docker compose config --quiet` 실패.
- 실제 결과: Docker가 사용자 설정 `사용자 Docker 설정 파일`을 읽지 못해 Compose 검증 중단. DB 접속·조회, Python 의존성 확인, FE/BE 빌드, 브라우저, 실제 API, STAC 외부 조회는 실행하지 않음. 운영 DB·제품 코드는 변경하지 않음.
- 결정: 관리자 중심 서비스, 산 선택 흐름, 네 결과 방향, 단계별 과거 계절 탐색은 사용자 요구로 확인. 임계값, 대표 모의일 기본값, 순위 산식, 경로 기준, 인증 확대, 스케줄 활성화는 승인·검증 전 미확정.
- R01 인계: 현재 브랜치 기준 SHA는 유지. Docker 권한/격리 DB와 입력 데이터 접근을 확인하고 원격 PR·이슈의 최신 상태를 재조회한 후 진행.

## R01 — 2026-12-11

- 상태: 부분 완료. Compose·기존 DB migration·백엔드·프론트엔드 검사·Python 단위 테스트 및 실행 중 API 일부 확인. 실제 산별 분석 자료가 없어 데이터 기반 기능/브라우저 회귀 검증은 완료 조건 미충족.
- 기준 브랜치/커밋: `feat/#25-mountain-environment-analysis` / `a9fab4195665212eeb58db4e46b61cab43876af1`; `origin/dev` `28b8ba9ffb198212df948a1b0cf9d5922cdc153d`. 시작과 종료 시 사용자 미추적 자료 `analysis/ndvi-refresh-verification.md`, `docs/codex/` 보존.
- Docker 권한: 기본 권한은 `사용자 Docker 설정 파일` 및 `docker_engine` pipe 접근이 거부됐다. 권한 승인을 받아 `docker compose config --quiet`, `docker compose ps --all`, 읽기 전용 `docker compose exec ... psql`을 수행했다. Compose 설정 PASS. 실행 중 서비스 4개(worker/backend/db/frontend)는 Up, backend/db/frontend healthy.
- DB/Flyway: 기존 DB의 `flyway_schema_history` 버전 1–13 모두 `success=t`. 읽기 전용 조회만 수행. mountains=1, trail_segments=0, raster_assets=0, segment_ndvi_stats=0, segment_sunlight=0, stac_items=0, weather sources/samples=0, analysis jobs/attempts/publications=0, inspections=0. DB 마이그레이션 재실행 및 데이터 변경은 하지 않음.
- API 확인: `/api/mountains` 200(관악산 1건), `/api/mountains/gwanaksan/trails` 200(빈 FeatureCollection), `/api/mountains/bukhansan/trails` 404(해당 산 미등록), 관악산 NDVI 자산 200 빈 배열, 일조 조회 200(analysisId null, segments 빈 결과), `/api/admin/session` 401(비인증). 자료 부재를 API 구현 실패로 분류하지 않음. 인증 성공·현장점검·분석 작업·공개/복원은 데이터/자격 정보 없이 미검증.
- FE: `corepack pnpm lint` PASS(권한 승인 후), `corepack pnpm format:check` PASS, `corepack pnpm typecheck` PASS(권한 승인 후), `corepack pnpm build` PASS(340 modules; 1MB JS chunk 경고). 기본 권한에서 lint/typecheck/build는 `node_modules/.pnpm` 내부 EPERM으로 차단됐고 권한 승인 실행에서 통과.
- BE: `GRADLE_USER_HOME`을 임시 디렉터리로 지정해 `./gradlew.bat spotlessCheck build` PASS, 9 tasks. 첫 시도는 기본 Gradle 캐시 경로 권한 문제, 두 번째는 Gradle distribution network 접근 제한으로 실패; 권한 승인 및 임시 캐시에서 재시도해 통과.
- Python: 호스트 Python 3.13.17에는 분석 의존성과 pytest가 없어 테스트 불가. 실행 중 Worker 컨테이너에서 `python -m unittest discover -s analysis -p 'test_*.py'` PASS, 12 tests. 분석에 사용된 입력 자료/외부 STAC endpoint는 호출하지 않음. STAC GET은 공급자 요청과 DB upsert를 수행하므로 운영 자료에 대한 부작용 방지를 위해 실행하지 않음.
- FAIL/BLOCKED/NOT_RUN: 브라우저 실제 조작/콘솔, 관리자 로그인(계정 미제공), Bukhansan 자료 조회(산 미등록), NDVI·일조 산출물(자료 없음), 기상 API 연동(원천 매핑/샘플 없음), STAC 외부 검색(비용·DB 아카이빙 부작용), Worker job 처리/복원·현장점검(대상 데이터 없음)은 미수행 또는 데이터 미확보로 남김. Docker 이미지 재빌드 및 `compose up`은 기존 DB를 건드릴 수 있어 수행하지 않음.
- 수정: R01 검증 오류를 고칠 제품 코드 수정 없음. 기존 V2 문서만 실제 기준선 및 R01 결과와 맞게 수정.
- R02 인계: 현재 UI/03-screen-map 대조는 진행 가능하나 디자인 원본 직접 비교는 불가. 현재 DB에 구간·래스터·점검·작업 데이터가 없으므로 화면의 빈 상태를 확인 대상으로 삼고, 실제 데이터 화면 검증은 격리된 표본 자료가 준비된 후 수행.

## R01 추가 검증 — 2026-12-11

기준은 `feat/#25-mountain-environment-analysis`의 `a9fab419`다. 앞서 통과한 빌드와 정적 검사 결과를 재사용했다. `ridgelens-r01-live` Compose 프로젝트의 새 DB·래스터·작업 볼륨을 사용했다. 프런트는 로컬 이미지, 백엔드는 앞서 빌드한 HEAD의 JAR, Worker는 현재 분석 소스를 사용했다. 검증 URL은 `127.0.0.1:15181`이다. 원천 디렉터리는 읽기 전용으로 연결했다. 이전 `ridgelens21` 프로젝트의 컨테이너와 세 볼륨은 존재만 확인했다. 내용은 확인하지 않았다. 기존 `ridge-lens` DB의 산·구간·래스터 건수는 각각 1·0·0이었다.

| 결과 | 검증 대상 | 확인 내용 |
|---|---|---|
| PASS | SHP 적재 및 API | `data/trails/gwanaksan/` ZIP 5개(각 12,796~230,110 B), `data/trails/bukhansan/` ZIP 2개(48,531~187,735 B). GDAL 3.10.3과 기존 적재기로 `PCS_ITRF2000_TM`, DBF CP949를 확인하고 EPSG:4326으로 변환했다. 버전은 각각 `2016-12-31-gwanaksan-v1`, `2016-12-31-bukhansan-v1`. 관악산 291개·99,819.69m, 북한산 523개·182,266.62m. 재적재 신규 및 중복 원천키, 잘못된 도형·SRID 모두 0건. API에서 같은 구간 수와 고유 ID를 확인했다. |
| PASS | DB 업그레이드 | 격리 V12 DB에 실제 구간을 적재하고 HEAD JAR로 V13 적용. Flyway 1~13 성공, PostGIS 3.5.2, 산별 구간 수 291·523 유지. |
| PASS | NDVI 및 Worker | `data/ndvi/gwanaksan/` 여름·겨울 TIFF(2,368,544·2,472,937 B)와 `data/verification/01-ndvi-audit/` manifest를 재사용했다. `data/verification/11-12-source/`에서는 관악산 봄·가을(1,750,474·1,730,074 B), 북한산 여름·겨울(3,398,809·3,431,550 B)과 대응 manifest를 재사용했다. TIFF는 EPSG:32652이며 등록 시 manifest의 파일 체크섬을 대조했다. `ndvi-buffer-v3` 작업 6건을 검수·공개했고 관악산 영상당 291행, 북한산 영상당 523행을 확인했다. HTTP Range 206의 첫 1,024바이트가 각각 원본과 일치했다. 상세는 공개 목록의 asset ID와 개정을 사용했다. 관악산 구간 1의 봄·가을 평균 0.69016526·0.68559561은 기존 검산값과 1e-6 이내였다. 여름·겨울의 QA 상태는 미확인으로 유지됐다. 지도용 별도 COG는 `frontend/public/` 아래 3,350,042 B이며 공개 API 검증에는 manifest가 있는 TIFF를 사용했다. |
| PASS | 일조 | Copernicus GLO-30 E126·E127 타일(7,639,040·49,403,795 B)과 EPSG:32652 DSM 격자(2,798,258 B), `08-terrain/` 캐시 및 기존 시뮬레이션·통계를 확인했다. `09-sun/`·`10-sun/`, `11-12-source/bukhansan-sun*`의 산출물을 재사용했다. 스냅샷 SHA-256, manifest의 지형 버전, 현 DB 구간 도형을 검증하고 관악산 7,275행·북한산 523행을 저장했다. 2026-01-08 09:00–10:00 KST 전체 조회는 291·523개, 표본 구간 1·292는 각각 53.79310345분·6.66666667분과 커버리지 1.0을 반환했다. |
| PASS | 관리자 작업 및 공개 이력 | 격리 계정 로그인·세션·로그아웃, 비인증 401, CSRF 누락 403. SHP 업로드 200과 파일 ID·체크섬 응답 확인. NDVI 여름·겨울의 이전 비공개 개정 복원, 충돌 409, 재공개 개정 3 확인. 관리자 및 공개 현장점검 조회는 빈 목록을 반환했다. |
| PASS | STAC 응답 재생 | 기존 `data/verification/stac-probe.json`을 로컬 공급자로 재생했다. 이 기록의 실제 컬렉션은 `sentinel-2-c1-l2a`라 격리 설정에만 지정했다. 페이지 크기 2에서 전체 5건, 동일 산 재요청 및 두 산 연결 후 카탈로그 5행·연결 10행. 빈 응답 200·0건과 공급자 503이 제품 API의 400으로 반환되는 동작을 확인했다. |
| PASS | 브라우저 | 관악산↔북한산 전환, 지도 캔버스와 등록 구간 수, NDVI 레이어·범례·206 요청, 2026-01-08 09:00 잠재 일조 레이어와 구간별 분 값, 목록에서 구간 선택 후 상세 표출을 확인했다. 로그인 후 자료·작업·현장점검·구간 비교 화면에 진입했다. 콘솔 오류는 비인증 세션 확인의 401 한 건이었고, 새로고침·조건 전환 중 일부 요청 취소가 기록됐다. |
| BLOCKED | Earth Search 실호출 | 자동 승인 검토가 관악산 등산로에서 산출한 경계의 외부 전송을 별도로 승인받지 않았다는 이유로 실행을 거부했다. 실호출과 공급자 자산 접근은 해당 경계 전송에 대한 명시 승인과 접속 허용이 필요하다. |
| BLOCKED | 기상 실자료와 STAC 후보 생성 | 기상 맵핑·관측·예보 실자료가 격리 DB에 없고 통합 응답은 `source_unmapped`였다. STAC 후보에서 신규 NDVI를 생성하는 데 필요한 B04/B08/SCL의 완전한 재생 입력 세트는 확인되지 않았다. 이번 NDVI 공개 검증은 기존 검수 TIFF를 사용했다. |
| NOT_RUN | 나머지 시나리오 | 현장점검 작성·정정·조치, 원천 업로드 이후 전체 INTAKE, 지도 직접 클릭·강조와 비교 결과 전체 조작, STAC 공급자 next 페이지, 신규 V13 독립 설치 및 실제 구버전 운영 이력의 보존 비교는 이번 실행에서 확인하지 않았다. |

실행 증거는 `data/verification/r01-live/`에 둔다. 재현에 사용한 명령은 별도 프로젝트의 `docker compose ... up --no-build --pull never --wait`, `docker exec ... python` 적재 및 통합 스크립트, `psql -v ON_ERROR_STOP=1` 공간·Flyway 조회, Chrome DevTools의 화면·콘솔·네트워크 검사다. 첫 로컬 이미지 ID 참조, 로그아웃의 예상 HTTP 상태, 업로드 파일명 헤더, 복원 대상 개정에서 검증 도구 오류가 있었다. 사용 가능한 로컬 태그와 기존 API 계약에 맞춰 다시 확인했다. 재현된 통합 결함으로 인한 제품 소스 수정은 없다.

R01은 부분 완료다. R02에는 격리 볼륨의 두 산, 관악산 사계절 및 북한산 두 계절 NDVI, 두 산의 일조 시간대 자료를 넘긴다. 현장점검 화면은 빈 기록으로 확인할 수 있다. 원본 디자인 비교가 필요한 경우 자료 재제공을 요청한다.

## R02 — 2026-12-11

- 상태: 부분 완료. 현재 구현 화면과 V2 화면 계약을 대조하고 메인 지도 대시보드의 산 선택 기본 흐름과 고급 시점 조건을 정비했다. R02의 모든 운영·세부 화면 검증 완료 조건은 충족하지 못했다.
- 기준 브랜치/커밋: `feat/#25-mountain-environment-analysis` / `a9fab4195665212eeb58db4e46b61cab43876af1`. R01 격리 Compose `ridgelens-r01-live`와 `http://127.0.0.1:15181` 사용. DB·래스터·분석 결과는 추가 변경하지 않았다.
- 화면 구조: `app/App.tsx`가 산 선택, 지도, NDVI·일조, 구간 상세와 결과 카드를 연결한다. `AdminLayout` 공통 헤더, `TrailMap` OpenLayers 지도/레이어/선택 강조, `AnalysisResults` 구간 목록, `TrailAnalysisPage`·`TrailComparisonPage`, `InspectionEditor`·`Inspections`, `AdminPage`·`SourceFiles`·`AnalysisJobs`·`NdviRegistration`은 기존 기능을 유지한다. 공통 토큰과 레이아웃(`styles/tokens.css`, `styles/global.css`, `app/dashboard.css`)을 재사용했다.
- 변경 파일: `frontend/src/app/App.tsx`에서 첫 화면 설명을 산 선택 기준으로 바꾸고 날짜·시작 시각을 접힌 고급 분석 조건에 배치했다. 기존 날짜/시각 API 요청은 동일하다. 산별 자료 요약·선택 구간 카드·판단 근거의 잠재 일조 상태를 시점 미선택·조회 중·조회 실패·미산출·구간 자료 없음·결과 있음으로 구분했다. 네 V2 결과 카드를 모두 미산출 및 사유로 표현했다(점수/순위/가짜 결과 미생성). `frontend/src/app/dashboard.css`에 기존 토큰을 사용하는 disclosure 스타일만 추가했다.
- 브라우저 PASS: 기존 R01 자료를 사용해 관악산 291구간·NDVI 4장, 북한산 523구간 전환을 확인했다. 2026-01-08 09:00 KST 일조 레이어 조회 및 구간별 결과 표시, 목록 선택으로 구간 15 상세/지도 강조, NDVI 관측일·품질 미확인, 관리자 로그인 진입을 확인했다. 자료 없는 후보는 미산출 상태로 보인다. 2560×1600, 1920×1080, 1440×900에서 메인 지도 화면을 캡처했다. 캡처는 `data/verification/r02/main-map-{2560x1600,1920x1080,1440x900}.png`; 상태 증거는 같은 폴더의 `browser-check.js`, `segment-select.txt`, `advanced-conditions.txt`, `network.txt`, `admin-login.txt`다. 로그인 진입 화면은 `admin-login-1440x900.png`.
- 브라우저 미검증: 지도 위 실제 선형을 직접 클릭해 구간을 선택하는 흐름(이번 클릭은 구간 선택을 만들지 않음), 경로 비교의 전체 조작, 3개 해상도에서 관리자·세부 페이지별 시각 검토, 인증 후 자료 등록/작업/공개/점검 상호작용은 NOT_RUN. 원인은 이번 실행의 화면·세션 검증 범위와 지도 직접 클릭 위치를 특정하지 못한 점이다. 콘솔에는 비인증 세션 확인 401, React 개발 도구 안내 및 Canvas2D 성능 경고가 보였다. 제품 기능 요청 실패를 입증하는 다른 오류는 확인하지 않았다.
- 코드 검사 PASS: `corepack pnpm exec prettier --write src/app/App.tsx src/app/dashboard.css`, `corepack pnpm lint`, `corepack pnpm format:check`, `corepack pnpm typecheck`, `corepack pnpm build`, `git diff --check`. 최초 기본 권한 실행의 lint/typecheck/build는 node_modules 접근 EPERM으로 막혀 권한 승인을 받아 동일 검사를 통과했다.
- 디자인 비교: 저장소에서 목표 원본 PNG/디자인 파일이 없어 픽셀 단위 비교 및 before/after 원본 비교는 수행하지 않았다. 현재 구현 화면과 `03-screen-map.md`만 근거로 검토했으며 새로운 디자인을 추정해 만들지 않았다.
- R01 이관: R01 격리 DB 자료를 재사용했다. 프론트만 새 이미지로 빌드·재생성했고 격리 DB/backend/worker는 그대로 유지했다. 검증 스택은 실행 중이며 주소는 `http://127.0.0.1:15181`이다.
- R03 이후 인계: 계절별 활성 대표본 자동 결정, 과거 대체 관측 표시·품질, 네 후보의 실제 집계·순위·근거, 스냅샷 기준 동기화는 R03~R06/API 계약 범위다. R07~R09 경로 연결·비교 결과가 준비될 때까지 경로 카드는 미산출로 둔다. 기상자료는 R01에서 `source_unmapped`; 강설/노면 분석 자료도 연결되어 있지 않다.

## R03 — 2026-12-11

- 상태: 완료. 분석 컨텍스트 생성·재조회와 자료별 공개 버전 고정이 구현됐다. 데이터가 없는 경우는 실제로 `PARTIAL` 또는 `UNAVAILABLE`로 반환한다. R04 집계·평가·UI 연동은 시작하지 않았다.
- 기준 브랜치/커밋: `feat/#25-mountain-environment-analysis` / `d64b6b048647127930e91a55cc491e1fc5d4c002`. R01 격리 Compose `ridgelens-r01-live`, `http://127.0.0.1:15181`을 사용했다.
- 기존 구조 재사용: `mountain_raster_assets.published`, `analysis_publication_history` 및 공개 target의 revision/version/config를 NDVI 참조에 사용했다. 별도 활성 대표본 테이블은 만들지 않았다. `active_segment_ndvi`와 `segment_ndvi_stats`에서 공개 revision에 해당하는 통계를 읽고 현재 산의 구간 ID에 한정해 품질/건수를 계산했다. 일조는 기존 시간 슬롯 API를 재사용했고 기상은 적재된 표본·마지막 수집 시도만 읽어 외부 호출을 하지 않는다.
- DB 설계: V1~V13은 수정하지 않았다. V14 `mountain_analysis_snapshots`와 `mountain_analysis_segments`가 컨텍스트·공개 원천 참조·구간 ID/길이/geometry signature를 보관한다. 산별 트레일 집합, NDVI 공개 revision, 시간 슬롯의 출처를 `source_refs`에 고정한다. 생성과 구간 참조 저장은 `REPEATABLE_READ` 트랜잭션에서 함께 처리하고 `context_hash`가 같은 요청은 기존 ID를 재사용한다. V15는 두 스냅샷 테이블의 UPDATE/DELETE를 거부한다. 이 설계는 원천 공개/복원 레코드와 스냅샷을 분리하며, 나중의 공개본 변경이 이전 스냅샷의 JSON 참조를 바꾸지 않는다.
- API: 관리자 세션/CSRF를 유지하는 `POST /api/admin/mountains/{mountainId}/analysis-snapshots`와 `GET /api/admin/analysis-snapshots/{snapshotId}`를 추가했다. 빈 `{}` 본문은 산만 선택한 현재 계절 조회다. 기준 날짜는 KST, 12월 겨울의 seasonYear는 다음 해이며 일조 시각은 독립 값이다. 기본 모의일/시간 정책이 미승인이라 기본값은 `null`; 명시 슬롯은 각 `analysisId`, terrain version, 구간 수를 고정한다. HTTP 응답의 from/to는 KST로 돌려준다. 카드 점수는 생성하지 않고 `NOT_COMPUTED_R04`로 반환한다.
- 계절 대표 자료: 해당 계절·기준 날짜 이전 관측·asOf 당시 공개 revision만 후보로 한다. 목표 seasonYear 후보가 하나면 사용하고, 없을 때 과거 공개 후보가 하나뿐일 때만 대체한다. 같은 목표 연도에 복수 후보 또는 과거 후보만 복수면 임의 선택하지 않고 `REPRESENTATIVE_SELECTION_AMBIGUOUS`다. 다른 계절 영상은 사용하지 않는다. raster asset 상태와 픽셀 QA 상태를 별도로 반환하고 `UNKNOWN`을 검증 완료로 승격하지 않는다. STAC item이 자산과 실제 연결되지 않은 경우 원천 ID를 만들어 내지 않고 `SOURCE_IMAGE_ID_NOT_RECORDED`로 표시한다.
- 시간·과거 기준: `Clock`을 주입할 수 있게 했고 KST 계절 경계 및 겨울연도/윤일 테스트를 추가했다. 명시한 `asOf`에서는 이력이 없는 레거시 공개본을 끌어오지 않는다. 등산로 버전, 일조 공개 상태, 기상 관측소 매핑 이력이 없어 해당 출처는 `CURRENT_ONLY` 및 사유를 반환한다. 명시 과거 일조 조회에서 현재 analysis ID를 사용하지 않는다. 기상 표본 ID/시각과 마지막 수집 상태를 포함하며 자료 없음·미연결·수집 실패 상태를 구분한다.
- 실제 자료 PASS: 격리 DB에서 산 2개, 관악산 구간 291개, 북한산 523개, 공개 NDVI 연결 6개가 유지됐다. 관악산 겨울은 관측일 `2026-01-08`, sourceSeasonYear 2026, targetSeasonYear 2027, revision 3, 통계 291개/QA `UNKNOWN`으로 `QUALITY_UNVERIFIED`를 반환했다. 북한산 겨울은 관측일 `2026-02-20`, revision 1, 통계 523개/QA `VERIFIED`를 반환했다. 관악산 봄 기준일 `2026-04-01`은 실제 관측일 `2025-04-26`인 같은 계절 과거 공개본을 fallback으로 선택했다. 북한산 봄은 다른 계절 자료를 쓰지 않고 `NO_PUBLISHED_SAME_SEASON_AS_OF_REFERENCE_DATE`였다. 관악산 2026-01-08 09:00–10:00 KST 일조 슬롯은 기존 analysis ID/terrain version과 구간 291개를 반환했다. 실제 기상 표본/관측소 맵핑은 0건이며 상태는 `source_unmapped`다.
- 통합 검증 PASS: R01 backend가 healthy로 기동했고 Flyway V14 및 V15 적용/검증 성공, 최종 스키마 버전 15를 확인했다. POST→GET 고정, 동일 입력 중복 생성 시 동일 snapshot ID 재사용, 같은 명시적 `asOf`를 보낸 6개 동시 POST의 동일 ID 반환, 미인증 401, CSRF 없는 POST 403, 다른 산 asset 지정 404, 과거 공개 시점에서 NDVI 미확보 및 trail/sunlight/weather mapping의 `CURRENT_ONLY` 표시를 확인했다. DB 트리거에 UPDATE를 시도해 snapshot 및 segment 수정이 거부되고 행 수가 유지되는 것을 rollback-safe하게 검증했다.
- 격리 DB 시험 행: API 통합 검증 과정에서 생성한 시험용 snapshot 20개와 구간 참조 6,980개가 R01 격리 DB에 남아 있다. snapshot 불변 트리거가 적용되어 시험 행도 보존된다. 원천 등산로 291/523개, 래스터 연결 6개, 기존 공개 결과는 바꾸거나 지우지 않았다. 이 시험 스냅샷을 운영/사용자 분석 결과로 취급하지 않는다.
- 코드 검사 PASS: `cd backend; .\gradlew.bat spotlessApply`, `cd backend; .\gradlew.bat spotlessCheck test build` (SeasonCalendar 및 NDVI 대표본 선택 단위 테스트 포함), 저장소 루트 `git diff --check`. 프론트엔드·Python·기존 전체 API 빌드는 변경 범위가 아니라 실행하지 않았다.
- 자체 리뷰 수정: 과거 asOf에서 현재 레거시 published flag/일조 분석을 재사용하지 않도록 제한, NDVI 목표 연도와 과거 후보가 모호하면 선택 거부, QA 판정 시 현재 산의 구간 ID에만 통계를 제한, KST 시간창 응답, 기상 수집 상태 참조를 보완하고 전체 검사를 다시 통과했다.
- NOT_RUN / 주의: 격리 DB에 기상 표본·관측소 매핑·수집 시도 레코드가 없어 실제 수집 실패 상태는 확인하지 않았다. R01 컨테이너 재시작 시 종료되는 이전 JVM에서 `NoClassDefFoundError: ch/qos/logback/classic/spi/ThrowableProxy`가 출력되지만 새 JVM은 매번 healthy가 됐다. 이 종료 로그 원인은 이번 코드 변경 범위 밖이라 수정하지 않았다. 외부 STAC/기상 호출은 하지 않았다.
- 결정 상태: D06 대표 일조 모의일·시간창, D07 봄·가을 강조, D10 품질 임계값 및 06의 최대 탐색기간은 확정하지 않았다. 상세는 `01-decisions.md`에 남겼다.
- R04 인계: `summary.metricStatus=NOT_COMPUTED_R04`; 현재 `mountain_analysis_segments`에는 입력 구간 ID·길이·geometry signature만 있다. V15로 기존 snapshot/segment UPDATE가 금지되므로 R04 지표 저장은 이 행을 갱신하지 않는 별도 불변 metric 저장 구조나 생성 시 계산 계약을 먼저 정해야 한다. API의 `snapshotId`와 `sourceRefs`를 기준으로 NDVI/일조/기상 자료를 이어 붙이고, 미확보·QA 상태를 그대로 유지한다.

## 단계 결과 기록 양식

### Rxx — 날짜

- 상태: 완료 / 부분 완료 / 보류
- 기준 브랜치/커밋 및 선행 산출물:
- 변경 파일 및 이유:
- 구현·결정(승인 ID):
- 검증 명령 / 기대값 / 실제값 / 결과:
- 실제 데이터·버전·스크린샷/로그 경로:
- 미검증 및 차단 사유:
- 다음 단계로 넘길 입력/계약:

### R04 — 2026-12-11

- 상태: 부분 완료. 기준 브랜치 `feat/#25-mountain-environment-analysis`, 실제 시작 HEAD `bf46524f5082c28b2a514c42d8bf98819d408273`. `analysis/ndvi-refresh-verification.md` 및 미추적 `docs/codex/` 자료 보존.
- R03 구조: 현재 리팩토링 패키지 `analysis.snapshot.{controller,service,repository,dto}` 사용. V14/V15 및 스냅샷 생성의 sourceRefs와 구간 참조를 변경하지 않음.
- 구현: 스냅샷 구간 집합에서 시작하는 일괄 LEFT JOIN 조회, NDVI asset/algorithm/config 고정 참조, 페이지 목록 및 소속 구간 상세 API. 미산출 통계는 null 유지. 목록 페이지 최대 1000개로 제한.
- 일조: 스냅샷에 고정된 단일 1시간 슬롯만 참조 가능. 다중 슬롯은 공간 지지집합 일관성을 입증할 저장 자료가 없어 합산·완료 처리하지 않음. D06 및 D10 정책은 미확정 유지. 기상 source_unmapped 및 지형 NOT_COMPUTED 상태를 임의 수치로 바꾸지 않음.
- 저장 방식: R03 불변 참조를 지키기 위해 새 결과 저장이나 V16을 추가하지 않고 읽기 시 집계 기반 목록 API를 선택. 집계 결과 자체가 사후 원천 통계 수정에 영향을 받으므로 스냅샷의 완전한 수치 재현성은 아직 보장되지 않음.
- API: `GET /api/admin/analysis-snapshots/{snapshotId}/segments?limit=&offset=` 및 `GET /api/admin/analysis-snapshots/{snapshotId}/segments/{segmentId}`. 기존 snapshot 요약은 `NOT_COMPUTED_R04` 유지.
- 검증: Docker 확인 BLOCKED — Docker 엔진 pipe 접근이 `permission denied`로 거부됨. Gradle 검증 NOT_RUN — 기본 Gradle 캐시 lock 경로 권한 문제를 우회하려 workspace `.gradle` 경로를 지정했으나 Wrapper 배포 다운로드가 네트워크 권한 거부로 중단. 따라서 DB/Flyway, 실자료, 처리시간, 성능, 관악산·북한산 대조 및 회귀 검증을 하지 못함. `git diff --check` PASS.
- 완료 조건 미충족: 산별 weighted summary, 다중 슬롯의 커버리지 일관성, 데이터 고정/개정 저장, 실제자료 검산, R03/API 회귀검증이 미완료. R05 입력으로는 snapshotId, string segmentId, lengthM, pinned NDVI 참조·통계·QA를 사용하고, 일조 합산은 공간 지지집합 근거가 추가될 때까지 제외할 것.

### R04 추가 작업 — 2026-12-11

- 기존 브랜치/HEAD 유지: `feat/#25-mountain-environment-analysis` / `bf46524f5082c28b2a514c42d8bf98819d408273`. 기존 사용자 미추적 파일 보존.
- 환경: 권한 확인 후 Docker 엔진에서 R01 격리 컨테이너가 healthy이며 R01 DB Flyway 최신 버전 15. 로컬 Gradle 9.7.1 및 dependency cache를 오프라인 사용.
- 재현성: `analysis/segment_stats.py`, `AnalysisPublication.store`, `analysis/segment_sunlight.py`의 통계 삽입은 기존 PK 충돌 시 `ON CONFLICT DO NOTHING`. 활성 NDVI/일조 pointer는 바뀔 수 있으나 R03 sourceRefs의 고정 algorithm/config/asset 또는 analysisId를 조회하면 값은 바뀌지 않는다. snapshot segment 길이도 V15 불변 트리거의 보호 대상이다. 따라서 V16 저장 테이블 없이 `derived-v1`/`r04-metrics-v1` 읽기 집계로 구현. 이는 원천의 최초 저장 이후 불변성에 근거하며, 과거 스냅샷 생성 당시 이미 존재하지 않았던 값을 복원한다는 뜻은 아님.
- 산별 요약: 기존 snapshot GET metricStatus를 실제 전체 모집단 집계 완료 상태로 바꾸고 별도 `/api/admin/analysis-snapshots/{snapshotId}/summary` 추가. 페이지와 무관하게 최대 실제 스냅샷 모집단 전체를 쿼리. 길이 가중 NDVI 참고 평균, 검증 QA 그룹 평균, QA unknown/verified/기타, 미산출 개수·길이비율을 분리. 값 범위와 `mean_status=verified`를 수치 모집단으로 쓰며 정책 임계값은 새로 적용하지 않음.
- 일조: 단일 고정 슬롯만 분 집계와 해당 시간창 노출비율을 계산. 다중 슬롯은 기존 메타데이터로 공간 지지집합 일관성을 입증하지 못해 집계 불가. 일일 총량으로 확대 해석하지 않음.
- 실 DB 검산: R01 Flyway 15. 관악산 snapshot `367137a9-0950-4572-ad16-d0c18a50f209`: 구간 291, 총 길이 99,819.69m, 고정 NDVI 통계 수치 존재 279, QA UNKNOWN 291, VERIFIED 0. 북한산 최신 snapshot `8e26a8cb-67b9-43ae-b021-979b2eafe244`: 모집단 523. 북한산 NDVI 수치/QA 및 실제 신규 API 응답 대조는 미완료.
- 검증: Gradle 첫 오프라인 실행에서 missing `Map` import 컴파일 오류 발견, 수정. 사용자 Gradle 캐시에서 `.\gradlew.bat --offline spotlessApply spotlessCheck test build` PASS. `git diff --check` 확인 예정. 컨테이너에 신규 JAR 배포/재시작이나 API HTTP 검증은 아직 하지 않음. 기존 운영/격리 데이터를 변경하지 않음.
- 상태: 부분 완료. 원천 통계 변경 전후 R04 결과 재현성은 불변 PK 충돌 동작을 근거로 판단했으나 변경 시도 자체는 실행하지 않음. 실 API, 북한산 상세 대조, 처리 시간 및 조회 성능은 NOT_RUN. 다중 슬롯은 자료 제약으로 미완료. R05에서 `aggregationId/version`, NDVI 수치 모집단·QA 그룹·길이 분모를 사용하고, 산별 요약은 페이지 구간이 아닌 전체 확정 snapshot 모집단으로 사용.
- 보완 검산: 북한산 고정 snapshot 조회 결과 523구간/182,266.62m, NDVI 범위 정상·`mean_status=verified` 522구간, QA VERIFIED 523구간, UNKNOWN 0. 관악산 표본 SQL에서 mean 값은 있으나 `mean_status=provisional`, `n_valid` null임을 확인하여 참고용 NDVI 수치 모집단은 verified/provisional 모두 포함하도록 수정하고, QA별 평균은 verified만 별도 제공.
- 길이 가중 참고 평균 독립 SQL: 관악산 수치 279구간, NDVI 0.49368473, 수치 확보 길이 비율 0.983623 (QA는 모두 UNKNOWN). 북한산 수치 522구간, NDVI 0.33886050, 수치 확보 길이 비율 0.999607 (QA VERIFIED 523구간). 이는 저장된 구간 평균의 길이 가중이며 픽셀/면적 평균이나 평가 점수가 아님.
- 실제 쿼리: 신규 NDVI pinned LEFT JOIN + JSON sunlight slot lateral SQL을 R01 DB에서 실행, 관악산 첫 3구간의 고정 NDVI 및 길이와 기존 자료 일치 확인. 일조 슬롯은 NDVI 표본과 별도로 읽히며 다중 슬롯 합산 조건 미충족.
- 최종 검증: 오프라인 `spotlessApply spotlessCheck test build` PASS, `git diff --check` PASS. 새 테스트 클래스는 추가하지 않았고 기존 테스트 1개를 Gradle `test`에서 실행함. API는 컨테이너 교체 없이 HTTP 실행 검증하지 않아 NOT_RUN.

### R04 최종 검증 — 2026-12-11

### Flyway V14 및 R01 복구 — 2026-12-11

- 원인: 원 R01의 실제 PostgreSQL 열 순서는 `mountain_analysis_snapshots(id, mountain_id, ...)`; 저장소 V14는 `mountain_id`를 먼저 선언했다. 나머지 V14 열·타입·null/default·제약·인덱스와 V15 함수/트리거는 같았다. 유일한 DB 스키마 차이는 열 순서다.
- 최초 파일 탐색: reachable Git 이력상 V14는 bf46524에서 최초 커밋됐고, reflog/branch, unreachable Git 객체, IDE Local History, build resources/JAR, Docker 이전 컨테이너/이미지에서 적용 당시 artifact를 찾지 못했다. DB 열 순서에 맞춰 선언 두 줄을 복원한 후보의 Flyway CRC는 `-1666822519`로 원 DB 기록과 정확히 일치했다. 현 변형은 `-1909075055`; CRC 계산은 Flyway resolved checksum과 대조했다.
- 보존 및 변경: 복원 전 파일은 [V14 보존본](archive/V14__create_analysis_snapshots-pre-restore.sql)으로 보관, SHA-256 `3772EC0385B29B84391016556E5312748468F9AD1C200CE31A32C702EE1D8209`. V14에서는 두 열 선언 순서만 복원했고 V15는 수정하지 않았다. 복원본 SHA-256 `EB2A96903CADD004A49B5BC7432CD6408641004797BD329E52EC47B940BE7175`.
- 마이그레이션: 빈 DB에서 현재 V1~V16 순차 적용 및 validation PASS. 복원된 V14로 원 R01 validation PASS; V14 `-1666822519`, V15 `383969818` 기록을 유지한 채 V16 `-13168950` 적용 성공. 원 DB에서 repair/validation 비활성화하지 않음.
- 보존 검증: 원 DB raster assets 6, NDVI stats 2,210, sunlight stats 7,798, snapshots 20, metric sets 2. 관악산 291구간/99,819.69m, 북한산 523구간/182,266.62m. 원천자료·기존 공개 결과·볼륨 삭제 또는 초기화 없음.
- 서비스: 원 R01 backend/frontend 모두 healthy, `http://127.0.0.1:15181` 복구. 관리자 로그인 성공. 양 산의 집계 POST와 snapshot/summary/page-list/detail GET 성공. 관악산 291, 99,819.69m, 평균 0.4936847261, QA UNKNOWN 291; 북한산 523, 182,266.62m, 평균 0.3388605000, QA VERIFIED 523. 목록/상세 대표값 일치. `/api/mountains` 2개, 관악산 trails 291 확인.
- 검증: 오프라인 `spotlessCheck test build` PASS, blank DB V1~V16 및 원 DB 15→16 migration PASS. 다중 슬롯은 공간 지지집합 정보 부족으로 BLOCKED, D06/D07/D10은 미확정. R05 미진행.
- 복구 후 추가 회귀: 북한산 trail GeoJSON 523 features, 2026-01-08 09:00~10:00 KST 기존 sunlight API는 analysisId `c8302dc392d5de941f6572468f8afb51ac95e9df40e03d287df19b20eebe7ac3`, 523 구간 반환. segment 292 `meanSunMinutes=6.6666666667`, `coverage=1.0` 확인.

- 범위 및 기준: 기존 브랜치/HEAD 및 사용자 미추적 파일 보존. R04 추가 구현의 V16 집계 고정 및 HTTP 검증만 수행. R03 V14/V15 파일 수정 없음.
- 원천 변경 가능성: 기존 NDVI/sunlight INSERT 경로의 `ON CONFLICT DO NOTHING`은 같은 키의 재등록만 억제하며, SQL UPDATE/DELETE와 스냅샷 생성 당시 누락된 키의 후속 INSERT를 막지 않음. 따라서 이전 read-time derived 집계는 재현성 보장에 불충분.
- 보완: V16 `mountain_analysis_metric_sets`/`mountain_analysis_metric_segments`; explicit `POST .../{snapshotId}/metrics`가 기존 고정 sourceRefs로 전체 구간 payload를 트랜잭션 저장, row count 확인 후 READY. `(snapshot_id, aggregation_version)` 유일성으로 반복 요청 멱등, FK로 snapshot 외부 구간 거부, READY 세트 UPDATE/DELETE 및 후속 row INSERT 차단. GET summary/list/detail은 READY 저장 집합만 조회하고 미집계 snapshot은 NOT_COMPUTED.
- 당시 R01 직접 실행은 V14 checksum 불일치로 BLOCKED였다. 이후 원인을 찾고 V14 선언 순서를 복원해 해결한 내용은 `Flyway V14 및 R01 복구` 절을 참조.
- 격리 HTTP 테스트: 원 R01 DB를 pg_dump로 `ridgelens_r04test`에 복제. 복제본에만 mismatch checksum을 조정해 V16을 실제 적용(원본 R01은 V15 유지), 최신 backend를 `127.0.0.1:15182`로 실행. 관리자 login/CSRF 정상. 두 산 snapshot에 POST 집계, GET snapshot/summary/list/detail 정상.
- 실제 API ↔ 독립 SQL 대조 (반올림 허용오차 NDVI 1e-8, 길이 0.01m, 비율 1e-6): 관악산 291 / 99,819.69m / 수치 279 / 가중 NDVI 0.49368473 / 비율 0.983623 / QA UNKNOWN 291. 북한산 523 / 182,266.62m / 수치 522 / 가중 NDVI 0.33886050 / 비율 0.999607 / QA VERIFIED 523. 대표 상세: 관악산 segment `1`, 821.741463m, NDVI 0.5166269493; 북한산 segment `292`, 56.291974m, NDVI 0.2345885642. 목록과 상세 값 일치.
- API/회귀: 집계 POST 반복 시 aggregationId 동일, 페이지 limit/offset 변경 전후 summary 동일. 집계 미실행 synthetic snapshot은 NOT_COMPUTED 유지. snapshot 외부 segment 404, 없는 snapshot 404, CSRF 누락 POST 403. 활성 NDVI pointer를 복제 DB에서 변경해도 확정 aggregate mean 동일.
- 재현성 테스트(복제 DB 한정): 원천 UPDATE 및 DELETE 허용 사실 확인, 집계 detail 값 불변 확인. 통계가 없는 합성 snapshot을 만든 후 확정 집계하고 source statistic을 뒤늦게 INSERT; 확정 detail은 null로 유지. 확정 detail UPDATE/DELETE 및 READY 헤더 변경은 트리거가 차단, 291 rows 보존. 검증용 원천 변경은 실제 R01 DB에 적용하지 않았고 transaction rollback.
- 성능: 임시 API localhost, snapshot당 각 endpoint 5회, median ms. 관악산 summary 23.2 / list 42.2 / detail 9.1 / repeated summary 17.6. 북한산 24.0 / 32.3 / 7.5 / 21.2. SQL은 list bulk query, detail 단일행 query이며 N+1/외부 호출 없음. 측정은 복제 DB의 로컬 환경값.
- 당시 검증 시점에는 clone 기준 PASS였고 원 R01 적용은 BLOCKED였다. 후속 복구 및 원 R01 검증은 아래 `Flyway V14 및 R01 복구` 기록이 최종 상태다.
- 미완료 정책: D06/D07/D10 미확정. 공간 지지집합 근거 부족으로 다중 슬롯 합산 BLOCKED이며 단일 시간창만 제공. R05 입력은 READY metric-set UUID/version과 고정된 전체 segment payload/summary.

## R05 목적별 환경 지표 순위 (2026-12-11)

- 상태: R05 서버 범위 구현·실자료 검증 완료. R06 및 경로 순위는 미진행. 기준 브랜치 `feat/#25-mountain-environment-analysis`, 시작 HEAD `41a067107fd8ae8cd0dda0657646ddb29e2579ac`. 기존 사용자 미추적 문서와 `analysis/ndvi-refresh-verification.md`를 보존했다. V1~V16 및 R03 불변성 마이그레이션 변경 없음.
- 정책 충돌 검토: `07-evaluation-policy.md`와 R05 명세의 종합점수·QA·강설 방향은 사용자 추가 승인으로 구체화됐다. 07/08은 평가 지표의 참고 근거이며 등산로 모델을 현장 검증한 논문이 아니므로 임계값·위험 예측 근거로 사용하지 않았다.
- 승인 기록: D11 개별 목적 지표만 제공하고 공통 점수 제외, D12 정확히 같은 수치만 competition rank(1,1,3), D13 실제 강설 증거가 있을 때만 강설 후 후보 허용(판정 기간 미승인), D18 기본 10개와 전체 페이지 조회 승인. QA UNKNOWN NDVI는 공식 식생 모집단에서 제외. D06 대표 일조일·시간창, D07 봄·가을 기본 강조, D10 품질/커버리지 임계값, D13 판단 기간은 미확정 유지.
- 구현: `GET /api/admin/analysis-snapshots/{snapshotId}/rankings?cardKind=...&limit=10&offset=0` 추가. 카드는 `SNOW_INSPECTION`, `LOW_SOLAR_ROUTE`, `HIGH_SOLAR_ROUTE`, `VEGETATION_ROUTE`를 모두 반환하고 대상은 SEGMENT다. `*_ROUTE` 명칭은 검증된 경로를 의미하지 않는다. 전체 READY V16 metric set에서 순위를 먼저 산출하고 그 뒤 페이지를 적용한다. limit 1–100, IDs 문자열, 정확한 비교값·stable ID 표시순서, 제외 segment/reason 및 집계 수, NDVI source/QA와 일조 analysis/time/terrain/trail evidence를 반환한다. snapshot GET 카드에는 상태·적격 수·전체 수·basis·policy version 및 1위 구간을 제공한다. R04 summary `aggregationId`는 `derived-v1` 대신 실제 READY metric-set UUID를 반환한다.
- 식생 적격: `quality_mask_status=VERIFIED`, `mean_status=verified`, 유한한 NDVI [-1,1]. QA UNKNOWN과 provisional/결측은 각각 제외 사유와 구간 ID를 보존한다. QA VERIFIED가 최종 평가 전체 기준을 자동 충족한다고 표현하지 않는다. 길이 가중 평균은 R04 서술 요약이고 평가 순위는 NDVI 원 지표 내림차순이다.
- 일조: 스냅샷에 AVAILABLE 단일 슬롯이 고정되고 분 값이 0≤minutes≤window일 때 `minutes/window`를 사용한다. 0분은 유효하다. 저일조 ASC, 고일조 DESC이며 D06/D10 미승인으로 `REFERENCE_ONLY`와 실제 snapshot window를 표시한다. 다중 슬롯은 합산하지 않는다. 강설은 실제 이벤트 근거가 없고 `source_unmapped`이므로 `BLOCKED`, 후보 0. 겨울/강설/일조 어느 것도 위험도·확률·결빙 여부로 표현하지 않는다.
- 재현성과 데이터베이스: V16 불변 집계만 읽고 GET에서 원천자료 재집계/외부 호출/저장 없음. R01 Gwanaksan의 기존 2026-01-08 09:00–10:00 snapshot `e412ffa1-0a81-41a4-9496-d3e7ca8b88ce`에 explicit R04 metric POST 1회가 최초 실행되어 metric set `39c89d01-22b2-4682-8e2b-612776ca5c90`를 추가했다. 반복 POST는 같은 ID를 반환했고 원천 분석/공개 자료는 변경하지 않았다.
- 실제 HTTP 및 R01 검산: 기존 서비스 주소 `http://127.0.0.1:15181`, 최신 backend JAR를 기존 bind mount 경로로 반영하고 backend만 재시작; backend/frontend/DB healthy. 관리자 인증 정상, 인증 없는 rankings는 401, 잘못된 cardKind는 400. 관악산 winter snapshot `367137a9-0950-4572-ad16-d0c18a50f209`: 291 구간, 99,819.69m, QA UNKNOWN 291, 공식 식생 순위 0. 북한산 winter snapshot `8e26a8cb-67b9-43ae-b021-979b2eafe244`: 523 구간, 182,266.62m, QA VERIFIED 523, 식생 적격 522(나머지 1은 `mean_status` 미검증), 길이 가중 NDVI SQL 0.338860499993. R04 숫자 모집단 522와 공식 순위 522는 QA 조건을 따로 적용해 일치했으며 QA count와 eligible count는 별도다.
- 대표값 독립 대조: 북한산 SQL 최상위 verified NDVI segment `399` = 0.5189675944568837, 길이 139.696512m, API 1위 및 source observedOn 2026-02-20·revision 1·fallback true·asset/algorithm/config 동일. 관악산 공식 식생 대상은 0이며, 기존 QA UNKNOWN 291개를 참고값으로만 유지. 일조 snapshot 291개 전부 확보; SQL 및 API 저일조 1위 segment `132`·0분, segment `175`와 공동 1위, 다음 segment `278`은 3위(1,1,3). 모의일 2026-01-08, KST 09:00–10:00, analysis ID `6e4c0f7727263affec904f1128641046063d6c1a7360d80f425e2d144df15b10`, exposure denominator 60분. 집계 길이 가중 잠재 일조 42.55627056분. `source_unmapped`를 강설 없음으로 간주하지 않았다.
- API 일관성/성능: snapshot, summary, segments, segment detail, rankings GET 성공. 두 산 요약이 1페이지/다른 offset에서도 유지되고 목록 segment ID와 상세 ID 일치. 북한산 ranking limit 10 offset 0/10에서 rank는 1/11로 이어져 전체 순위를 페이지화했다. 5회 반복 localhost median(ms): 관악산 snapshot 26.9, summary 20.6, list 33.6, detail 15.6, ranking 23.6; 북한산 각각 52.0, 16.9, 26.4, 7.5, 25.0. ranking은 snapshot별 bulk metric-set query 1회로 523개 이하를 처리하며 per-segment DB/API 호출 없음.
- 테스트: `backend/.\gradlew.bat --offline spotlessApply spotlessCheck test build` PASS. exact tie(1,1,3), -0.0/0.0 공동 순위 단위 테스트 추가. 실제 API로 QA/미산출/강설 unknown/단일 슬롯/페이지/인증 오류 검증. `git diff --check` PASS. 새 마이그레이션 불필요. R01 Docker 상태 조회/배포는 관리자 승인 샌드박스에서 수행했고 DB/volume 재초기화 없음.
- 변경 파일: `AnalysisSnapshotRankingService.java` 신규(고정 집계의 후보·순위·제외 근거), `AnalysisSnapshotController.java` rankings GET, `AnalysisSnapshotResponse.java` 카드 요약 계약, `AnalysisSnapshotService.java` 카드 연결 및 실제 metric-set ID, `AnalysisSnapshotRankingServiceTest.java` tie/signed-zero 검산, `01-decisions.md` 승인 범위, `04-data-api-contract.md` 응답 계약.
- 미확정/제약: QA VERIFIED 및 verified mean은 이 구현에서 사용한 식생 게이트이며 추가 픽셀 커버리지 임계값은 없다. 일조 순위는 명시 고정된 단일 창의 참고 순위이지 운영 기본/전일 순위가 아니다. 강설 확인 기간·예보 기준 미승인으로 현재 강설 카드 후보는 산출되지 않는다. 봄/가을 강조, 공통 점수, R08 실제 경로, 다중 슬롯 순위는 범위 밖 또는 미확정이다.
- R06 인계: rankings API의 카드 kind/status/eligibility/reasons/rankBasis/unit/top candidate와 페이지 결과를 사용한다. 경로 후보는 아직 없고, D06/D07/D10/D13 미승인 제한과 snapshot `aggregationId`/`aggregationVersion`을 화면에 유지한다. 평가 점수·위험 라벨을 만들지 않는다.

## R06 — 2026-12-11 산별 대시보드 및 지도 연동

- 상태: 부분 완료. 프론트엔드 구현, 정적 검사, R01 실제 API 검증은 PASS. 세 해상도 브라우저 조작·스크린샷 및 콘솔/네트워크 검증은 Chrome DevTools CLI 시작 오류로 NOT_RUN이므로 이 기록으로 R06 전체 완료를 선언하지 않는다. 사용자가 미검증으로 기록하고 마무리하도록 지시했다.
- 기준: 브랜치 `feat/#25-mountain-environment-analysis`; R06 시작 HEAD와 기존 작업 상태는 작업 시작 시 보존 확인. V1~V16, R03 snapshot, R04 READY metric set, R05 ranking 정책은 변경하지 않았다. 기존 미추적 analysis/docs 파일은 삭제·초기화하지 않았다.
- 구현: 기존 산 선택 화면과 OpenLayers 지도에 관리자 인증 기반 스냅샷 조회 흐름을 연결했다. 현재 KST 날짜/계절을 기본으로 요청하고 날짜와 시작 시각은 고급 조건에서만 선택한다. 산/조건 변경 시 이전 응답을 숨기고 요청을 취소하며, 세션 내 같은 컨텍스트의 snapshot ID를 재사용한다. 집계는 React 렌더링 밖에서 한 번 요청하고 READY 결과를 다시 읽는다. 기존 READY 집계/스냅샷은 sessionStorage 컨텍스트 캐시로 재사용한다.
- API: `POST /api/admin/mountains/{mountainId}/analysis-snapshots`, `GET /api/admin/analysis-snapshots/{snapshotId}`, `POST /api/admin/analysis-snapshots/{snapshotId}/metrics`(NOT_COMPUTED일 때만), `GET .../{snapshotId}/summary`, `GET .../{snapshotId}/segments?limit=1000&offset=0`, `GET .../{snapshotId}/segments/{segmentId}`, `GET .../{snapshotId}/rankings?cardKind=...&limit=10&offset=...`를 사용한다. 관리자 세션/CSRF는 기존 `useAdminSession`을 재사용한다. 요약, 순위, 목록, 상세는 같은 `snapshotId`와 READY `aggregationId`를 사용한다.
- 지도 일관성: GeoJSON FeatureCollection에 additive `sourceVersion`을 제공한다. 기존 스냅샷 생성과 같은 정렬·필드(`id|source_version|geometry_signature|length_m`) 및 SHA-256 해시를 사용하고 Geometry 및 버전 조회는 repeatable-read에서 실행한다. 지도 버전, 구간 수, ID 집합이 스냅샷과 모두 맞을 때만 순위 후보 오버레이 및 지도 기반 상세 선택을 허용한다. NDVI map layer는 snapshot `assetId`와 일치하는 raster asset만 사용한다. 구간 선택 스타일과 OpenLayers 직접 클릭을 유지한다.
- 카드/표현: 4개 R05 카드의 backend status, eligible count, ranking basis, 공동 순위/페이지 결과, exclusion reason 및 evidence를 표시한다. 강설 `BLOCKED`, 단일 고정 시간창 일조 `REFERENCE_ONLY`, QA UNKNOWN 식생 순위 제외를 그대로 전달한다. 후보는 구간(segment) 순위로 표기하고 경로, 공통 점수, 안전/위험 등급으로 표현하지 않는다. 지도 색상은 선택 카드 API의 상위 10개 상대 순위에 한정하고 범례에서 안전등급이 아님을 고지한다. R04 참고 평균과 R05 공식 모집단은 직접 비교 불가로 표시한다.
- 실제 HTTP 검증: R01 `http://127.0.0.1:15181`, V16 유지, backend/frontend/DB healthy. 관리자 로그인/CSRF 로그인 성공, 인증 없는 summary는 401. 실환경 새 스냅샷 및 READY 집계가 산별 1건씩 생성됐다(관악산 `d73d5681-395b-4f3c-83fb-4bdfb12e4cb6` / aggregation `62113556-b04c-47b2-95b4-f3561d287ebc`; 북한산 `07da6046-168e-4d27-a756-7d18d5775055` / aggregation `dd5e6a60-54f5-460a-b104-1c5df099776e`). 이전 스냅샷과 원천자료를 삭제·수정하지 않았다.
- 실제 수치 대조: 새 관악산 스냅샷 291/291 구간, NDVI 수치 279, weighted mean `0.4936847260897133`, 확보 길이 비율 `0.9836225406783058`, QA UNKNOWN, 공식 식생 0. 북한산 523/523, 수치 522, weighted mean `0.3388604999934833`, 비율 `0.9996065514521152`, QA VERIFIED, 공식 식생 522; segment 399가 rank 1, `0.5189675944568837`. 양 산 모두 public GeoJSON `sourceVersion`과 snapshot `sourceRefs.trails.version` 일치. limit 10/offset 10 목록의 10개와 개별 상세 API 응답을 확인했다.
- 카드 실제 결과: 기존 일조 snapshot `e412ffa1-0a81-41a4-9496-d3e7ca8b88ce`에서 SNOW `BLOCKED` / `SNOW_EVIDENCE_SOURCE_UNMAPPED` / 후보 0, 저·고일조 모두 `REFERENCE_ONLY` / 291, vegetation `UNAVAILABLE` / `NO_VERIFIED_NDVI` / 0. 단일 시간창 외 전체 일조 결과로 확대하지 않았다.
- 문제 및 수정: 실제 snapshot 생성 API가 R05 `AnalysisSnapshotRankingService.cards`에서 `Long totalCount`를 `Integer`로 직접 cast해 500을 반환하는 결함을 재현했다. count 필드를 `Number.intValue()`로 읽도록 수정했고 백엔드 재빌드 후 새 snapshot→metrics→summary→rankings 흐름을 통과했다.
- 검증 PASS: `frontend`: `corepack pnpm lint`, `format:check`, `typecheck`, `build`. `backend`: `.\gradlew.bat spotlessCheck test build`. Trail version hash 대조, 전체 구간 수, summary, detail, 4종 rankings, 미인증 401, 실제 V16 READY aggregation 확인. `git diff --check` 최종 실행 필요.
- 브라우저 NOT_RUN: IDE에서 제공한 `chrome-devtools.cmd list_pages`가 `uv_os_get_passwd returned ENOMEM`로 실패하고 CLI를 다시 받아도 재현됐다. 스킬의 안내에 따라 다른 브라우저/CLI를 탐색하지 않았고, 사용자가 브라우저를 미검증으로 기록하고 마무리하라고 지시했다. 2560×1600, 1920×1080, 1440×900 캡처 경로 없음. 로그인 화면 조작, 카드/페이지 클릭, 직접 지도 클릭, 레이어 전환, 콘솔·네트워크 검증도 NOT_RUN.
- 빌드 주의: Vite build 성공. 기존 OpenLayers/GeoTIFF vendor chunk가 minify 이후 500KB 초과 경고를 냈다. R06에서 라이브러리/코드 분할은 추가하지 않았다.
- 변경 파일: `frontend/src/app/App.tsx`, `frontend/src/features/analysis/snapshotAnalysis.ts`, `frontend/src/features/analysis/AnalysisDashboard.tsx`, `frontend/src/features/analysis/analysis-dashboard.css`, `frontend/src/features/map/TrailMap.tsx`, `frontend/src/features/trail/trails.ts`, `backend/src/main/java/org/ridgelens/trail/dto/TrailCollectionResponse.java`, `backend/src/main/java/org/ridgelens/trail/repository/TrailRepository.java`, `backend/src/main/java/org/ridgelens/trail/service/TrailService.java`, `backend/src/main/java/org/ridgelens/analysis/snapshot/service/AnalysisSnapshotRankingService.java`.
- 남은 항목: 화면 크기별 브라우저 실물 확인과 스크린샷, 브라우저 상에서 빠른 산 전환·목록/지도 상호작용·콘솔/네트워크 확인. 그 외 현 자료 제약으로 강설은 BLOCKED, 일조는 단일 슬롯 REFERENCE_ONLY, D06/D07/D10/D13 미확정이다. R07 범위 경로 분석은 하지 않았다.

## R06 잔여 브라우저 검증 — 2026-12-11

- 기존 검증 수단 재확인: Chrome DevTools CLI는 이전 오류 때문에 재실행하지 않았다. 연결된 브라우저 자동화 MCP 도구가 없고, `frontend/node_modules/.pnpm` 및 저장소 검색에 Playwright/Puppeteer/Selenium 패키지·스크립트가 없다. 전역 Node 모듈에도 해당 패키지가 없으며 Python `playwright`, `selenium` import 탐색 결과 모두 미설치, ChromeDriver/EdgeDriver/GeckoDriver 실행 파일도 PATH에서 찾지 못했다. 브라우저 캐시 경로에도 Playwright 브라우저가 없다. 사용자 지침에 따라 패키지·브라우저 드라이버는 설치하지 않았다.
- R01 재확인: `ridgelens-r01-live` frontend/backend/DB 모두 healthy, `http://127.0.0.1:15181`와 `/api/mountains` 응답 200. 기존 실제 API 및 프론트엔드 이미지 배포 상태는 유지.
- 브라우저 완료 상태: NOT_RUN. 로그인 조작, 산 전환의 실제 렌더 확인, 카드·페이지 선택, OpenLayers 선 클릭, 선택 상세 동기화, 빠른 전환 응답 순서, 조건 변경, 브라우저 콘솔/네트워크, 2560×1600·1920×1080·1440×900 시각 검증 모두 미수행. 캡처 파일을 만들지 않았으므로 스크린샷 경로는 없다. R06 전체 완료 기준은 미충족 상태다.
- 대체 수단 수동 절차: Chrome에서 `http://127.0.0.1:15181` 열기 → 기존 관리자 계정으로 로그인 → 각 viewport 2560×1600, 1920×1080, 1440×900에서 산별 화면 캡처. 관악산에서 291개·279개 NDVI 수치·QA UNKNOWN 및 공식 식생 순위 0, 강설 BLOCKED, 고정 단일 시간창 일조 REFERENCE_ONLY 표시를 확인한다. 북한산으로 바꿔 523개·522개 식생 적격·구간 399 1위 표시를 확인한다. 순위 후보를 눌러 지도 하이라이트와 상세 ID를 비교한 뒤 지도 선형을 직접 눌러 같은 ID로 목록/상세가 바뀌는지 확인한다. 그 사이 산을 빠르게 왕복하고 결과가 이전 산으로 되돌아가지 않는지 확인한다. 고급 조건에서 날짜/시각을 변경하고 고정된 스냅샷 조건이 바뀌는지 확인한다. Console 및 Network에서 오류·실패 요청을 기록한다. 권장 캡처 파일명은 `data/verification/r06/screenshots/gwanaksan-2560x1600.png`, `bukhansan-2560x1600.png`, 각 해상도별 동일 패턴이며, 이번 실행에서는 생성되지 않았다.

## 기본 개발 환경 데이터 이관 검증 — 2026-12-11

- 범위/기준: 브랜치 `feat/#25-mountain-environment-analysis`, 실제 HEAD `69435348b75cf1c6f59ffebc6972ccd266286c59`. 시작 당시 이미 존재하던 backend/frontend 수정, `analysis/ndvi-refresh-verification.md`, 미추적 codex 문서는 보존했다. V1~V16, 분석 알고리즘, 평가 정책 및 원본 DB 포인터는 수정하지 않았다.
- Compose 차이: 두 환경 모두 PostgreSQL `postgis/postgis:17-3.5`, 동일한 내부 서비스 연결 및 `backend/Dockerfile`, `frontend/Dockerfile`을 사용한다. 기본 frontend 포트는 5173, DB는 5433이고 `ridge-lens_*` 볼륨을 쓴다. R01은 frontend 15181, 별도 `ridgelens-r01-live_*` 볼륨을 쓰며 backend 이미지 태그 및 `backend/build/libs/ridge-lens.jar:/app/ridge-lens.jar:ro` bind mount, Worker의 `analysis`, `data`, R01 output bind mount가 추가된다. 기본 Worker는 `operations` profile에 있어 일반 `up`에서는 시작하지 않는다. R01 replay 설정에는 STAC replay 서비스가 추가된다. 양쪽 컨테이너의 내부 raster/operations 경로는 각각 `/var/lib/ridgelens/rasters`, `/var/lib/ridgelens/operations`로 같다.
- 이관 전 실제 건수: R01 원본 2산, 관악산 291구간/99,819.69m, 북한산 523구간/182,266.62m(총 814), 관리자 활성 1, raster asset 6, NDVI 통계 2,210, 일조 통계 7,798, publication 6 / history 16, 스냅샷 26, metric set 9, metric segment 3,315, STAC 5 / mountain-STAC 연결 10, 현장점검·점검 revision 0, 작업 6건 모두 SUCCEEDED. 모든 READY 집계 9개가 해당 스냅샷 전체 구간 수(291 또는 523)를 포함했다. 이전 기록의 25 snapshot/8 set보다 최신 원본에 각각 1개씩 더 있어 현재 값을 기준으로 기록한다.
- 기존 기본 DB는 1산(관악산), 등산로 0, 활성 관리자 1, raster/NDVI/일조/publication 0, snapshot 2, metric set 2, metric segment 0이었다. 기본 raster 및 operations 볼륨은 비어 있었고 기본 DB는 `pg_dump -Fc` 백업 후 중지했다. 기존 기본 named volumes를 삭제·초기화하거나 R01 자료를 그 볼륨에 직접 병합하지 않았다.
- 백업: 무시 경로 Git에서 제외한 로컬 백업 디렉터리. R01 DB 덤프 1,359,467 bytes, 기본 DB 덤프 88,128 bytes, R01 raster archive 15,125,566 bytes, operations archive 83,106 bytes. `SHA256SUMS.txt`에 덤프·아카이브 체크섬 기록. 별도 파일 manifest 비교에서 원본과 임시 복원본 raster 6개 및 operations 7개의 상대 경로·SHA-256 차이 0건. R01 raster 6개 모두 DB `storage_key`/sha256과 실제 복원 컨테이너 파일 체크섬 일치. publication이 참조하는 6개 `jobId`의 `result.json` 모두 존재.
- 복원 방식: 별도 Compose 프로젝트 `ridge-lens-migration-check`의 새 named volumes에만 복원했다. 최초 대상 이미지가 PostGIS 시스템 schema를 미리 만든 상태여서 새 대상 DB를 `template0`에서 다시 만들고, R01 custom dump를 `--no-owner --no-acl`로 복원했다. 이 과정에서 원본 R01 및 기존 기본 DB/볼륨에는 쓰지 않았다. 새로 복원된 DB에서 Flyway V1~V16 이력 16건 모두 success, V14 checksum `-1666822519`, V15 `383969818`, V16 `-13168950`; backend 기동 로그는 `Successfully validated 16 migrations`, current version 16을 확인했다. `flyway repair`는 실행하지 않았다.
- DB 보존: 복원 후 FK 34개 및 public index 50개로 원본과 일치, trail sequence `814|is_called=true`도 원본과 일치했다. 9개 READY aggregation detail과 snapshot membership이 모두 일치했다. 6개 publication target 및 revision, 16개 공개 이력, snapshot/aggregation UUID를 그대로 보존했다.
- 애플리케이션: 원본 Compose Dockerfile을 사용하는 임시 Compose project를 build/start해 DB/backend/frontend healthy를 확인했다. backend bind mount 없이 현 저장소 source를 Dockerfile로 빌드했으며, 컨테이너 frontend `App.tsx` SHA-256이 현재 저장소와 일치했다. `localhost:5173` 포트에서도 임시 볼륨을 연결한 기본 Compose 실행으로 테스트 후, 검증 컨테이너는 `stop`해 볼륨을 보존했다. 원본 R01 frontend/backend는 재개되어 15181에서 healthy 및 `/api/mountains` 200 확인. 기존 기본 프로젝트 컨테이너는 중지 상태다.
- HTTP 검증 PASS: 임시 기본 Compose 기준 `GET /` 200, 산 목록 2개, 관악산/북한산 GeoJSON 각각 291/523 features. 관리자 로그인 성공(인증 정보는 기록하지 않음); 비인증 admin session GET은 401. NDVI `Range: bytes=0-1023` 응답 206, `Content-Range bytes 0-1023/2368544`, content length 1024. 기존 sunlight `2026-01-08 09:00~10:00 KST` API에서 291구간 응답. 요약 API에서 관악산 수치 279, 길이 가중 NDVI `0.4936847260897133`, 수치 확보 길이 비율 `0.9836225406783058`, QA UNKNOWN 291; 북한산 수치 522, 길이 가중 NDVI `0.3388604999934833`, 비율 `0.9996065514521152`, QA VERIFIED 523. 요약과 pagination offset 0/50 모두 전체 291/523 모집단 유지. Bukhansan 식생 순위 eligible 522, 1위 segment 399, value `0.5189675944568837`. 기존 Gwanaksan pinned sunlight snapshot에서 summary READY 단일 시간 슬롯 1개, 저·고일조 순위 모두 `REFERENCE_ONLY`; 강설 순위 `BLOCKED / SNOW_EVIDENCE_SOURCE_UNMAPPED` 확인. 관악산 QA UNKNOWN은 공식 식생 순위에서 제외된 상태 유지.
- 실행/종료: `docker compose ... config --quiet`, 임시 프로젝트 `up -d --build --wait`, HTTP 및 PostgreSQL 검증 PASS. `git diff --check` PASS. 브라우저 시각 검증은 하지 않았다. 검증 후 임시 컨테이너만 stop했고 새 복원 볼륨은 유지한다. 원본 R01 app은 기존 상태로 다시 healthy다.
- 현재 제한/전환: `compose.yaml`의 기본 volume target은 아직 기존 `ridge-lens_*`로 남아 있고, 따라서 저장소 루트의 평범한 `docker compose up -d --build`는 여전히 원래 기본 DB를 사용한다. `localhost:5173` 검증은 `-p ridge-lens-migration-check`의 별도 프로젝트에서 확인한 것이며 실제 기본 프로젝트 cutover가 아니다. 다음 안전한 전환은 승인 후 `compose.yaml`의 3개 volume을 검증된 `ridge-lens-migration-check_*` external volumes에 연결하고, R01 및 임시 스택을 중지한 뒤 기본 `ridge-lens` 서비스만 그 볼륨을 사용하게 하는 것이다. 기존 기본 `ridge-lens_*` 및 원본 R01 볼륨은 보존한다. 외부 volume 연결/기본 target 변경은 이번 작업에서 수행하지 않았다.
- 문서/파일: `README.md`에 Flyway와 실자료 적재 차이, 기본/R01 볼륨, Worker profile, 백업·복원·down/down -v 주의를 추가했다. 백업·manifest·staging compose 파일은 `.gitignore` 대상 `data/verification/ridge-lens-integration/`에만 생성했다. 제품 코드, migration 및 root `compose.yaml` 변경 없음. R07 진행하지 않음.

## 기본 Compose 실자료 전환 — 승인 후 검증 — 2026-12-11

- 승인: 사용자가 복원·검증된 임시 볼륨을 기본 Compose에 연결하는 전환을 명시 승인했다.
- 변경: root `compose.yaml`의 세 volume key를 external volume으로 설정했다. 대상은 `ridge-lens-migration-check_postgis-data`, `ridge-lens-migration-check_raster-data`, `ridge-lens-migration-check_operations-data`다. 기존 기본 `ridge-lens_*`와 원본 `ridgelens-r01-live_*`는 삭제·초기화하지 않았다. `docker compose config --quiet` PASS.
- 기본 명령: 저장소 루트의 `docker compose up -d --build --wait` PASS. `ridge-lens-db-1`, `ridge-lens-backend-1`, `ridge-lens-frontend-1` 모두 healthy; DB `127.0.0.1:5433`, frontend `127.0.0.1:5173`. root DB/backend 실제 mount inspect에서 세 검증된 볼륨 이름 및 기존 내부 경로가 확인됐다. Compose가 예전 `ridge-lens_*` 볼륨은 설정 불일치로 사용하지 않고 남긴다고 알림; 해당 볼륨은 그대로 보존.
- Flyway/실자료: backend 로그 `Successfully validated 16 migrations`, schema current version 16. DB 조회는 2 mountains, 814 trails, raster assets 6, NDVI 2,210, sunlight 7,798, snapshots 26, metric sets 9, metric segments 3,315, successful Flyway rows 16. 관악산 291/99,819.69m, 북한산 523/182,266.62m.
- localhost API: GET `/` 200, `/api/mountains`에 관악산·북한산, trails GeoJSON 291/523. 인증 로그인 성공. `GET` snapshot summary/list 확인: 관악산 279 NDVI 수치/길이 가중 평균 `0.4936847260897133`/확보 비율 `0.9836225406783058`/QA UNKNOWN 291; 북한산 522 수치/평균 `0.3388604999934833`/비율 `0.9996065514521152`/QA VERIFIED 523. Offset 0/50 모두 전체 모집단 291/523 유지. 북한산 공식 식생 522개, 1위 segment 399 (`0.5189675944568837`). 강설 `BLOCKED / SNOW_EVIDENCE_SOURCE_UNMAPPED`, 고정 단일 시간창 일조 저·고 노출 순위 `REFERENCE_ONLY`. NDVI Range는 206, bytes 0–1023 / file size 2,368,544 응답.
- 소스 이미지: root frontend 컨테이너를 방금 빌드한 이미지로 강제 재생성했다. 컨테이너 `App.tsx` SHA-256과 workspace 파일이 일치하고, 기본 URL 응답 및 API proxy가 정상.
- 백업/복구: 이전 단계에서 만든 Git에서 제외한 로컬 백업 디렉터리가 복구 지점이다. 임시 복원 볼륨을 그대로 기본 서비스가 사용하므로 DB·래스터·작업 파일을 재복사하지 않았다. 복원 파일 manifest 일치, 공개 job result 6/6, FK 34, index 50, trail sequence `814|true` 검증을 유지.
- 원본 환경: R01 `15181` frontend/backend/DB를 다시 healthy 상태로 유지했다. R01은 독립된 원본 볼륨을 사용하고, 기본 서비스는 복원된 별도 볼륨을 사용한다.
- 검증 범위: `docker compose up -d --build --wait`, `docker compose config --quiet`, API/DB/Flyway/Range 검증 및 `git diff --check` PASS. 브라우저 시각 검증과 해상도별 스크린샷은 이번 전환 범위에서 하지 않았다. R07 미진행.
- 문서/파일: `compose.yaml`, `README.md`, 본 진행 기록. 기존 코드 수정과 사용자 변경사항은 보존. 커밋·푸시·PR 없음.
## 이슈 #25 머지 전 최종 검토

- 비교 기준은 `dev`/`origin/dev`의 `28b8ba9`와 기능 브랜치 `32350da`다. 기존 7개 커밋, 27개 파일을 비교했다. 커밋에 로컬 external 볼륨 연결, 실제 .env, 백업 ZIP 또는 DB 덤프는 없었다.
- 화면은 sessionStorage 대신 현재 화면의 스냅샷을 재사용한다. 관리자 화면에서 공개·복원하면 새 스냅샷을 요청하고, 다른 탭에서 공개한 결과는 ‘최신 분석 불러오기’로 갱신한다. 전체 구간은 페이지당 1,000개씩 읽어 요약의 모집단과 대조한다.
- 백엔드 spotlessCheck, test, build와 프론트엔드 lint, format:check, typecheck, build 통과. 커밋된 Compose를 새 볼륨에서 실행해 세 서비스 healthy, Flyway V1~V16, 산 목록 및 미인증 HTTP 401을 확인했다.
- 격리 SQL 트랜잭션에서 스냅샷 UPDATE 및 READY 집계 DELETE는 차단됐고, 확정된 스냅샷의 구간 참조 INSERT는 허용됐다. 합성 자료를 롤백했다. 멤버십 확정 보호와 회귀 시험이 필요하다.
- 추적된 백엔드 테스트는 WeatherTest뿐이다. 스냅샷, 집계, 순위 전용 자동 회귀 테스트와 정책·선행연구 문서가 커밋에서 누락돼 있다. 브라우저 갱신, 대용량 페이지 조회, 지도 클릭, 빠른 산 전환 및 화면 크기별 검증은 미수행이다. 다중 일조 슬롯은 공간 지지집합 근거 부족으로 차단 상태이며 D06/D07/D10/D13은 미확정이다.

## #25 V17 및 머지 전 보완 — 2026-12-14

- 기준: 기능 브랜치 HEAD `32350da`. 기존 프론트엔드 미커밋 변경 3개를 보존했다. R07 이후 구현은 진행하지 않았다.
- 기존 V15 구간 참조에 사후 INSERT가 가능했다. V17은 `segments_sealed`를 한 번만 전환하도록 하고, 지연 제약 트리거로 미확정 스냅샷의 COMMIT을 차단한다. 구간 INSERT가 부모 행을 잠그며, 미확정 부모가 다른 트랜잭션에 공개되기 전에 확정되므로 외부 트랜잭션이 구간을 끼워 넣을 수 없다. 집계는 확정 참조만 읽고 READY 전환에 전체 모집단을 요구한다. 기존 REPEATABLE READ를 유지하고 PostgreSQL SQLSTATE 40001만 새 트랜잭션으로 최대 두 번 재시도한다.
- V16 이관은 기록된 구간 수·산 소속 및 모든 READY 구간 ID 집합을 확인했다. 복원 DB 불일치 0건, V17 적용 후 미확정 0건. V14~V16과 체크섬을 보존했고 Flyway repair를 실행하지 않았다. 일관성 오류 시 표시된 UUID로 원래 스냅샷과 백업을 대조하는 복구 절차는 API 계약 문서에 있다.
- 데이터 지문 비교 PASS. 기존 스냅샷 28, 구간 참조 10,004, 집계 세트 11, 집계 상세 4,129, 래스터 메타데이터 6의 V17 전후 지문이 일치했다(`segments_sealed` 제외). 복원 래스터/작업 파일도 읽기 전용 SHA-256 지문 일치. 기본·R01·복원 볼륨을 삭제하거나 초기화하지 않았다. 기준 확인 후 HTTP와 브라우저 기능 검증을 위해 새 분석 스냅샷·집계를 정상 API 경로로 추가했다.
- `docker compose config --quiet`와 공통 파일 단독 config PASS. 로컬 external 연결은 Git 제외 `compose.override.yaml`로 이동했다. 새 Compose 프로젝트에서 PostGIS 17 기반 V1~V17 모두 success, seed 산 목록 200. 기존 복원 환경은 `http://localhost:5173`에서 DB·백엔드·프론트엔드 healthy. 신규 검증용 서비스와 로컬 격리 테스트 DB만 종료하고 볼륨은 보존했다.
- 백엔드 `.\gradlew.bat --offline spotlessApply spotlessCheck test build` PASS. PostgreSQL 18/PostGIS 격리 스키마 통합 7건, 순위 서비스 단위 1건, 기존 기상 3건으로 총 11건 통과, 실패 및 건너뜀 0건. 검증 범위는 최초 생성, 멱등·동시 생성, 확정 후 INSERT/UPDATE/DELETE, 미확정 집계·COMMIT 차단, 실패 전체 롤백, V16 이관 실패/성공, 전체 집계·READY·재사용·원천 변경 독립성·대상 외 행 거부·불변성, 길이 가중 평균 기대 0.5, 결측 null, VERIFIED/UNKNOWN/범위 밖 NDVI, 1·1·3 및 전역 순위, BLOCKED·REFERENCE_ONLY다. CI는 전용 PostGIS 17 서비스를 사용하도록 갱신했다.
- 복원 HTTP PASS. 미인증 401, 로그인 헤더 누락 및 CSRF 누락 403, 관리자 로그인과 CSRF 포함 POST 성공. 관악산 291구간·식생 적격 0, 북한산 523구간·식생 적격 522·1위 구간 399. 집계 재요청 UUID 재사용, 페이지 합계와 고유 ID 수 일치, 지도 후보 목록과 상세 응답 일치. 기존 단일 시간창 스냅샷과 READY UUID를 재사용해 저·고일조 REFERENCE_ONLY를 확인했다.
- 컨테이너의 `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` PASS. Vite 청크 크기 경고 1건. 격리 Chrome에서 오래된 sessionStorage, 공개·복원 갱신 신호, 1,001개 합성 구간(두 페이지), 요약 불일치 오류, 이전 산 지연 응답 차단을 확인했다. 복원 환경의 실제 브라우저에서는 북한산 순위 399 선택 → 지도 라벨·상세 일치, 지도에서 369 선택 → 상세, '최신 분석 불러오기' 후 새 스냅샷 ID를 확인했다.
- 남은 수동 확인: 실제 관리자 공개·복원 작업은 격리 Chrome에서 갱신 신호로 대체했다. 운영 방식으로 재현하려면 별도 테스트 자료를 등록한 환경에서 관리자 공개 후 지도 스냅샷 ID와 영상 관측일을 확인하고, 이전 공개본을 복원한 뒤 두 값이 다시 바뀌는지 확인한다. 해상도별 시각 비교와 대상 환경에서의 GitHub Actions 실행은 미수행이다.
- 공유 문서에는 R00~R16, 진행 기록, 데이터/API 계약, 평가 초안과 선행연구를 포함한다. 일부 출판사 페이지는 직접 접근에 제한이 있어 공개 서지 및 기존 참고 자료를 함께 검토했다. 지표의 연구 배경과 RidgeLens 정책 승인 상태를 구분했다. 로컬 설정·원본·백업·인증 정보는 Git 제외 상태를 유지했다.

## R07 · 2026-12-14 · 구현 및 검산 완료, 실경로 검수 보류

- 기준은 `feat/#27-trail-route-analysis`와 로컬 dev 공통 `523533d` (#25, PR #26). R03~06의 V17 봉인·집계·구간 순위 및 환경 평가 정책을 유지했다. 기존 *_ROUTE 카드는 구간 순위다. 경로 테이블이나 활성 등산로 버전 포인터가 없어 AnalysisSnapshotRepository.trails와 동일하게 산별 전체 행을 조회한다. 각 산의 source_version은 1개였다. 여러 버전 병존 시 활성 집합 계약을 먼저 확정해야 한다.
- 변경 파일은 `scripts/route-topology.sql`, `backend/src/main/resources/db/migration/V18__trail_routes.sql`, `backend/src/main/java/org/ridgelens/route/{RouteController,RouteService}.java`, 기존 `SnapshotPostgisTest.java`다. 원본 및 확정 결과 수정 없음. 별도 환경변수·의존성·FE 변경 없음.

### 실자료 근거

로컬 복원 DB에서 `psql -v mountain=gwanaksan -f scripts/route-topology.sql` 및 bukhansan으로 읽기 전용 실행. forest-trails 버전은 각각 2016-12-31-gwanaksan-v1, 2016-12-31-bukhansan-v1. 7개 원천 ZIP의 15개 PRJ는 동일한 ITRF2000 TM 중부원점(GRS80, 127°, 38°, 200000/600000m). 설명 자료에 2007~10 GPS 및 2015~16 지자체 자료, 정량 위치 정확도 미기재. PMNTN_CNRL은 양쪽 모두 비어 있고 이름이 있는 구간은 187/257개다. 최신 통제·출입구·공식 연속 경로 근거는 미확보다.

|산|구간 / 정확히 일치하는 좌표로 묶은 노드|연결 성분 / 차수 1 노드|독립 순환 수 E−V+C|내부 교차 / 끝점-선 내부 쌍|동일 원천 분할 행|차수 1에서 가장 가까운 다른 노드 거리 m (최소 / Q1 / 중앙 / Q3 / 최대)|
|---|---|---|---|---|---|---|
|관악산|291 / 232|6 / 62|65|13 / 18|0|0 / 81.372 / 153.482 / 225.658 / 876.465|
|북한산|523 / 417|3 / 116|109|1 / 2|25|0.0001 / 30.976 / 54.824 / 150.120 / 877.358|

- 두 산 모두 무효·빈 도형, 비단순선, 중복·역방향 중복, AOI 밖 0건. 관악산 210 끝과 267 시작은 위도 37.44328196891757 / 37.44328196891753으로 geography 0m여도 다르다. 북한산 335→590은 0.0001m다. 모두 API 400을 확인했다. 근접 거리 분포는 통행 연결의 증거가 아니다.
- 격리 DB에 ID·출처·도형을 복사해 두 구간씩 FORWARD 초안으로만 대조했다. 관악산 1→86 접점 (126.97437278218173,37.44757320661633), 원천 합과 API 모두 859.1606567506028m. 북한산 293→292 접점 (126.98220472515771,37.6128267763263), 양쪽 415.7721623450737m. 네 도형 전체 좌표·순서·구간 길이 일치. topologyVersion은 각각 `4680f5f22217db3fb484deb02985b45b9f6233397736d1329a912ae96f376176`, `0f5d61f1e6092e6ac97e1cae7a41b0bf0aa4f690e2ab2684bc523255202f73a3`.

### 관리자 계약 및 검증

- GET `/api/admin/mountains/{mountain}/routes`의 topologyVersion(정렬한 구간 ID·출처·도형·길이 SHA-256), endpoints의 문자열 segmentId 및 startNode/endNode(EPSG:4326 Point HEXEWKB)를 사용한다. groups=[]는 미등록이다. 동일 URL POST에 topologyVersion, 신규 label 또는 기존 groupId, accessCondition, startNode, endNode, name, routeVersion(양의 정수), sourceRefs, members[{seq,segmentId,direction}]를 보내면 초안 UUID를 반환한다. 1부터 연속, FORWARD/REVERSE, 단일 원천 버전, 전체 구간만 허용한다. 반복 노드·구간, 보간·분할·교차 자동 연결은 지원하지 않는다.
- POST `.../routes/{routeId}/verify`에 topologyVersion, accessConfirmed=true, makeDefault를 보낸다. 검수자가 실제 근거와 접근 조건을 확인해야 한다. 산·버전별 기본 그룹은 명시 지정만 가능하다. 같은 그룹·이름의 상위 버전 검수 시 구버전은 RETIRED다. 원천 변경 시 조회에서 STALE로 처리하며 저장된 도형과 검수 기록을 유지한다. 후속 소비자는 DB status 단독 조회를 피하고 현재 topologyVersion과 VERIFIED를 함께 확인한다. groups[].routes[]의 routeId, routeVersion, lengthM, members.features(방향 적용 GeoJSON, seq·문자열 ID·길이·입출 노드·원천 버전)를 공유한다.
- `docker compose config --quiet`, 격리 PostGIS 17/3.5에서 `backend/gradlew.bat --offline spotlessApply spotlessCheck build` 성공. JUnit 12건 통과, 실패·건너뜀 0. V1~18 신규, V16→17→18 이관 및 Flyway validate, 기존 봉인·READY 참조 보존 확인. 실패 시 등록 트랜잭션 롤백, 배포 복구는 V18 테이블 보존 후 기존 앱 복귀 및 원인 교정. 삭제·repair 없음.
- 합성 100+200=300m, B→A 역방향 성공. D→C 방향 오류, 1m gap, 산·순번·그룹 불일치, 접근 미확인, 동일 경로 중복 검수, 오래된 버전 거부. 검수 0/1/2개 NO_VERIFIED_ROUTES / INSUFFICIENT_ROUTES / COMPARABLE, 교체·STALE 제외 확인. 로컬 전용 `data/verification/r07-check.py` 및 `data/verification/r07-http.log`(Git 제외)로 HTTP 401/403/404, 빈 목록, 등록·재조회, 잘못된 경로 400, 중복·버전 409 확인. 재검사 중 기존 Java 포트 점유를 정리하고 최신 JAR로 통과했다. 검증 컨테이너 ridge-r07-test 종료, 볼륨 보존.
- D14·D17은 제안 상태로 유지. D15 미승인으로 exact endpoint와 명시 검수만 적용. 현 기준 유지 또는 정확도·현장 표본 확보 후 거리별 검수 후보 범위를 별도 승인할 수 있다. 실제 gap은 근거 있는 연결 구간 및 길이 필요. 실검수 경로·비교 그룹 0개로 R08 실자료 비교 보류. 동일 조건의 서로 다른 검수 경로 2개 이상, D16 속도 승인 또는 명시 입력, 출발시각·공개 슬롯 확인 필요. R08·09, 실제 운영 배포, FE·브라우저·원격 CI는 수행하지 않았다.

## R07 추가 조사 · 원천 SHP와 DB 저장 좌표

- [원천자료 연결성 조사](R07-source-connectivity-audit.md)에 ZIP 7개 레이어 구성, 시설 표기, 원천 ID·좌표·거리와 민감도 및 원인 판정을 기록했다. R01 덤프의 814개 파트가 원천과 모두 일치했고 R07 미연결 끝점·성분 수를 재현했다. 현재 DB 조회는 Docker 엔진 연결 실패로 덤프 대조로 대체했다.
- 관악산 목계단 7655·7656은 시작·끝 미기재 상태지만 하나의 원천 선형 양끝과 일치한다. 북한산 원천 27101 멀티파트 사이의 0.834m 공백은 DB 변환 전부터 있었다. 실제 통행 연결과 원천 누락 여부는 미확인이다.
- 거리 0~5m는 가상 그래프에서만 계산했다. 관악산 성분 6→3, 북한산 3→2이며 북한산에는 같은 구간의 양끝을 묶는 후보도 포함된다. D15 승인이나 경로 등록에 적용하지 않았다. 산별 CSV와 원천 도형 SVG 3개는 로컬 `data/verification/r07-source/`에 있다.

## R07 최종 기술 검증 · 2026-12-14

- 기준 `feat/#27-trail-route-analysis` / `523533d`. Docker Desktop 재기동 후 기존 로컬 DB(V17)에 읽기 전용으로 접속했다. 관악산 291개·북한산 523개 전 행의 ID, 출처·버전·파트, EWKB, 원천 속성, 생성 시각이 R01 덤프와 일치했다. 생성 길이의 현 DB 재계산 불일치 0건. 전후 산출물 SHA-256 `dea9d2e63c4858d0d2da66c0847122209e81f7e043cbf9308074b9a1af603e2f` 동일. 등산로 814, 스냅샷 36, 스냅샷 구간 13,492, 집계 세트 19, 집계 상세 7,617의 지문을 검증했다.
- 접촉 18/19 차이는 관악산 DB 15–153(116200201/4295/0 ↔ 116200704/4433/0) 한 쌍이다. 동일 EWKB에서 PostGIS 3.5.2/GEOS 3.9.0은 `ST_Intersects=false`, DE-9IM `FF1FF0102`. Shapely/GEOS 3.14.1은 선형 쌍의 `intersects=True`, `F01FF0102`였다. PostGIS에서 DB 153 시작점과 상대 선의 평면 거리는 6.225×10⁻¹⁶°였다. 공간 연산 정밀도 차이로 재현했고 연결 노드 수에 적용하지 않았다.
- 원천 기준 1mm 이내는 관악산 147–153(2.79nm), 210–267(3.73nm), 북한산 335–590(0.1mm, 선 내부 교차도 존재)이다. 원천에 이미 있는 좌표 차이와 변환 오차는 비교 가능하나 실제 통행 단절의 구분에는 원천 정확도나 현장 근거가 필요하다. 가상 노드 병합에서 1mm 이내 자기 순환 0, 10cm에서 북한산 598, 3m에서 340·354·598. 합성 0.75mm 간격 두 개를 전이적으로 합치면 양끝 1.5mm인 선도 자기 순환이 된다.
- D15 선택지는 정확히 일치하는 끝점 사용 유지, 원천 근거가 있는 사례만 별도 검수, 또는 보정 알고리즘 사전 검증이다. 마지막 선택지는 정확도 검증, 원본·보정본 분리, 전이 병합 후 같은 구간 양끝 일치·순환 검사, 교차의 고도/통행 확인이 필요하다. 수치 정책 승인·적용 없음. 시설 속성 누락과 원천 선형 공백에 별도 증거를 유지한다. 계단 7655·7656은 시작·끝 미기재지만 기존 선형 양끝에 위치한다.
- 격리 PostgreSQL 18/PostGIS에서 V1–18, V16→17→18, `gradlew.bat --offline spotlessCheck build` JUnit 12건, 실패·건너뜀 0. 빈 클러스터 첫 실행은 PostGIS가 첫 테스트 스키마에 설치돼 후속 스키마가 geometry 타입을 찾지 못했고, CI 이미지처럼 격리 DB public에 PostGIS를 구성한 후 재검증했다. 독립 HTTP에서 인증·CSRF, 잘못된 등록 전체 롤백, 중복 경로 검수 충돌 시 기존 검수본 유지, 동시 요청 200/409, 새 버전 검수 및 기존 RETIRED, 원천 버전 변경 시 STALE과 기본·비교 제외, GeoJSON 순서·방향·거리 합을 확인했다.
- 잔여 무결성 문제는 API를 우회하는 직접 SQL 쓰기다. DB 소유자가 VERIFIED 경로의 구성 길이를 UPDATE할 수 있음을 격리 트랜잭션에서 재현하고 롤백했다. V18 제약은 FK·UNIQUE 등의 구조를 보호하고 순서·연속성·검수는 서비스에서 검증한다. 직접 쓰기 역할 제한 또는 확정 경로의 제약·불변성 강화 여부가 남아 있다.
- R08은 합성 자료에 한해 기술 구현 가능. 같은 그룹의 서로 다른 VERIFIED 경로 2개가 조회되는 것을 확인했고 R08 명세의 거리 3,000m, NDVI 0.6, 통과 60분, 일조 28분(7/15), 결측 슬롯 제외 시 확인 시간 50분, NDVI 결측 시 유효 길이 1/3을 독립 검산했다. 실제 비교에는 현장 근거가 있는 검수 경로와 동일 스냅샷·일조 슬롯, D10·D16·D17의 해당 조건이 필요하다. 운영 DB·원천·제품 코드와 R08·R09는 변경하지 않았다. 검증 스크립트와 비교 출력은 로컬 `data/verification/r07-final/`에 있다.

## R07 데이터 무결성 보완 · 2026-12-14

- 기존 로컬 DB는 V17, 기존 격리 DB는 V18 적용 성공(체크섬 `-241898337`)을 읽기 전용으로 확인했다. V18은 보존하고 `V19__protect_verified_trail_routes.sql`을 추가했다. `RouteService`는 DB와 경로 검증 함수를 공유한다. V19는 기존 원천·경로·스냅샷·집계 행을 갱신하지 않는다.
- V19는 VERIFIED 및 RETIRED 경로의 구성 INSERT/UPDATE/DELETE, 다른 경로로의 구성 이동, 구성 테이블 TRUNCATE를 차단한다. 경로 이름·그룹·버전·출처·검수 정보도 고정한다. 그룹 산·topologyVersion·출발·도착·접근 조건은 검수 이력이 생기면 고정하고 표시 이름, 기본 그룹 표시, 그룹 검수 기록 갱신은 허용한다. 스키마 검색 경로를 고정해 임시 테이블로 보호 규칙을 우회할 수 없게 했다.
- DRAFT와 그 구성은 편집 가능하다. 검수는 동일 산·원천 버전·방향·길이·도형·끝점과 1부터 연속한 순서를 확인한 후 확정한다. 구성 변경이 경로 행을 갱신하므로 오래된 REPEATABLE READ 스냅샷의 동시 검수는 롤백된다. 신규 버전 검수 시 기존 VERIFIED는 내용 변경 없이 RETIRED로 전환된다. STALE은 원천의 현재 서명과 비교하는 조회 상태를 유지한다.
- 권한 검토는 기존 배포 설정과 분리했다. 마이그레이션/객체 소유 역할, DDL과 TRUNCATE 권한이 없는 앱 역할, SELECT만 가능한 분석 역할로 분리할 수 있다. 앱 역할에는 R07 서비스가 실제로 쓰는 테이블과 열에만 권한을 부여한다. 임의 SQL 사용자에게 앱 역할을 공유하지 않는다. DB 소유자 또는 슈퍼유저의 트리거 비활성화와 DDL은 이 경계 밖이며, 상태 전이 권한이 있는 SQL 사용자는 유효한 초안을 직접 승인하거나 상태만 RETIRED로 바꿀 수 있다. 인증·CSRF·현장 근거 검수는 여전히 관리자 API와 운영 절차가 담당한다. 역할과 배포 설정은 변경하지 않았다.
- 격리 PostGIS 17에서 `gradlew.bat --offline spotlessApply spotlessCheck build` 성공. JUnit 기존 12건과 신규 1건 모두 통과. 신규 V1–V19 설치와 V18 데이터가 있는 스키마의 V19 업그레이드, Flyway validate, 기존 경로 구성 값과 V17 봉인·READY 참조 보존을 확인했다. 신규 회귀에서는 초안 구성 편집, 잘못된 초안의 직접 검수 차단, INSERT/UPDATE/DELETE 및 경로 이동·상태 복귀·TRUNCATE·임시 테이블 우회 차단, 기존 구성 보존과 신규 버전 검수를 검증했다. 동시 초안 편집 후 오래된 검수 스냅샷은 409였고 기본 그룹 지정도 롤백됐다. PostgreSQL 18 격리 DB의 독립 HTTP에서도 동시 검수 200/409, 실패 전체 롤백, RETIRED·STALE, 직접 구성 UPDATE 차단을 확인했다.
- 기존 로컬 DB에는 V19를 적용하지 않았다. 원천·스냅샷·기존 결과 및 D14–D17 결정 상태를 보존했고 Flyway repair는 실행하지 않았다. R08은 별도 요청 시 합성 자료로 기술 착수 가능하다. 실제 경로 비교는 실제 검수 경로와 동일 조건·자료 확보가 필요하다. R08·R09, 커밋·푸시·PR·머지는 수행하지 않았다.

## R08 · 2026-12-14 · 합성 자료 기술 검증 완료, 실제 경로 비교 보류

- 기준은 `feat/#27-trail-route-analysis` / `e98f3f4`. R07 등록·검수 API와 V19 보호 규칙을 재사용했다. 로컬 DB 읽기 전용 확인 결과 Flyway V17 성공(체크섬 `-1543525036`), 관악산 291구간·북한산 523구간이며 R07 경로 테이블은 아직 없다. PostGIS 17 격리 DB에서 검증했다. 새 마이그레이션·환경변수·의존성은 없다.
- [R08 API 계약](04-data-api-contract.md#r08-경로-비교-구현-계약)에 관리자 목록·카드 `GET /api/admin/analysis-snapshots/{snapshotId}/routes`, 상세 `GET .../routes/{routeId}`와 요청 조건을 기록했다. 경로 그룹·버전, 확정 집계 ID, 출발시각(KST), 명시 속도, 출처를 반환한다. `contextId`를 다시 보내면 비교 조건 변경 시 409를 받는다. 이상 경로·STALE·RETIRED는 순위에서 제외한다. R05 구간 카드의 응답은 기존 계약을 유지한다.
- `RouteAnalysisController`와 `RouteAnalysisService`가 R07의 그룹·버전 및 R03~04의 전체 구간 서명과 V16 READY 집계를 결합한다. `RouteExposure`에서 전체 거리, verified NDVI의 길이 가중평균과 유효 길이 비율, 순서대로 거리÷속도, 통과시각과 슬롯의 겹침×슬롯 노출비율을 계산한다. D14–D17은 기존 상태를 유지했다. 기본 속도·위험등급·복합 점수 없음. QA UNKNOWN 길이는 별도로 노출하고 NDVI 가중치에서 제외한다. 평균 경사는 검증된 데이터가 없어 null이다.
- R04 고정값에 포함되지 않던 시간대별 잠재 일조는 새 확정 집계를 만들 때에만 V16 불변 JSON에 `route_sunlight_slots`로 저장한다. 스냅샷 참조와 실제 공개 포인터, 같은 구간 서명과 지형 버전, 완전 커버리지 및 1시간 창이 확인된 슬롯만 고정하고, 한 경로 계산에서 서로 다른 run을 혼합하지 않는다. 이전 READY 집계에는 슬롯을 소급 추가하지 않는다. 필요한 슬롯이 부족하면 노출량과 노출률은 null이며, 유효 시간/미확인 시간과 유효 슬롯 계산 근거를 반환한다. 전체가 확보된 일조 결과도 D06/D10 승인 전 `REFERENCE_ONLY`로 표시한다.
- 격리 PostGIS 17에서 `gradlew.bat --offline spotlessApply spotlessCheck build` PASS. JUnit 기존 13건과 신규 2건 총 15건, 실패·건너뜀 0. 기존 Flyway V1–V19 신규 설치, 업그레이드·validate 및 V17/V19 회귀 포함. 합성 1,000m + 2,000m → 3,000m, NDVI 0.6, 3km/h → 60분, 09:50 출발 → 잠재 일조 28분(46.67%). 중간 슬롯 미달 시 전체 노출 null, 확인 50분·미확인 10분. NDVI QA UNKNOWN 시 참고 0.2 및 유효 길이 1/3, 공식 순위 제외. 0 일조·혼합 run 차단·속도 생략·동일 그룹 순위·컨텍스트/버전 충돌·STALE/RETIRED·확정 후 원천 통계 변경 독립성을 확인했다.
- 격리 HTTP에서 실제 인증 세션과 경로 API를 사용해 목록·카드·상세, KST 오프셋·속도 입력, EPSG:4326 구성 GeoJSON, 미인증 401, 잘못된 속도 400, 버전 불일치 409를 확인했다. 실행 기록은 로컬 `data/verification/r07-final/check_r08.py` 및 `r08-http-app.log`다. 실제 검수 경로·운영 자료 검증은 미수행이다. R09는 별도 요청 시 합성 자료와 이 DTO를 바탕으로 착수 가능하며, 실서비스 비교 검증은 실제 검수 경로 및 사용 가능한 공개 슬롯 확보 후 진행한다. 기존 데이터·마이그레이션은 보존했고 R09 구현과 Git 작업은 수행하지 않았다.

## R08 독립 검증 · 2026-12-14 · 일부 실패, 실제 비교 보류

- 기준 `feat/#27-trail-route-analysis` / `7d2994b` (R07 `e98f3f4`). README, 공통 규칙, 의사결정, 데이터/API 계약과 R08 명세를 코드·SQL·실행 결과와 대조했다. 시작 시 스테이징된 변경과 제품·테스트 파일 변경이 없었다. 제품·기존 테스트·기존 로컬 DB·원천자료는 변경하지 않았다.
- **PASS · 범위/정책/인증.** R07 비교 그룹·검수본 및 동일 산의 봉인된 스냅샷과 READY 집계를 재사용한다. D14~D17의 기본값·정책을 새로 적용하지 않았다. 미승인 종합점수·위험등급과 기본 속도 없음. 관리자 GET 미인증 401, 기존 관리자 POST의 CSRF 403, 잘못된 속도·정렬 400, 없는 경로/그룹 404, 버전/컨텍스트 409를 격리 HTTP에서 확인했다.
- **PASS · 거리/NDVI.** 합성 1,000m + 2,000m = 3,000m, NDVI 0.6, 유효 길이 100%. QA UNKNOWN 시 공식 제외, 참고 0.2·유효 길이 1/3. 범위 밖 1.01과 결측값은 null, 0은 유효하다. R07의 반복 구간과 부분 구간 시도가 거부됐고, 경사가 없어 평균 경사는 null이다. 상세에서 역방향 구간의 순서·방향·접점과 GeoJSON을 확인했다.
- **PARTIAL · 시간/일조.** 3km/h, 09:50 → 60분, 정방향 노출 28분·46.67%, 역방향 27분. 결측 시 50+10분 및 전체 노출/비율 null, 0·1 경계와 날짜 불일치, 자정 정각 종료 및 자정 이후 슬롯 미확보를 확인했다. 속도 생략 시 이동·노출 null. 명세와 API 계약에 슬롯 평균 근사는 설명돼 있지만, DTO에는 근사 산식과 경사·휴식 미반영을 직접 설명하는 필드가 없다. `REFERENCE_ONLY`와 근거 슬롯에 맞춰 화면 설명이 필요하다.
- **FAIL · 정각 경계(중간).** 제품 바이트코드에 2,030m / 2.03km/h, 정확히 한 시간의 유효 슬롯을 주면 이동시간이 `60.00000000000001`, 미확인 시간이 `7.105427357601002E-15`분이 되어 전체 노출이 null이다. `RouteExposure.java:64`의 double 누적과 78~99행의 엄격 비교에서 발생한다. 시간 계산과 비교를 동일한 고정 정밀도 단위로 표현하거나 산술 반올림 규모만 정규화하고 실제 미확인 시간 테스트와 분리한다. 등산로 연결 허용 오차와 독립이다.
- **PASS · 행 단위 불변성 및 재현성.** V16 확정 구간 JSON INSERT/UPDATE/DELETE, V17 봉인된 스냅샷 구간 UPDATE, V19 검수 경로 구성 UPDATE 차단. 원천 통계 변경 후 이전 확정 집계의 응답이 동일했고 재집계 호출로 슬롯이 소급 추가되지 않았다. 검수본 교체와 병행한 상세는 이전 전체 결과 또는 409였고, 교체 후 RETIRED 및 원천 갱신 후 STALE은 후보에서 제거됐다.
- **FAIL · TRUNCATE 방어(높음, 권한 보유 시).** 격리 DB 소유자의 `TRUNCATE mountain_analysis_metric_segments`가 V16/V17의 행 단위 트리거를 거치지 않아 READY 집계의 구간/일조 5행이 비워졌다. 롤백 후 5행 복원을 확인했다. V19의 구성 테이블에는 별도 TRUNCATE 트리거가 있다. V16:61~66 및 V17:136~137과 달리 승인 자료 테이블에도 신규 마이그레이션으로 TRUNCATE 차단을 검토하고 앱의 객체 소유·DDL·TRUNCATE 권한을 분리한다.
- **PARTIAL · 비교.** 단독 경로 미순위, 동일 그룹의 유효 모집단, 카드별 상·하위 순위, NDVI 동점 1·2·2, ASC가 순위 방향을 바꾸지 않는 것, 다른 그룹 상세 404를 확인했다. 다만 `RouteService.java:238~239`에서 구간 ID 배열만 비교하므로 같은 선형을 A+B 또는 하나의 등가 구간으로 등록하면 `ST_Equals=true`인 경로 둘이 순위에 함께 포함된다(중간). 비교 대상이 같은 경로를 다른 분할로 표현한 경우를 검수에서 확인하거나 방향을 보존한 경로 동등성 기준을 별도로 정한다. 교차 연결·스냅 거리 정책은 확정하지 않는다.
- **PASS · 회귀/마이그레이션.** 격리 PostGIS 17에서 `gradlew.bat --offline spotlessCheck build --rerun-tasks`, JUnit 15건(실패·건너뜀 0), V1~V19 신규 설치 및 V16→V17→V18→V19 업그레이드와 Flyway validate 통과. 독립 실행 자료는 로컬 `data/verification/r08-independent/BoundaryAudit.java`, `audit_http.py`, `http-app.log`에 있다.
- **R09 인계.** `GET /api/admin/analysis-snapshots/{snapshotId}/routes` 및 `.../routes/{routeId}`와 [R08 계약](04-data-api-contract.md#r08-경로-비교-구현-계약)을 사용한다. 상세 조회에 목록과 동일한 그룹·출발시각·속도 및 `contextId`·`routeVersion`을 전달하고 409 시 목록을 새로 조회한다. `UNAVAILABLE`, `REFERENCE_ONLY`, null과 유효 0을 구분하고, 비교 가능 그룹과 지표별 적격 여부를 별도로 표시한다. 순위는 서버 기준이며 `sort`는 목록 표시 순서에만 반영한다. 합성 자료로 화면 기술 착수 가능. 실제 비교 제공은 검수 경로·공개 슬롯 확보 및 확인된 결함 보완까지 보류. 운영 실자료 검증과 제품 수정·R09 구현·Git 작업은 수행하지 않았다.

## R08 독립 검증 보완 · 2026-12-14

- 기존 코드에서 세 결함을 재현했다. V16/V17의 행 단위 불변 트리거는 `TRUNCATE`를 막지 않았고, `RouteExposure`는 double 이동시간 누적과 엄격 슬롯 경계 비교 때문에 2,030m / 2.03km/h의 정확한 60분 이동을 60분보다 조금 크게 계산했다. R07 검수 중복 확인은 구간 ID 순서만 비교해 같은 선형의 재분할 경로를 구분하지 못했다.
- 선택 정책은 사용자가 승인한 “같은 방향·같은 전체 선형·같은 반복 횟수의 단순 재분할만 중복, 역방향과 부분 공유는 허용”이다. D14~D17, 연결 오차 및 경로 연결 정책은 변경하지 않았다.
- V16~V19를 고치지 않고 `V20__protect_confirmed_analysis_and_routes.sql`을 추가했다. snapshot, snapshot segments, metric sets, metric segments, route groups, routes, route members 7개 테이블에 statement 단위 TRUNCATE 거부 트리거를 설치한다. direct, `CASCADE`, 여러 테이블 동시 TRUNCATE를 격리 DB에서 차단했다. V16 확정 metrics의 JSON 슬롯도 metric segments 행과 함께 보호된다.
- V20 경로 키는 순서가 있는 지향 좌표열에서 연속 중복점과 같은 방향의 중간 직선점만 제거한다. `ST_Equals`로 공간 동일성을 확인하고 EWKB 경로 키로 방향·순서·반복을 구분한다. 검수 서비스 검사와 DB 상태 전환 트리거 양쪽에서 중복을 막고, 그룹 행 잠금으로 동시 검수를 직렬화한다. 검수 이력이 있는 경로는 바꾸거나 삭제하지 않는다.
- `RouteExposure`는 누적 이동 거리와 명시 속도로 절대 나노초 경계를 계산한다. 각 구간 시간을 따로 반올림해 누적하지 않고 누적 거리에서 각 구간 종료시각을 계산하며, 슬롯 겹침도 같은 나노초 단위로 비교한다. 확인·미확인 시간은 같은 총 이동시간에서 산출한다. 기존 노출 공식, 슬롯 평균 근사와 `REFERENCE_ONLY` 정책은 유지했다.
- 회귀에서는 2,030m / 2.03km/h 정확히 60분, 여러 구간 누적, 정각 전·후, 소수 속도, 날짜 경계, 슬롯 누락 시 노출 null, 3,000m / NDVI 0.6 / 60분 / 노출 28분을 확인했다. 공간 검수에서는 같은 방향 재분할 경로의 동시 승인 1건만 성공, 직접 SQL 상태 전환 차단, 역방향 별도 그룹 허용 및 부분 공유 경로 허용을 확인했다.
- 격리 PostgreSQL/PostGIS 17에서 `gradlew.bat --offline spotlessCheck build` 통과. 총 JUnit 20건, 실패·건너뜀 0. 신규 설치 V1~V20과 V18→V19→V20 업그레이드, Flyway validate, V17 snapshot/READY 참조 및 V19 검수 구성 보존, V20 보호 트리거 7개를 확인했다. 정상 snapshot·집계 및 검수 흐름도 전체 통합 테스트에서 유지됐다. 격리 DB는 tmpfs 컨테이너였으며 기존 DB에 적용하지 않았다.
- 기존 로컬 DB는 read-only 트랜잭션으로 확인했다. Flyway V19이며 route/group/member 행은 각각 0건이어서 기존 검수 경로 간 중복도 0건이다. 원천자료와 확정 분석 결과는 읽거나 변경하지 않았다.
- 남은 운영 위험은 배포 권한 분리다. 현재 Compose는 앱 DB 사용자와 DB 초기 owner 사용자에 동일한 `POSTGRES_USER` 설정을 사용한다. V20 트리거는 일반 TRUNCATE를 차단하지만 owner/superuser는 트리거를 비활성화하거나 제거할 수 있다. 마이그레이션 소유 역할, 제한된 앱 DML 역할, 읽기 전용 분석 역할을 분리하고 앱 역할에 DDL·TRUNCATE 및 owner 권한을 주지 않아야 한다. 기존 로컬 자격증명과 권한은 변경하지 않았다.
- R07 검수 경로가 현재 로컬 DB에 없으므로 운영 경로의 중복 사례 감사는 실재 자료로 수행할 대상이 없었다. 좌표 허용 오차 없는 정확 좌표 비교만 적용한다. 기존 경로 검증은 반복 노드/재사용 구간을 거부하므로 반복 통과 경로 검수는 현재 불가하다. R09 UI 작업은 별도 요청 시 합성 자료 기반으로 시작 가능하지만 실제 경로 비교는 현장 근거가 있는 검수 경로와 공개 분석 슬롯이 마련될 때까지 보류한다. 커밋·푸시·PR·머지 및 R09 구현은 수행하지 않았다.

## R09 경로 분석 UI · 2026-12-14 · 구현 및 격리 브라우저 검증 완료, 실 API 검증 제한

- 기준 브랜치는 `feat/#27-trail-route-analysis`. 공통 규칙, R09 명세, R07/R08 구현·계약, V19/V20 적용 기록과 기존 화면을 확인했다. 원본 디자인 PNG는 저장소에서 찾지 못해 현재 제품 화면과 명세의 화면 구조를 기준으로 구현했다. R07 그룹/경로 API와 R08 목록·카드·상세 계약을 재사용했고, D14~D17 및 R08 산식·평가 정책은 변경하지 않았다.
- 기존 산별 분석 화면에 경로 분석 진입을 연결하고 별도 비교 화면에서 그룹, KST 출발시각, 명시 보행속도, 검수 경로 및 비교 결과를 표시한다. 목록·상세·비교 선택과 지도 강조를 동기화하고 구성 순서·방향을 지도와 상세에 표현한다. 요청 취소 및 조건 키 검사로 이전 요청 혼입을 차단하고, 409에서는 기존 상세를 비우고 목록을 다시 조회한다. 기본 속도·시간, 종합 점수·위험등급·통행 가능 판단은 추가하지 않았다. 미확보/미산출/참조 전용 상태와 잠재 일조 슬롯 근사치 안내를 구분한다.
- 변경 파일: `frontend/src/app/App.tsx`, `frontend/src/app/dashboard.css`, `frontend/src/features/analysis/RouteCandidates.tsx`, `frontend/src/features/analysis/routeAnalysis.ts`, `frontend/src/features/map/TrailMap.tsx`, `frontend/src/features/map/map.css`, `frontend/src/pages/analysis/RouteComparison.tsx`, `frontend/src/pages/analysis/TrailComparisonPage.tsx`, `frontend/src/pages/analysis/trail-comparison.css`. 백엔드·DB·마이그레이션은 변경하지 않았다.
- 정적 검증 PASS: 설치된 로컬 바이너리로 Prettier `--check .`, TypeScript `tsc --noEmit`, ESLint `eslint .`, Vite `build`, `git diff --check`. 빌드는 기존 대형 번들 경고(약 1.09 MB)를 냈다. 프론트엔드 테스트 스크립트는 없으며 자동 테스트를 주장하지 않는다. 백엔드/API 계약 및 Flyway는 변경하지 않아 다시 실행하지 않았다.
- 격리 검증 페이지(127.0.0.1:5175, 기존 API로 프록시)에서 실제 산별 화면과 별도 합성 fixture를 확인했다. 실제 API의 `/api/mountains`는 200으로 관악산 291개 구간·NDVI 4개를 반환했지만 관리자 세션은 401이었다. 따라서 실제 R07/R08 경로 API 응답은 인증 상태에서 검증하지 못했다. 이전 읽기 전용 로컬 DB 조사에서도 경로·그룹·구성원 0건이 확인되어 실경로 비교는 제공/검증할 수 없다.
- 격리 fixture는 화면에 합성 자료임을 고정 표시했고 제품 DB/API에는 기록하지 않았다. 정상 비교 화면에서 3,000m, 길이 가중 NDVI 0.6, 75% 유효 길이, 60분 이동, 28분 잠재 일조(46.67%)를 확인했다. 경로 B 선택 후 역방향 및 구성 순서 표시, 지도 화면 전환과 선형 강조를 확인했다. 비교 가능한 경로가 없는 fixture에서는 빈 상태 안내를 확인했다. 지도 선을 직접 클릭하는 입력은 시도했으나 선택 상세로 전환되는 변화는 확인되지 않아 이 상호작용은 PARTIAL이다. 인증 필요·실제 경로 부재로 목록·상세의 실 API 응답, 409 재조회, 동시 요청 경합은 브라우저에서 검증하지 못했다.
- 1440×900, 1920×1080, 2560×1600에서 정상 및 빈 상태를 렌더링하고 캡처했다. 정상 캡처: `data/verification/r09/r09-normal-1440x900.png`, `r09-normal-1920x1080.png`, `r09-normal-2560x1600.png`. 빈 상태 캡처: `data/verification/r09/r09-empty-1440x900.png`, `r09-empty-1920x1080.png`, `r09-empty-2560x1600.png`. 지도 캡처: `data/verification/r09/r09-map-route-b-1440x900.png`. 캡처는 로컬 격리 검증 산출물이며 실제 산 경로가 아니다.
- 브라우저 CLI의 최초 `uv_os_get_passwd returned ENOMEM` 오류는 실행 권한을 높여 CLI를 재실행한 뒤 해소됐다. 실험 입력 기능 활성화 과정에서 도구가 Chrome 인스턴스를 재시작해 열려 있던 탭이 닫혔고, `localhost:5173` 프로젝트 탭을 다시 열었다. 제품 DB·원천자료 변경은 없었다.
- 잔여 사항: 인증된 관리자 세션과 통행 근거가 있는 검수 경로가 준비되면 실제 목록·카드·상세 응답, 버전/context 일치, 409 및 조건 전환 동작을 재검증해야 한다. 지도 직접 선 클릭의 상세 연동은 확인되지 않았다. 원본 디자인 자료가 없어 원본과의 시각 차이 검증도 제한된다. R10 이후 단계는 착수하지 않았고 커밋·푸시·PR·머지도 하지 않았다.
## R09 브라우저 검증 재개 · 2026-12-14

- Chrome DevTools CLI가 재개되어 대체 브라우저 도구는 사용하지 않았다. 검증은 작업 트리의 Vite 프론트엔드(127.0.0.1:5175)와 기존 로컬 API/DB를 사용했다. 합성 fixture는 격리된 브라우저 페이지의 메모리에서만 사용했다.
- **실제 DB 확인 PASS (읽기 전용):** `trail_route_groups=0`, `trail_routes=0`, `trail_route_segments=0`. 기존 앱 관리자 세션 조회는 401이며 경로 API는 인증 전 호출되지 않는다. 현재 R09 화면은 `관리자 로그인 후 등록 경로 그룹/검수 경로 조회` 안내를 표시한다. DB에 경로가 있다고 꾸미거나 합성 경로를 실제 데이터로 표시하지 않았다.
- **산별 회귀 PASS:** 실제 API 기반 화면에서 관악산 291개 구간·NDVI 4개, 북한산 523개 구간을 확인했다. 산 전환 후 제목·구간 수가 북한산 기준으로 바뀌고 비교 화면에서도 북한산이 유지됐다. 기존 구간 비교 탭은 미선택 A/B 및 시간 선택 필요 상태로 표시됐다. 인증이 필요한 구간 평가자료의 실제 수치 비교는 검증 대상 자료/세션이 없어 NOT_RUN.
- **격리 합성 화면 PASS:** 경로 목록 2개, 비교 카드/행렬, 상세 구성 구간을 확인했다. A는 3,000m·NDVI 0.6·유효 길이 75%·60분·잠재 일조 28분(46.67%) fixture다. B를 목록에서 선택하면 상세 이름과 역방향 순서가 바뀌고, 상세의 지도 보기에서 B 형상이 주황색으로 강조된다. 강조 선 클릭 후 B 상세로 복귀하는 것을 확인했다. 빈 fixture에서는 `NO_VERIFIED_ROUTES`에 해당하는 비교 불가 안내와 0개 목록을 확인했다.
- **조건 입력 PARTIAL:** 합성 화면에서 출발시각을 `2026-06-11 10:15 KST`, 속도를 `4.2 km/h`로 바꾸고 적용했다. 상세의 context 출발시각 및 입력 속도 표시는 갱신됐다. 고정 fixture의 계산 수치 자체는 서버 재계산 응답이 아니므로 조건 변경에 따른 실제 R08 계산 결과 갱신은 확인하지 않았다.
- **NOT_RUN:** 인증된 실제 R07/R08 목록·상세 API, API 오류 409 이후 목록 재조회, 느린 이전 요청 응답과 빠른 새 요청의 경합, 그룹/스냅샷/routeVersion query 일치, 승인 경로 기반의 NDVI·일조 갱신. 관리자 계정·검수 경로가 없고 실제 DB 경로 관련 테이블이 모두 0행이라 브라우저의 정상 인증 응답을 만들지 않았다. hook의 abort/409 처리 코드는 정적으로 확인했지만 이를 런타임 PASS로 계산하지 않는다.
- 실제 로컬 DB 연결 상태 화면 캡처: `data/verification/r09/r09-resume-local-db-1440x900.png`, `r09-resume-local-db-1920x1080.png`, `r09-resume-local-db-2560x1600.png`. 격리 정상 fixture: `r09-resume-synthetic-normal-1440x900.png`, `r09-resume-synthetic-normal-1920x1080.png`, `r09-resume-synthetic-normal-2560x1600.png`. 격리 빈 fixture: `r09-resume-synthetic-empty-1440x900.png`, `r09-resume-synthetic-empty-1920x1080.png`, `r09-resume-synthetic-empty-2560x1600.png`. 지도 선택: `r09-resume-map-selected-b-2560x1600.png`. 모두 `data/verification/r09/` 아래에 저장했다.
- 브라우저 콘솔에서 확인된 HTTP 401은 관리자 세션 미인증 응답이다. JavaScript 예외는 확인하지 않았다. 기존 구간 비교 화면에는 Chrome 접근성 issue(한 필드의 id/name 누락) 1건이 기록됐으며 제품 코드 수정은 요청 범위 밖이라 하지 않았다.
- DB에는 SELECT만 실행했고 원천자료·스냅샷·확정 분석자료를 변경하지 않았다. 브라우저 검증 전용이므로 제품 코드·테스트 코드는 수정하지 않았다. 커밋·푸시·PR·머지는 하지 않았다.
## R07~R09 최종 통합 검증 · 2026-12-14 · NOT_READY

- 상세 결과와 이슈 #27 체크리스트 판정: `docs/codex/R07-R09-final-verification.md`.
- 현재 브랜치 `feat/#27-trail-route-analysis`, HEAD `6b9dfc68cf9e68ac0000f83527a86906d148a555`. 이슈 #27은 open. 새 제품 코드·테스트 코드는 수정하지 않았고 커밋·푸시·PR·이슈 변경은 수행하지 않았다.
- 로컬 Compose healthy, Flyway V19. 최신 V20은 로컬 DB에 적용하지 않았다. read-only 쿼리 결과 경로 그룹/경로/member는 0건. 인증은 401이고 R09는 login-required 안내를 표시한다. 따라서 실제 DB의 인증된 빈 API 화면은 PARTIAL.
- 격리 브라우저에서 합성 경로 목록/비교/상세 및 B 선택·역방향 구성·지도 강조·선 클릭 후 상세 복귀, 빈 상태를 확인했다. 조건 입력은 detail context까지 반영됐으나 서버 재계산은 NOT_RUN. 관악산 291, 북한산 523, 산 전환과 기존 구간 비교 화면 미선택 상태를 확인했으며 승인 분석값은 NOT_RUN.
- 409 재조회와 이전 응답 경합은 이번 런타임 검증 NOT_RUN. 관리자 세션/인증 API 통합 테스트는 실행하지 않았다. 첫 Gradle 시도는 기본 `C:\.gradle` 경로 오류였으나 사용자 Gradle cache 경로를 지정해 해결하고 아래 tmpfs PostGIS build/JUnit을 실행했다.
- Compose 기존 DB의 Flyway 조회는 V19. tmpfs 격리 PostGIS에서 현재 전체 JUnit/build와 V1~V20 신규 설치 경로를 재실행했다. V19→V20 업그레이드는 기존 기록 근거만 있으며 이번 재실행은 NOT_RUN. `git diff --check` PASS. FE 이전 정적검사는 R09 코드 불변이어서 재실행 생략.
- GitHub #27 주요 미완료: persistent node/edge 네트워크와 별도 network version은 구현되지 않았다. source signature 기반 stale 판단 및 R07 연결성 검증을 영속 네트워크로 간주하지 않는다. 실제 검수 경로 부재로 실경로 정확성·환경 계산을 입증할 수 없다.
- 최종 판정 **NOT_READY**. isolated V20 API 통합/인증/409·race 재현 및 영속 네트워크 범위 결정/보완 후 재판정한다. 계정·권한·DB 데이터·원천자료는 변경하지 않았다.
- 후속 실행 보완: 기본 `C:\.gradle` 캐시 오류는 `GRADLE_USER_HOME=C:\Users\admin\.gradle`로 해결했다. tmpfs 전용 PostGIS 17.5 (`ridgelens_test`, 127.0.0.1:55432)에 `RIDGELENS_TEST_PG_URL`을 지정해 `gradlew.bat --offline spotlessCheck build --rerun-tasks`를 재실행했고 BUILD SUCCESSFUL. JUnit 20건(스냅샷 PostGIS 12, RouteExposure 4, ranking 1, weather 3), 실패 0, 오류 0, skipped 0. 신규 schema Flyway V1~V20 test path와 PostGIS 집계/불변성 테스트 실행. 임시 DB 컨테이너는 테스트 후 stop; 기존 Compose DB는 Flyway V19 그대로임.
- 인증 API 서버를 격리 DB 위에서 부팅하고 합성 경로로 실제 R08 end-to-end/409/race를 재현하는 단계는 여전히 NOT_RUN. `git diff --check` PASS.

## R07~R09 잔여 검증 및 1차 범위 수정안 · 2026-12-14

- 격리 Spring Boot·PostGIS·Vite에서 정상 인증/세션/401·403, 인증 빈 목록, 경로·지도·상세 및 조건별 서버 재계산을 확인했다. 3,000m/NDVI 0.6/3km/h·60분/28분. 09:00에서는 4분, 6km/h에서는 이동 30분 및 일조 12분.
- 단발성 실제 409와 지연 성공·오류는 PASS. 구 검수본 폐기 및 최신 목록 재조회 후 2차 경로를 다시 선택해 상세를 확인했다. 반복 409는 FAIL. 실제 409 세 건에 목록 재조회 세 건이 발생했고 코드에 상한이 없다.
- V19→V20/validate PASS. V1~V19 체크섬과 검수본/구성, 봉인 스냅샷/구성, READY 집계/상세, 원천 구간 지문을 보존했다. 실제 DB는 V19 그대로다.
- 기존 분석 회귀 PARTIAL. 실제 관악산 291/북한산 523, 공개 NDVI·일조 API와 레이어 전환/빈 슬롯, 격리 인증 세션의 구간 지표 조회를 확인했다. 실제 산 인증 종합 분석 및 구간 지도 클릭·강조는 NOT_RUN.
- 영속 노드·에지와 원천 연결 저장, 독립 네트워크 버전, 실제 검수 경로 확보 및 운영 경로 실검증은 DEFERRED로 변경하는 안을 작성했다. D14~D17 및 이슈 #27에는 변경을 적용하지 않았다.
- 최종 **NOT_READY**. 지속 409의 재시도 상한을 보완한 뒤 재검증한다. 자세한 결과와 범위 변경안은 [최종 통합 검증 문서](R07-R09-final-verification.md#후속-통합-검증--2026-12-14)를 참조한다. 기존 PASS 빌드/JUnit 20건/합성 캡처는 반복하지 않았다.



## R09 지속 409 수정 및 최종 회귀 · 2026-12-14

- 이전 409마다 발생하던 무제한 목록 갱신을 사용자 요청 흐름당 자동 한 번으로 제한했다. 최초 충돌에서는 상세를 폐기하고 최신 목록·버전을 확인한다. 재충돌에서는 중단 및 수동 버튼을 표시한다. 최신 목록에서 제외된 경로는 안내 후 선택을 비운다.
- 격리 실제 브라우저 PASS. 단발성 상세 409는 목록 1회 및 상세 200. 지속 상세 409는 상세 2회·목록 1회 후 정지. 수동 복구는 목록 1회·상세 200. 산·조건·경로 전환 중 지연 409, 복구 중 경로 선택과 수동 갱신, RETIRED·STALE·빈 경로 및 401/403/500 추가 요청 방지 모두 확인했다.
- 복제 실자료 PASS. 테스트 관리자 로그인 후 관악산 291·북한산 523의 종합 분석 및 NDVI·일조를 조회하고, 구간 219·545 지도 직접 선택과 강조·상세 갱신, 산 전환 시 선택 초기화를 확인했다.
- Prettier·ESLint·TypeScript·Vite build·`git diff --check` PASS. 기존 JUnit 20건과 Flyway 검증 재사용. 실제 로컬 DB·계정·원천자료 변경 없음.
- 판정 **CONDITIONAL_READY**. #27의 1차 범위와 고도화 이관 제안을 PR 설명에 명시할 수 있으며 공식 이슈 변경은 사용자 승인 후 진행한다. [최종 통합 검증 문서](R07-R09-final-verification.md#r09-지속-409-수정과-최종-회귀--2026-12-14)에 요청 수와 증거를 기록했다.



## R07~R09 범위 확정 및 PR 준비 · 2026-12-14

- 사용자가 영속 노드·에지 네트워크, 원천 구간과 네트워크 관계 저장, 독립 네트워크 버전, 실제 검수 경로 확보와 운영 비교를 고도화 범위로 이관하는 데 동의했다. 상태는 DEFERRED다. 기존 등록·검수·환경 분석·비교를 1차 범위에 유지한다.
- 로컬 및 원격 `dev`는 `523533d`, 현재 브랜치 `feat/#27-trail-route-analysis`는 `6b9dfc6`까지 백엔드·DB 세 커밋을 포함한다. 미커밋 프론트 9개 파일은 화면과 409 수정을 함께 한 커밋으로 제안했다. [커밋 계획](R07-R09-pr-preparation.md), [#27 수정 본문](R07-R09-issue-27-draft.md), [PR 제목·본문](R07-R09-pr-draft.md)을 로컬에 정리했다.
- Compose 로컬 DB는 V19 성공과 경로 그룹·경로·구성 구간 각 0건을 읽기 전용으로 확인했다. 로컬 V20은 미적용이며 격리 V20 설치·업그레이드 검증 결과를 PR에 명시했다.
- 판정은 **CONDITIONAL_READY 유지**. 최종 제품 커밋과 PR에서 변경 범위를 명시한다. 공식 #27은 현재 열려 있다. Git 상태와 원격 이슈는 조회만 했다.


## 신규 서비스 전환 명세 개정 · 2026-12-14

- 사용자가 #27 머지 완료를 보고했다. 실제 머지 SHA/CI/공식 이슈 상태 및 현재 로컬 Flyway는 R10에서 재확인한다. 기존 검증 기록과 원천/확정 결과를 보존한다.
- 서비스는 위성영상 기반 등산로 환경 모니터링 및 관리, 3개 메뉴+로그인으로 재정의했다. Figma AUFIwZUlKIm2FCq8PhIf2q의 7개 프레임을 기준으로 하며, 실제 분석 수치와 레이아웃 검증은 후속 작업이다.
- 구 공통 문서와 R10~R16은 archive/v2-pre-monitoring에 원문 보관. 새로운 R10~R18 및 19-enhancement-backlog를 작성했다. 기존 07~09 공통 연구/평가/리뷰 문서와 R00~R09는 역사 근거로 보존.
- docs/sunlight-verification.md에서 24시간 슬롯과 일일 합계 래스터/구간 결과의 과거 파일 검증을 확인했다. 제품 공개 여부 및 현재 파일은 R10에서 확인하며, 재계산보다 기존 산출물 연동을 우선한다.
- 신규 R10~R18은 모두 NOT_RUN. 이번 작업은 문서 설계만 수행했다. M11~M19 세부 정책은 제안/검증/승인 상태로 분리했다. 실제 코드/DB/GitHub 변경 없음. 다음 작업은 R10 조사·기준선 확정뿐이다.

## R10 기준선 확정 · 2026-12-14 · 조사·설계 완료

- `dev`·원격 dev는 `3cf10f3771f6df005832cc863deeadcb8984e1ec`. GitHub #27 종료, PR #28 머지와 PR head Checks의 frontend/backend 성공 확인. Compose config 통과, 세 서비스 healthy. PostgreSQL 17.5/PostGIS 3.5.2 읽기 전용 조회에서 로컬 Flyway V19 성공(체크섬 `-142241383`), 저장소 최대 V20 확인.
- 관악산 291·북한산 523구간, 공개 NDVI 각각 4·2건, STAC 연결 각각 5건. 일조 공개 포인터·등록 DSM·기상 매핑/저장 표본·점검·검수 경로는 로컬 0건. 자료·리비전과 기존 API/DB/Worker/화면 계약은 [R10 결과](R10-baseline-result.md)에 기록했다.
- 관악산 2026-01-08의 24슬롯/하루 합계 파일과 DB 7,275행을 확인했다. 기존 exact-window HTTP 하루 291구간, DB·현행 검증 JSON의 동일 구간 291/291 평균·커버리지 일치(최대 차이 0분). DB legacy ID와 파일 현행 ID는 다르다. 봄 일일 HTTP는 빈 세트지만 검증 파일은 있다. 사계절 파일 검산 5,879셀 및 겨울 래스터 25개 대조 통과. 겨울 낮 575분과 셀 평균 423.7438분을 다시 확인했다. 기존 일조 조회는 공개 포인터 부재 시 legacy fallback이다. 일조 COG 공개/지도 연결은 후속이며 NDVI의 기존 Range 206을 확인했다.
- Figma 메타데이터 단일 조회로 원본 7프레임 구조를 대조했다. R11~R18 이슈 분리와 변경 파일 후보, M11~M19 및 인증 정책 결정, DB 백업·복원·업그레이드 계획을 결과서에 정리했다. 외부 STAC·기상 수집, 브라우저/Figma 픽셀 대조, 실제 DB 변경, 신규 빌드 및 R11 이후 구현은 미수행이다.
- **R11 CONDITIONAL_READY.** 별도 요청 시 관악산 겨울 파일과 기존 Python/시간창 저장·Worker로 격리 착수 가능. 일일 분모·QA·동일 identity 검산과 공개 적격은 R11 완료 조건이며 배포 DB 적용은 M19 별도 승인 대상이다. 제품 코드, 기존 검증 문서, Figma, GitHub는 그대로다.

## R11 일일 누적 잠재 직사 일조 · 2026-12-16 · 완료

- 기준 `dev` `3cf10f3`, 이슈 #30의 R11 범위. 기존 Python 일조 계산, 구간 통계, V8/V12 및 작업·공개 이력을 사용했다. 신규 Flyway 또는 환경변수 없음. 관리자 날짜 목록·일일 상세, 낮 길이/품질/길이 가중·공개 및 R12 연계 메타 추가. 공개 포인터 없는 기존 일일 결과는 LEGACY이며 기존 API는 유지된다. [R11 검증 및 계약](R11-verification.md)
- **PASS** 사계절 재실행 분석 ID 4/4, 낮 575/720/875/720분과 래스터 100/100 일치. 격리 관악산 1월 8일 291/291 구간, 99,819.6851m 유효 100%, 길이 가중 424.1774904172449분 및 노출비 0.737699983334339. 북한산 523구간의 일일 자료 미확보 응답 확인.
- **PASS** HTTP 검수·공개·복원·재공개, 손상/미검수/CSRF/충돌, 원천 서명 변경 시 차단, 동일 작업 ID 재사용, 시간대·구간 컨텍스트 회귀. 격리 V19→V20 validate 및 등산로/일조 지문 보존. 백엔드 Spotless/build·JUnit 22건 및 Python 단위 3건 통과.
- **PARTIAL / NOT_RUN** 기존 실자료 파일 사본으로 격리 검수·공개를 검증했다. 새 원천 업로드부터 Worker 큐 실행까지의 전체 흐름과 운영 DB 적용은 미수행. R12 COG 작업은 별도 요청 시 격리 착수 가능하다.

## R12 일일 잠재 직사 일조 래스터 · 2026-12-16 · 완료

- `feat/#30-daily-sunlight-analysis`의 R11 `be64cf0` 기준. 일일 Worker가 기존 GeoTIFF의 검증된 COG를 생성하고, 같은 작업의 구간 통계·파일·원천 참조를 기존 검수, 공개 및 복원 리비전에 연결한다. 관리자 메타데이터와 버전 고정 Range URL을 추가했다. DB 스키마와 환경변수 변경 없음. [R12 검증 및 계약](R12-verification.md)
- **PASS** 관악산 2026-01-08 291구간과 분석 ID 일치. 낮 575분·길이 가중 424.1774904172449분 유지. EPSG:32652, 30m, 243×206 COG의 3개 밴드 전체 값과 NoData가 원본과 일치했다. 200/206/416, 이전 URL 거부, 비공개·손상·작업 체크섬 불일치, 실패 후 이전 공개본 보존, 복원·재공개, 북한산 미확보 처리 확인.
- **PASS** 별도 2026-01-09에 DSM 2개 업로드·등록→Worker 계산·COG→검수·공개→206 수행. 기존 NDVI 등록·미공개/공개 및 Range, 시간대 일조와 경로·스냅샷 회귀 확인. 격리 Flyway V1~V20, 백엔드 Spotless/build 및 JUnit 23건, Python unittest 12건 통과.
- **NOT_RUN** 실제 DB 변경·공개 및 브라우저 지도 적용. 기존 작업 파일 볼륨을 유지하고 운영 적용 시 백엔드·Worker를 함께 갱신한다. **R13 CONDITIONAL_READY**. 별도 착수 요청과 AOI 경계(M11)·정식 집계 기준(M15) 결정이 필요하다.

## R13 산 전체·단일 구간·AOI 환경 분석 · 2026-12-16 · 완료

- #30 머지된 `origin/dev` `eb3c980`에서 `feat/#31-spatial-environment-analysis`로 진행했다. 단일 관리자 POST에서 산 전체·단일 구간·AOI와 지표를 반환한다. M11은 AOI 내부에서 양의 길이를 가진 원천 구간을 선택하며 점 접촉·경계선만 중첩된 선을 제외한다. M15는 검수된 NDVI와 기존 일일 일조의 유효 모집단을 각각 적용한다. 값별 유효 길이 분포로 새 구간 임계값을 피했다. 신규 DB 마이그레이션 없음. [R13 검증 및 계약](R13-verification.md)
- **PASS** 복제 실제 관악산 291·북한산 523구간, AOI 각각 46·68구간, 별도 공간 SQL 및 지도 강조용 ID 일치. 관악산 전체 일조 평균 424.1775분은 기존 조회와 일치했다. 실제 검수 NDVI 두 산의 전체/단일/AOI를 Worker와 DB 통계로 대조했고, 전체 길이 가중 평균은 관악산 0.6690096, 북한산 0.7743606이다.
- **PASS** 입력 오류·경계·구멍·빈 선택·산 분리·0/결측·부분 품질·공개/원천 버전 409 확인. 두 AOI 공간 및 산 ID 인덱스 사용 확인. 격리 Gradle Spotless/build 및 JUnit 26건 통과. **NOT_RUN** 실제 DB 적용·공개와 브라우저 조작.
- **R14 CONDITIONAL_READY**. 공간 조회 계약은 사용 가능하며 R14에서 명시 연도·계절, 기본값(M13·M14), 기상 freshness(M16)를 결정·검증한다.

## R14 명시 계절 자료 및 최신 저장 기상 · 2026-12-16 · 최종 PARTIAL

- M13/M14 승인 정책을 반영했다. NDVI는 실제 공개 source season/year와 명시 선택이 정확히 일치해야 하며 대체 자료를 사용하지 않는다. 기본 season/year는 KST 현재 값, 일조 날짜 후보는 최근 검수 공개일이다.
- 사용자 승인 M16을 적용했다. 각 요소의 `observedAt` 기준 180분 이내 `LATEST`, 초과 `STALE`; 시각 미확인·미래 시각은 `UNASSESSED`. 오래된 값은 관측 시각·경과시간과 같이 반환하며 mapping/자료 결측/수집 실패 상태를 별도 제공한다. 단일 상수 `WeatherFreshnessPolicy.MAX_AGE_MINUTES=180`; 운영 수집 주기 확정 후 재검토. 습도·풍속 신규 수집은 제외했다.
- HTTP 검증에서 monitoring-sources SQL의 중복 `mountain_id` + `USING` 결함을 확인해 `active_segment_ndvi` 조인을 명시적 key condition으로 수정했다. 빈 NDVI/date 목록 조회 및 명시 season 미확보 응답을 재검증했다.
- **PASS** 격리 PostGIS: 별도 `ridgelens_test`에 tmpfs만 마운트한 `postgis/postgis:17-3.5`; 신규 DB V1~V20 설치. `WeatherRepositoryLatestPostgisTest` 포함 기존 skip PostGIS 테스트 14건 실행. Gradle `--offline spotlessApply spotlessCheck build --rerun-tasks` 성공, 총 31건, 실패 0/오류 0/skip 0. freshness 경계 직전·일치·초과 및 미확인 시간 단위 테스트 통과.
- **PASS** HTTP: 인증 전 admin GET 401, 로그인 200/CSRF 발급, CSRF가 포함된 selection POST 200. 빈 격리 DB에서 monitoring-sources는 winter/2027 기본값과 원천 0건, 선택 season의 NDVI `UNAVAILABLE` 및 source null을 반환했다(다른 계절/연도 대체 없음).
- **PASS (합성자료 한정)** 저장 기상 HTTP: 산 매핑 station 108, temperature, 유효한 rain 0, fresh_snow 결측, snow_depth 미수집 및 최근 수집 timeout 구분. 테스트 요청 시점의 합성 관측은 180분 초과로 `STALE`; age, unit, 관측/적재시각 반환.
- **NOT_RUN** 실제 저장 NDVI의 연도·계절 publication/revision, 실제 산별 기상 mapping/sample/수집이력, V19→V20 upgrade 경로, 외부 KMA, Worker 및 지도 브라우저 검증. 개발 Compose DB는 실행 중이지 않아 실제 DB/자료는 읽거나 변경하지 않았다. V1~V20 fresh install 외 신규 migration은 없다.
- **NOT_APPLICABLE** 제품 Flyway migration 및 실제 DB 변경. 격리 DB 컨테이너는 tmpfs 전용이다. 테스트 종료 시 임시 앱·컨테이너를 정리했다.
- 상세 계약과 증거는 [R14 검증 결과](R14-verification.md), [R14 API 계약](04-data-api-contract.md#r14-구현-계약-2026-12-16), 사용자 정책은 [결정 표](01-decisions.md)에 기록했다.
- **R14 PARTIAL / R15 CONDITIONAL_READY**. 검증 가능한 계약·인증·격리 자료 검증은 통과했으나 실제 NDVI 공개본과 운영 기상 저장자료 검증은 미실행이다. R15는 명시 자료 선택과 M16 freshness 계약을 사용할 수 있으나 실제 자료가 있는 환경에서 후보/공개 revision 회귀를 보완한다. R15 이후 단계는 착수하지 않았다.

## R15 환경 모니터링 화면 · 2026-12-16 · PARTIAL

- 기본 진입을 관리자 환경 모니터링으로 바꾸고 Figma 공통 헤더, 좌측 조건·최신 저장 기상, 중앙 OpenLayers 지도, 우측 분석 결과로 구성했다. 기존 관리자 로그인·관리 경로와 이전 지도·상세·비교 API/화면은 보존했다. 코드 변경은 `App.tsx`, `AdminLayout.tsx`, 신규 `features/monitoring/EnvironmentMonitor.tsx` 및 CSS에 한정한다. 신규 API/DB/migration/backend 변경 없음.
- R14 `monitoring-sources`, R13 `environment-selection`, R11·R12 날짜별 일조 상세/COG, R14 `weather/latest`를 연결했다. NDVI 연도·계절과 일조 날짜는 독립 선택이고 미확보 조건은 무대체다. GeoJSON/분석 sourceVersion 일치 확인, 분석 응답의 구간 ID만 강조, 일조 상세·통계의 분석 ID 및 공개 revision 일치 확인, 요청 abort와 409 자동 재시도 1회 제한을 적용했다. AOI를 EPSG:4326으로 보내고 전체 교차 구간 집계 안내를 추가했다.
- **PASS** TypeScript, ESLint, Prettier, Vite build 및 `git diff --check`. 빌드에서 기존 1.14MB 번들 경고 확인. `pnpm` PATH가 없어 `npm.cmd`로 프로젝트 스크립트를 호출했다. Vite는 로컬 5175 포트에서 시작 로그를 확인했다.
- **PASS** R09 기록의 IDE Chrome DevTools CLI 설치 경로를 확인하고 권한 승인 실행으로 화면을 열었다. `Get-Command`/`where.exe`에는 전역 Chrome·Playwright 명령이 없었지만 IDE 번들 CLI가 동작해 Playwright 설치는 필요하지 않았다. 세 해상도 캡처를 생성하고 직접 검토했다: `data/verification/r15/r15-real-api-unavailable-1440-900.png`, `...1920-1080.png`, `...2560-1600.png`. 세 열과 화면 폭은 기준에 맞고 가로 잘림은 없었다. 작은 높이에서는 좌우 패널 내부 세로 스크롤이 필요하고, 2560×1600에서는 주요 조건 패널이 화면에 보인다. Figma 원본과 픽셀 단위 대조는 PARTIAL이다.
- **PASS** 브라우저에서 식생/일조 전환, 산 전체/개별 구간/AOI 모드 진입, AOI 그리기·초기화 안내, 로그인 화면 진입·모니터링 복귀를 확인했다. OSM 배경지도는 표시됐다. 실제 자료가 없는 빈/인증 필요 화면을 캡처했으며 합성 자료를 사용하지 않았다.
- **NOT_RUN** `/api/admin/session` 및 `/api/mountains` 요청이 Vite 프록시에서 500을 반환했다. Vite 로그에서 backend `127.0.0.1:8080` 연결 거부(`ECONNREFUSED`)를 확인했다. 산·공개 자료가 없어 산 전환, 연도·계절·날짜 선택, COG Range, 구간 선택 및 AOI 집계·강조, 실자료 기상과 409 경합을 검증하지 못했다. Docker 및 제품/격리 DB에는 연결하거나 변경하지 않았다.
- M17은 `01-decisions.md`에서 여전히 **제안**이다. 레이어 z-order는 OSM→NDVI→일조→선택 등산로이며 혼합 투명도는 선택하지 않았다. 두 레이어 동시 표출은 가능하지만 겹친 픽셀은 일조가 위에 온다. 공식 동시 혼합을 확정하려면 별도 정책 결정과 실자료 브라우저 가독성 확인이 남아 있다.
- 상세 내용은 [R15 검증 결과](R15-verification.md)에 기록했다. **R15 PARTIAL / R16 CONDITIONAL_READY**. R16은 독립 진행할 수 있으나 R15 실 API·실자료 연동, Figma 픽셀 비교 및 M17은 통합 검증 전에 보완해야 한다. 다음 단계 구현, GitHub 변경, commit/push/PR/merge는 수행하지 않았다.

## R15 잔여 환경·자료 연동 검증 · 2026-12-16 · 최종 PARTIAL

- Docker 읽기 상태를 확인했다. Compose 서비스는 실행하지 않았고, tmpfs 전용 격리 PostGIS `ridge-lens-r15-db`와 local-admin backend `8080`을 사용했다. 새 DB에서 Flyway V1~V20 기동, `/api/mountains` 200, 비인증 `/api/admin/session` 401을 확인했다. 제품 로컬 DB의 자격 증명 인증은 실패해 현재 제품 DB/공개 revision/실제 세션은 **NOT_RUN**이다. Vite·fixture·격리 backend·DB는 검증 뒤 종료했고 볼륨은 삭제하지 않았다.
- 로컬 R11~R14 산출물을 격리 fixture API로 제공했다. 실제 원천 GeoJSON은 관악산 291·북한산 523구간이며, publication/revision/기상·세션 메타데이터는 합성이다. 2025 봄/가을 NDVI 명시 조회, 2026-01-08/09 일조 날짜, 01-07 미확보를 확인했다. 01-08 평균 424.1774904173분·낮 575분·291/291, 01-09 425.7937722266분·낮 575분·291/291. 01-08 노출 비율 0.7376999833.
- **PASS (fixture)** 산 전체 291 ID/원천 버전/환경 평균, 단일 구간 ID `1`, AOI ID `1,9,34,58` 4개 및 2,222.5003m 합계를 응답으로 대조했다. 북한산은 분석 원천/날짜 0건으로 반환했다. COG/NDVI Range `bytes=0-1023`은 206이었다. 실제 분석 파일과 통계 값으로 계산했으나 fixture publication·세션은 운영 상태의 증거가 아니다.
- Chrome 시크릿 세션에서 5175 화면의 관악산 291구간, 01-08 일조 요약, 합성 기상을 직접 확인했다. NDVI 단독 및 두 래스터 동시표출 캡처를 열어 검토했다. M17 사용자 승인을 반영해 둘 다 ready인 동시표출은 opacity 각 0.5, 단독은 1.0으로 구현했다. raster effect가 render마다 다시 시작되던 현상을 key/URL 의존성으로 안정화했고, Range 요청 반복이 발생하지 않음을 새 페이지에서 확인했다.
- fixture 재기동 중 열려 있던 탭이 NDVI Range 요청을 반복해 Vite에 `ECONNREFUSED`가 기록됐다. 서버가 정상인 새 탭에서는 요청 수가 제한됐으나 backend 장애 때 재시도 억제는 **PARTIAL**로 남겼다.
- Chrome CLI는 `uv_os_get_passwd returned ENOMEM`, Playwright는 설치되지 않았다. Computer Use로 최초 페이지를 확인했지만 이후 최소화/사용자 입력 감지로 상호작용을 더 진행하지 않았다. 선택 구간 클릭, AOI 실제 그리기·지도 강조, 산/날짜 UI 변경, 전체 토글 조합, 운영 세션·기상·409 및 Figma 픽셀 대조는 **PARTIAL/NOT_RUN**이다. 정적 검사 typecheck/lint/format/build와 `git diff --check`는 PASS다.
- 자세한 분류·증거·제한은 [R15 검증 결과](R15-verification.md)의 “잔여 환경·자료 연동 검증 및 최종 재판정”에 기록했다. **R15 PARTIAL / R16 CONDITIONAL_READY**. R16은 기존 위성영상 관리 및 관리자 인증을 재사용해 착수할 수 있으나 R18/운영 적용 전에 실제 DB·인증 확인과 구간/AOI 브라우저 조작을 보완한다. R16 구현, GitHub 변경, commit/push/PR/merge는 하지 않았다.

## R16 위성영상 관리 · 2026-12-16

- #34 · `feat/#34-satellite-management` · dev `7f0c877` (#39). **구현 완료 / 격리 PASS / 운영 연동 PARTIAL / R17 CONDITIONAL_READY**. [검증 상세와 실행서](R16-verification.md)
- M18 승인 적용. STAC GET은 캐시 전용, 관리자 POST는 외부 검색과 후보 저장. KST 최대 366일·100건씩 10페이지, CSRF·중복·부분 실패 방어. StacController/Service/Test와 RasterRepository의 기존 Python 원천 키 연결 수정. 스키마·Worker·대표 선정·검수·공개 정책 변경 없음.
- Figma 8:925 기반 SatellitePage, SceneSearch, Preview, CSS와 AdminPage/App, NdviRegistration, monitoring/sources 및 EnvironmentMonitor 연결. 산·연도·계절 보유 및 후보 상세, 기존 등록과 작업 요청·재시도, 검수 화면 이동, 공개본 고정 지도 조회. 후보의 원본 밴드 수집·파일 생성은 기존 수동 CLI를 사용한다.
- **PASS** 격리 PostGIS V20과 Spring에서 관리자 401/403/200, 보관된 sentinel-2-c1-l2a 23건 두 차례 재생 후 캐시 23건. 관악산 봄 파일과 격리 manifest로 등록·분석 각 2회, 작업 1건. 최종 조회에서 S2B_T52SCG_20250426T021532_L2A 및 미공개 확인. 기본 컬렉션은 변경하지 않았다.
- **PASS** Chrome 격리 화면 1440×900·1920×1080·2560×1600, 검색·빈 결과·오류·지연·산 전환·세션 만료·이중 요청 차단·재시도·공개 변경. 실제 가을 파일과 합성 공개본으로 지도 291개, 평균 0.72. 캡처 `data/verification/r15-isolated/r16-{1440,1920,2560,map}.png`.
- **PASS** frontend npm run typecheck/lint/format:check/build, backend Gradle offline spotlessCheck build 및 JUnit 36/36, git diff --check. **NOT_RUN** 실제 외부 수집, Worker 신규 계산과 실검수·공개, 제품 DB 확인·변경. 배포 전 공급자 컬렉션과 실제 수집부터 지도 연동까지 확인한다. R17 구현과 커밋·푸시·PR·머지는 하지 않았다.

## R17 운영 관리 및 관리자 로그인 · 2026-12-16 · PARTIAL

- `feat/#35-operations-admin-ui`, 기준 dev `d90fbf4`. 기존 AdminPage를 원천자료·분석 작업/결과·현장점검 기록의 세 탭으로 통합했다. 기존 자료 등록, 작업·검수, FieldInspectionPage 및 관리자 세션/CSRF API를 재사용한다. 로그인 화면은 Figma 8:1609 좌측 브랜드·우측 인증 배치를 반영한다.
- **PASS** frontend typecheck/lint/format:check/build 및 git diff --check. DB/API 변경은 없다.
- **NOT_RUN** 인증/운영 브라우저 상호작용, 세 화면 크기 및 R15/R16 회귀. **R17 PARTIAL / R18 BLOCKED**. 상세는 [R17 검증 기록](R17-verification.md).

## R01 백업 격리 복원 및 V20 검증 · 2026-12-17 · PARTIAL

- `feat/#35-operations-admin-ui` · `d90fbf4`. [데이터 복구 검증 기록](R01-backup-restore-verification.md).
- **PASS 오프라인 대조.** 백업 SHA-256 목록 4/4, raster 6/6, operations 7/7, 공개 리비전이 참조하는 검수 작업 결과 6/6 일치. 검사 범위에서 파일 누락·해시 불일치·DB 참조 누락·DB 행 없는 파일 0건. 원천 업로드 1개는 DB 등록과 파일이 일치하고 산 연결은 없다.
- **PASS 덤프 기준선.** Flyway V1~V16 성공 16건 및 기존 SQL 체크섬 일치. 산 2, 등산로 814, 스냅샷 26, READY 집계 9, 공개 대상 6, 공개 이력 16. V17 사전 데이터 대조에서 스냅샷 구간 및 READY 집계 구간 불일치 0건. 기준 행 해시는 `data/verification/r01-backup-v20-20261217/audit.json`에 저장했다.
- **NOT_RUN 격리 복원·V16→V20·Flyway validate·전후 보존·API.** Docker CLI와 엔진 이용 불가. 후보 `ridgelens-r01-restore-20261217`과 전용 볼륨 3개는 미생성이다. 실제 Docker 리소스와 이름 충돌은 엔진 접근 복구 후 확인한다. 컨테이너 중지와 볼륨 삭제는 각각 0건이다.
- **R12/R13 별도 검토.** R12 384개에서 일조 분석 ID 2개, 파일이 없는 raster manifest 1개와 모의 날짜 불일치 작업 3개를 확인했다. R13 5개 중 두 COG는 R12 사본이며 NDVI 결과 3개는 R01의 두 자산·기존 통계와 실질적으로 일치한다. 추가 자료의 공개 리비전은 확인되지 않았다. 파일 등록, DB 변경 및 공개 이력 생성 없이 종료했다.

### Docker 사용 가능 후 재실행 · 2026-12-17 · PASS

- `desktop-linux`에서 이름 충돌을 확인하고 `ridgelens-r01-restore-20261217` 및 전용 볼륨 3개를 신규 생성했다. 백업 크기·해시를 재확인하고 PostgreSQL 17.5/PostGIS 3.5.2에 V16 데이터와 같은 세트의 두 아카이브를 복원했다. 래스터 6개·operations 7개·공개 참조 결과 6개 일치, 누락·불일치·고아 파일 0건.
- 검증된 `ridgelens_r01_v16`을 보존하고 `ridgelens_r01_v20` 복제본에서 Flyway 12.4.0으로 V17~V20을 적용했다. `validate` 20건, 스키마 V20. 비교 항목 17개의 건수·행 해시와 파일 참조 일치. 스냅샷 26개 봉인 및 신규 경로 테이블과 대표 보호 트리거 확인.
- 읽기 전용 HTTP 검증에서 산 2건, 관악산 291·북한산 523 등산로, 래스터 6개 공개 리비전·콘텐츠 해시, 북한산 시간창 일조 523구간, 미등록 산 404, 미인증 세션 401을 확인했다. 조회 뒤 DB 기준 해시는 동일하다.
- DB·백엔드와 `postgis-data`, `raster-data`, `operations-data` 전용 볼륨을 보존했다. 검증용 컨테이너는 종료 코드 0이다. 제품 환경, 백업 원본, 추가 자료 및 Git 변경은 없다. [복구 검증 상세](R01-backup-restore-verification.md)

## R17 잔여 및 R18 통합 검증 · 2026-12-17

- **R17 FAIL.** 실제 로그인·CSRF·세션 유지/만료/로그아웃, 운영 3탭 및 메뉴 이동, 1440×900·1920×1080·2560×1600 캡처는 통과했다. 관악산 활성 공개본 실제 4건 대비 화면 0건, 다른 작업의 R3 공개 버튼이 열린 상세의 R1을 전송하는 결함을 재현했다. 공개 POST는 브라우저에서 차단했다. [R17 검증](R17-verification.md)
- **R18 PARTIAL / NOT_READY.** 복원자료 2산·814구간, NDVI Range 206·잘못된 Range 416, 전체/단일/AOI API, 북한산 시간창 일조, STAC 캐시, 지속 409와 최근 선택 유지 확인. NDVI 지도 전체 구간 강조색이 색상 범례를 가린다. 일일 일조/COG, 최신 기상, 실제 경로·점검 자료, 외부 STAC 수집, Worker 신규 계산, 실제 자료 검수·공개·복원은 미검증 또는 미확보로 기록했다. [R18 최종 검증](R18-final-verification.md)
- **PASS** 프론트 lint/format/typecheck/build, 백엔드 Gradle spotless/build 및 기존 JUnit 36건, Python 17건, 신규 DB Flyway V1~V20 validate. 기존 V16과 V20의 17개 비교 해시, 원본 백업 9개, 파일 참조 13개 일치. 격리 DB·백엔드와 세 볼륨을 보존했고 만료·캐시 보조 컨테이너만 중지했다. 제품 코드·Git·GitHub 변경과 `ops-r12/r13` 병합은 없다.

### R17·R18 화면 결함 3건 수정 및 재검증 · 2026-12-17

- **PASS R17 공개 화면 2건.** 활성 집계에 실제 공개 상태 요약 API를 사용한다. 관악산 화면과 API에서 활성 4건·이전 개정 8건이 일치했다. 다른 행 상세의 리비전 사용을 차단하고 대상 작업의 최신 리비전을 비교한다. 모의 변경에서는 공개 POST 0건, 모의 409에서는 R3 요청 1회 가로채기 후 자동 재시도 0건 및 목록·상세 재조회 확인. [R17 재검증](R17-verification.md)
- **PASS R18 지도 결함.** 관악산 실제 NDVI 전체 291구간에서 지표색, 실제 단일 구간 290에서 녹색 선과 남색 선택 테두리·범례 확인. 프론트·백엔드 빌드와 검사 통과, JUnit 21건 통과 및 쓰기 가능 PostGIS가 필요한 15건 생략. [R18 재검증](R18-final-verification.md)
- **R18 PARTIAL 유지.** 실제 공개·검수·복원, 외부 STAC 수집, Worker 신규 계산, 공식 일일 일조·COG와 최신 기상은 NOT_RUN. R01 원본 9개 해시, V16·V20 각 17개 비교 해시, 복원 파일 13개 일치. 기존 R17 작업과 격리 DB·볼륨 보존. 이번 수정본 검증용 컨테이너만 중지했다.

## R18 최종 판정 및 1차 개발 종료 기준 · 2026-12-17

- **R17 PASS.** 인증·CSRF·운영 UI 회귀 및 지정 공개 요약/리비전 경합 결함의 수정 검증이 끝났다. 실제 쓰기 공개 동작은 실행하지 않았다.
- **R18 PARTIAL.** R01 복원자료로 검증 가능한 조회·분석·NDVI 지도·파일 참조와 API는 확인했다. 공식 일조/COG, 최신 기상, 점검 기록, 외부 STAC 수집, Worker 신규 계산 및 실제 검수·공개·복원은 NOT_RUN 또는 입력 미확보로 남는다.
- **PostGIS 통합 테스트 PASS.** 전용 `ridgelens-r18-postgis-tests-20261217-recheck` 컨테이너의 named volume 없는 tmpfs DB `ridgelens_test`에서 `WeatherRepositoryLatestPostgisTest`와 전체 suite를 실행했다. 대상 테스트 PASS, JUnit 36건 PASS/실패 0/오류 0/skip 0. fixture의 `collected_at`을 표본 시각 +1분으로 고정해 기준 시각과 일치시켰다. 수정은 테스트 파일만이며 제품 코드는 변경하지 않았다. 컨테이너는 중지했고 R01 DB와 세 볼륨을 보존했다.
- **1차 개발 공식 종료 PASS · 범위 한정.** 지정 R17 결함과 확보된 R01 기반 개발·통합 범위 및 기존 자동 테스트가 통과했다. 이는 운영 배포 승인이 아니다. 상세 후속 게이트는 [R18 최종 검증](R18-final-verification.md)에 기록했다.
- **제한적 시연 PASS, 운영 배포 NOT_READY.** `ridgelens-r01-restore-20261217`의 R01 복원 자료로 조회 전용 데모가 가능하다. 복원본·관측일·자료 품질을 명시하고 신규 수집/Worker 계산/실제 검수·공개·복원, 공식 일조, 최신 기상은 보여주지 않는다.
- 실제 운영 연결 전 필수: 분리된 시나리오에서 쓰기 가능한 검수·공개·복원, STAC 수집, Worker 계산 성공·실패 경로 검증. 공식 일조/COG·최신 기상·현장 기록은 입력이 확보될 때까지 미확보 상태를 유지하고 제공 전에 실자료 검증한다. `ops-r12/r13` 병합, 제품 데이터 변경, Git 이력 변경은 없다.

### PostGIS fixture 수정 후 재검증 · 2026-12-17

- `backend/src/test/java/org/ridgelens/weather/repository/WeatherRepositoryLatestPostgisTest.java`만 수정했다. 모든 sample의 `collected_at`을 valid/issued 시각 이후 1분으로 명시해 DB 현재 시각에 좌우되지 않게 했다. 해당 테스트 단독 실행 **PASS**, 전체 JUnit **36 PASS · 0 FAIL · 0 ERROR · 0 SKIP**.
- 전용 `ridgelens-r18-postgis-tests-20261217-recheck`는 tmpfs only, named volume 및 host mount 0개였으며 검증 뒤 중지했다. R01 전용 Compose/세 볼륨과 백업 원본은 사용·변경하지 않았다.
- R18 **PARTIAL** 유지, 1차 개발 종료는 **PASS(범위 한정)**로 갱신한다. 제한 시연은 읽기 전용 R01 복원본 범위에서 **PASS**, 운영 배포는 **NOT_READY** 유지. 외부 STAC 수집, Worker 신규 계산, 실제 검수·공개·복원은 **NOT_RUN**이다.

### 2026-12-17 · localhost:5173 시연 환경 복구

- dev `c4c7648`에서 Docker 3개 healthy였으나 기본 DB에 산 1개, 등산로 0건이었다. R01 V20과 현재 Flyway 20개 체크섬 일치 확인 후 별도 `ridge-lens-demo-v20_*` 볼륨 3개에 pg_dump/pg_restore 단일 트랜잭션 및 래스터 6개·작업 파일 7개를 복사했다. 파일 SHA-256 13개 일치. 로컬 `compose.override.yaml`로 연결했고 기존 기본·R01 볼륨과 disabled 파일은 보존했다. API·스키마·.env 변경 없음.
- 12월 기본 후보인 2027년 겨울에 일치하는 영상이 없어 M13·M14에 따라 시기를 자동 변경하지 않고 공개본 선택 버튼을 추가했다. 로그인 후 모니터링 복귀, 전체 모드에서 선 클릭 시 단일 선택, 관심 영역 그리기 안내와 완료 시 도형 표시, 길이 기준 확보율 반올림을 수정했다.
- Chrome에서 로그인·로그아웃·재로그인, 운영 작업 목록, 위성영상 상세에서 지도 이동 확인. 5173 프록시 산 2건, 등산로 291/523, 미등록 산 404. 길이 가중 NDVI는 관악산 가을 기대 0.7202771464 → 표시 0.72(291/291), 봄 0.669, 북한산 겨울 기대 0.3388605000 → 표시 0.339(522/523, 길이 99.961%), 여름 0.774. 관악산 가을 138번 858m·0.79, 시험 다각형 8구간·0.743, 초기화 및 봄 래스터 Range 206 확인. 관악산 겨울·여름은 품질 UNKNOWN, 모니터링 VERSION_MISMATCH로 제외.
- Docker 내부 KMA 수집은 timeout. 호스트에서 동일 JAR로 `python scripts/refresh-weather.py gwanaksan` 및 북한산 수집 성공. 두 산 모두 ASOS 108, 08~14시 KST 28건, 재실행 뒤 28건 유지. 14시 4.5°C, 강수·신적설·적설 결측. 화면 새로고침은 저장값 조회만 한다.
- `docker compose config --quiet`, `up -d --wait`, 프론트 이미지 빌드와 컨테이너 내 pnpm lint/format:check/typecheck/build 및 git diff --check 통과. Vite 번들 크기 경고. 백엔드 소스 변경 없이 기존 JAR을 사용해 Gradle 재빌드는 생략했다. 일일 일조 공개본·등록 경로·점검 기록 없음. 외부 STAC 신규 수집, Worker 신규 계산, 실제 검수·공개·복원은 미실행. 로컬 조회 시연 한정이며 운영 배포 판정은 유지한다.

### 2026-12-17 · 관악산 사계절 조회 복구

- 여름 2025-07-10 및 겨울 2026-01-08의 기존 TIFF는 DB SHA-256과 일치했다. 공개 R3와 검수 작업, 등산로 서명, 영상 해시, 활성 ndvi-buffer-v3 및 설정 해시가 일치한다. 구름·그림자 마스크 적용 근거는 미확보다. 기존 목록 SQL이 품질 UNKNOWN까지 VERSION_MISMATCH로 분류해 화면에서 빠졌다. 원본, 검수·공개 이력, DB 스키마, 환경변수는 변경하지 않았다.
- `GET /api/admin/mountains/{id}/monitoring-sources`에서 공개·검수 및 버전 조건을 만족하고 작업과 영상 모두 UNKNOWN인 자료만 별도로 REFERENCE_ONLY로 조회한다. 자동 기본 선택은 정식 자료로 제한했다. `POST /api/admin/mountains/{id}/environment-selection`은 정식 ndvi와 별도로 referenceNdvi 및 segments[].ndvi.referenceValue를 반환한다. 마스크 unknown·평균 provisional인 수치만 원천 구간 길이로 가중한다. 지도, 결과, 위성영상 관리에 참고 여부를 표시했다.
- 독립 SQL 기대값과 API·화면 결과 일치. 여름 0.7855219967 → 0.786, 겨울 0.4936847261 → 0.494. 각 279/291구간, 길이 기준 98.362%, 정식 평균 null·0구간. 결측 145번 null과 잘못된 연도 SEASON_MISMATCH 확인. 봄 0.669, 가을 0.720 및 각각 291/291 유지. Chrome에서 여름 138번 0.834, 동일 관심 영역 8구간 여름 0.804·겨울 0.524, 초기화 및 위성영상 관리 → 겨울 지도 이동 확인. 여름·겨울 실제 지도 캡처는 `data/verification/demo-summer.jpeg`, `data/verification/demo-winter.jpeg`에 있다.
- Gradle spotlessCheck build 및 tmpfs PostGIS 전체 37건 통과(실패·오류·생략 0), pnpm lint/format:check/typecheck/build 통과. Vite 대형 번들 경고 유지. Docker 이미지 재빌드 후 5173에서 3개 서비스 healthy. 빠른 래스터 전환 시 이전 타일의 AbortError·disposed 콘솔 메시지가 남았으나 최종 선택한 관측일과 지도·분석 결과 일치 확인. 마스크 재생성이나 신규 영상 수집·공개는 하지 않았다.

### 2026-12-17 · 관악산 일조환경 시연 복구

- 시연용 복제 DB에 2026-01-08 기존 일조 통계는 있으나 공개 작업과 활성 일일 자료가 없어 날짜를 선택할 수 없었다. 기존 복원 볼륨과 기본 볼륨을 유지하고 로컬 `ridge-lens-demo-v20`의 DB·운영 파일에만 반영했다. DB 스키마, API, 환경변수 변경 없음.
- 원본과 같은 지형 버전 `dd9092e571fb2dcd0179c8eeb43e8bfac752ba7b074af611b8213ce8b9d35556`을 유지하기 위해 기존 EPSG:32652 격자와 분석 모듈을 오프라인으로 사용했다. 새 작업용 EPSG:5179 격자와 혼용하지 않았다. 원본 DSM 2장, AOI·격자·등산로의 체크섬 및 DB 291구간 확인. 등산로 서명 `f690287146a1087bb8b19d572551ae68`. 30m 격자, 구간 버퍼 30m, 가림각 10km·2°, KST 자정부터 다음 자정까지 5분 간격. 구름과 실제 기상은 반영하지 않는 잠재 직사 일조다.
- 로컬 `data/verification/demo-sun-20261217/`에 검산 스크립트와 산출물을 보관했다. 저장소 루트에서 기존 분석 환경으로 `python data/verification/demo-sun-20261217/compute.py 2026-01-08 2025-04-26 2025-07-10 2025-10-28` 실행. analysis.sunlight, segment_sunlight, daily_sunlight_cog 사용. 각 날짜의 24시간 합계와 일일 격자 전 픽셀 일치, 유효 픽셀 5,879개. 겨울 COG SHA-256 `1aa3314090426099297f39bfd4ae2401dbacbc403964d5660c7811f457d58b51`과 291행이 R12 기준과 일치했다. 0분·NoData·575분 표본 일치. 겨울 길이 가중 평균 기대 424.1774904172449분, 실제 424.177490417263분.
- `restore.py`에서 별도 요청 키 `offline-terrain-replay-v1`로 시연 DB에 작업을 등록하고 operations_worker의 claim·finish, 기존 관리자 검수·공개 API를 사용했다. 일일 결과 4건 모두 R1, 중복 없는 공개 범위 4개. 겨울 재실행 시 기존 작업 재사용. `GET /api/admin/mountains/gwanaksan/daily-sunlight?date=YYYY-MM-DD` 결과는 `<날짜>-verified.json`에 보관했다. 날짜별 291/291구간, 총 99,819.7m, 전 구간 값과 ID 대조 일치. COG 전체 SHA와 부분 요청 206, 잘못된 범위 416 및 리비전 409 확인.

| 일조 모의일 | 낮 길이(분) | 길이 가중 평균(분) | 분석 ID |
| --- | ---: | ---: | --- |
| 2025-04-26 | 805 | 704.0 | `04a3a986426ebfa94368470a58cf8f57cfdc4c4b5f4e527da733bd58c8cf19c0` |
| 2025-07-10 | 865 | 759.6 | `9e89ed7fe1028b090533634f86f707088b62b01a2c3c934c75f5f104d865a8a6` |
| 2025-10-28 | 640 | 508.4 | `da2510f52363d0615a88c2fca9542fd02f390d4902800d66141ba38b4fe25fa5` |
| 2026-01-08 | 575 | 424.2 | `de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2` |

- EnvironmentMonitor에서 일조 모의일·NDVI 관측일을 구분해 표시하고 공개 자료가 일치하는 날로 직접 맞추는 버튼과 일조 리비전 번호를 추가했다. README에 조작 순서를 기록했다. Chrome에서 겨울 138번 430.7분, 관심 영역 8구간 400.3분, 초기화 후 424.2분과 확대 격자 확인.
- `python -m unittest analysis.test_daily_sunlight_cog analysis.test_sunlight analysis.test_segment_sunlight analysis.test_terrain` 6건 통과. Docker에서 pnpm lint, format:check, typecheck, build 통과. Vite 번들 크기 경고 유지. 백엔드 코드 변경이 없어 이번 일조 복구에서는 Gradle 재실행 생략. 자동 계산용 DSM 등록, 신규 날짜 예약, 북한산 일조 공개는 수행하지 않았다.
- 재배포한 5173 Chrome에서 4일 모두 평균·유효율·영상과 통계의 공개 버전 일치 확인. 여름 NDVI 0.786(참고) 선택 후 일조 모의일 2026-01-08 → 관측일 맞추기 → 2025-07-10, 759.6분 확인. 레이어 토글 네 조합과 북한산 전환 시 일조 날짜·값·토글 초기화, 관악산 복귀 확인. 봄 관측일 맞추기 후 0.669와 704분 확인.

### 2026-12-17 · 북한산 사계절 식생·일조 시연 복구

- 시연 DB에서 북한산 여름(2025-06-22)·겨울(2026-02-20) NDVI만 공개 연결돼 있었고 일일 일조 공개본은 없었다. 원본 GLO-30 DSM, 30m 분석 격자, 2016 등산로와 22809e937fb3ef8eda06b0ca638b23e38c65db80f2575b007c10c31c85e74659 지형 산출물을 확인했다. 기존 bukhansan-trails.geojson SHA-256 1ebc711e5a7c2e358fc94c8323341c86fe8b5754d7f143b6d8fb594196476333 및 지형·격자·DSM 체크섬이 일치했다. 현재 DB 523개 구간과 각 도형 차이는 Hausdorff 거리 1e-12 미만이었다.
- 기존 검수 산출물의 봄·가을 NDVI COG를 기존 등록 API와 NDVI Worker로 연결하고 기존 검수·공개 절차를 이용했다. COG/통계 자료는 봄 SHA-256 0fb5245b5b97f18ea8246a6e8c20aa1cba0288afd703ae0b3f6e83f6f081aeca, 가을 aee7a86c8e543b9e9348eddf5c08bd186846f163d02d8f4fbb8a6f2698e85a14다. 모두 ndvi-buffer-v3, 523개 구간, APPLIED, 공개 R1. 여름·겨울 기존 공개 자료도 유지했다. 산 전체 표시값은 봄 0.629, 여름 0.774, 가을 0.727, 겨울 0.339. 겨울은 522/523구간, 길이 기준 약 99.961%이며 구간 527 값은 null이다.
- 기존 북한산 지형 자료로 NDVI 관측일과 같은 한국시간 하루의 전체 일조를 재계산했다. 기존 분석 모듈로 태양 위치·지형 가림을 5분 간격으로 누적하고 30m COG와 구간 평균을 생성했다. 네 날짜 모두 격자 유효 셀 11,362개, 등산로 523/523개. 매일 결과와 원시 24개 시간창의 격자합이 일치했다. 구간 길이 가중 평균과 API 응답도 대조했다.

| NDVI 관측일·일조 모의일 | 낮 길이(분) | 길이 가중 평균 잠재 일조(분) | 분석 ID |
| --- | ---: | ---: | --- |
| 2025-04-26 | 810 | 681.1147 | 9a2a139ad447e8c8d8a47c181c362c21e493768d7a10bff71199bbaed2eea7a0 |
| 2025-06-22 | 875 | 735.8835 | 5bbd867dd90b98c7d376649003f6db931d788a2aa74521e859f7d183aecfcea9 |
| 2025-10-28 | 640 | 498.2472 | d526e184a6c4de4d6b2687af465e27a66df13bd7bf4b52b50fd2221ed37a6aad |
| 2026-02-20 | 650 | 516.1746 | 07f44eab38658a92e657fa036566fec9382b4e983b07f1ce834aedf691b171df |

- 네 날짜 모두 기존 관리자 API로 분석 작업을 등록해 R1 검수·공개했다. NDVI 등록·분석은 기존 산출물로 처리했고, 일조 결과는 동일한 기존 데이터 계약의 격리된 오프라인 지형 재생 작업으로 공개했다. 새 DSM을 DB에 적재하거나 다른 날짜·산의 공개 상태를 바꾸지 않았다. 래스터 전체 SHA-256, Range 206, 잘못된 범위 416을 확인했다.
- Chrome localhost:5173에서 북한산 식생 사계절과 일조 사계절 날짜 선택, 산 전체 통계, NDVI·일조 지도 토글 및 동시 표시를 확인했다. 겨울 화면 캡처는 data/verification/demo-bukhansan-20261217/bukhansan-winter-both-layers.jpeg. 상세 실행 자료와 JSON 응답은 같은 로컬 디렉터리에 보관했다. README 시연 절차와 계절 값을 갱신했다.
- Docker db, backend, frontend healthy. NDVI 작업을 처리하는 기존 analysis-worker는 시연 자료 처리 뒤 중지했다. 스키마·API 계약·프론트엔드 코드는 변경하지 않았다. 새 단위 테스트는 실행하지 않았고 등록·공개 API, 래스터 요청과 브라우저 화면을 직접 검증했다. 잠재 일조는 실제 기상·운량이 반영된 관측 일조가 아니다.

### 2026-12-17 · 사용자 요청 — 겨울철 점검 계획 및 제설·결빙 조치 관리

- 기존 현장점검은 `trail_inspections` 0건, `inspection_revisions` 0건이었다. 운영 화면의 계획 탭은 미연결 안내만 있었고 계획·작업 API가 없었다. 이 요청은 별도 사용자 범위로 처리했으며 R10 조사·설계 단계를 완료 처리하지 않았다.
- Flyway V21 `winter_inspection_plans_and_actions`를 추가했다. 산/구간별 점검 계획(예정일, 정기·적설·결빙 초점, 담당자, 메모)과 수정·취소 이력, 계획에 연결된 제설·결빙·임시 통제 작업(예정·진행·완료·취소)과 수정 이력을 별도 append-only 테이블로 저장한다. 구간 자료 버전을 계획에 보존하고, segment ID는 API에서 문자열로 다룬다. 관리자 세션/CSRF 규칙을 유지했다.
- 운영 화면에 계획 생성·수정·취소, 구간 목록 선택, 조치 추가 및 상태 편집을 연결했다. 실제 현장 관측 화면과 별도 탭으로 두었다. 완료 상태는 관리자가 실제 완료 시각을 입력해야 저장된다. 점검, 계획, 조치 예시 레코드는 추가하지 않았다.
- 현재 Compose DB는 시작 시 Flyway V20이었으며, 배포 후 V21 성공을 확인했다. 조회 건수는 실제 점검 0, 점검 리비전 0, 계획 0, 계획 리비전 0, 조치 0, 조치 리비전 0이다. 마이그레이션은 추가 테이블만 만들었다. Compose가 `ridge-lens-demo-v20_*` 볼륨을 사용 중임을 확인했고 이전 `ridge-lens_*` 볼륨은 건드리지 않았다.
- 백엔드 `./gradlew.bat spotlessApply spotlessCheck build` PASS. 프론트 컨테이너에서 `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` PASS(355 modules; 기존 500KB 초과 번들 경고). `docker compose config --quiet`, `docker compose up --build -d --wait backend frontend`, 전체 서비스 health 확인, `git diff --check` PASS. `GET /api/admin/mountains/gwanaksan/winter-plans` 비인증 응답은 예상대로 401.
- Chrome에서 `http://localhost:5173/`의 환경 모니터링 화면이 열리는 것과 관리자 인증 게이트를 확인했다. 시연 DB에는 관악산 291개·북한산 523개 구간과 활성 관리자 1명이 있다. 새 Compose 백엔드의 관리자 자격/세션은 제공되지 않아 인증 후 계획 등록·수정 API와 해당 화면 조작은 직접 검증하지 않았다. 로그인 후 **운영 관리 → 겨울철 점검·조치**에서 실제 일정·담당자를 입력하면 시연할 수 있다. 실제 결빙 관측, 안전 판정 또는 자동 완료 기능은 제공하지 않는다.

### 2026-12-17 · 전체 시연 흐름 및 첫 화면 개선

- 로그인 전 우측의 빈 결과 패널을 기능 중심 4단계 시연 안내로 바꿨다: 사계절 환경, 구간/AOI 분석, 위성자료 운영, 겨울철 점검·제설·결빙 조치. 관리자 로그인 시작 버튼과 “연도·계절 미선택” 상태를 추가해 빈 화면과 `—년` 표시를 없앴다. 현장 기록을 입력해야 실제 점검·조치 현황이 표시된다는 점을 안내한다.
- 관리자 첫 화면의 중복 운영 제목을 정리하고 겨울철 점검·조치 화면으로 가는 바로가기를 추가했다. README에도 첫 화면 안내를 이용하는 시연 순서를 기록했다. 기능 시연 안내는 공개 데이터와 기존 기능을 가리키며 실제 점검·계획·조치 레코드는 만들지 않았다.
- API 읽기 결과: 산 2개, 관악산 구간 291개, 북한산 구간 523개. 각 산의 NDVI 자산은 봄·여름·가을·겨울 각 1개씩 총 4개다. 관악산 기존 일조 시간창 `2026-01-08 09:00–10:00 +09:00` 응답에서 분석 ID·지형 버전과 291개 구간 항목을 확인했다. 1920×1080 브라우저에서 안내와 지도/패널의 배치를 확인했다.
- 변경 파일: `frontend/src/features/monitoring/EnvironmentMonitor.tsx`, `frontend/src/features/monitoring/environment-monitor.css`, `frontend/src/pages/admin/AdminPage.tsx`, `frontend/src/pages/admin/admin.css`, `README.md`. 프론트 `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` 및 `git diff --check` 통과(기존 Vite 500KB 초과 번들 경고). 재빌드된 프론트에서 화면을 확인했다.
- 관리자 인증 후 계획/조치 등록은 계정 자격이 제공되지 않아 다시 조작 검증하지 않았다. 계획 0건, 조치 0건 및 실제 현장점검 0건은 유지한다. 확인 과정의 마지막 `docker compose ps --all`은 현재 셸의 Docker 엔진 권한 거부로 실행되지 않았으며, HTTP 시연 화면/API는 응답했다. 직전 겨울 기능 배포 시 Compose health 검사는 통과 기록이 있다.

### 2026-12-17 · 선택 위성 후보 NDVI 생성·등록·구간 분석 흐름

- 기존 `analysis.refresh_season` 처리의 `process_candidate`, `write_cog`, 자산 검사·manifest 검증을 재사용하는 선택 후보 준비 경로를 추가했다. UI는 저장된 Earth Search 후보의 provider/collection/item ID를 관리 API로 전달하고, 서버는 후보의 산 연결 및 HTTPS red/nir/scl 밴드 링크를 검증한 뒤 기존 `analysis_jobs`에 `NDVI_REFRESH` 작업을 넣는다. V22는 작업 유형 허용 목록만 확장한다.
- 기존 `analysis-worker`가 선택 장면의 SCL 마스크와 AOI 픽셀 비율을 계산하고 COG·품질 JSON·manifest를 만든다. 품질 하한은 `UNCONFIRMED`, 등록 품질 상태는 `UNKNOWN`으로 둔다. 성공 시 인증된 최종화 API가 기존 `RasterService.registerGenerated`와 `AnalysisJobs.request(NDVI)`를 호출해 래스터를 미공개로 등록하고 구간 분석 작업을 생성한다. 운영자가 검수/공개하지 않는 한 활성본은 바뀌지 않는다.
- 위성영상 상세에 흐름 시작 버튼, 대기/실행/생성 실패/등록 연결 실패/구간 분석 상태, AOI 유효 비율, 재시도를 연결했다. 작업 상태를 주기적으로 갱신하며 `NDVI_REFRESH` 작업을 공개 검수 목록에서 제외했다. Worker가 operations 프로필로 실행되어야 한다는 안내를 화면과 README에 추가했다.
- 검증: 세 수정 프론트 파일 Prettier 통과, `python -m py_compile analysis/refresh_season.py analysis/operations_worker.py` 통과. 프론트 lint는 로컬 `node_modules/.pnpm/eslint.../package.json` 접근 권한 오류로 중단되어 format/typecheck/build를 이번 수정 상태에서 실행하지 못했다. Gradle 검증은 기본 `C:\.gradle` wrapper lock 경로 생성 권한 오류로 시작하지 못했다. 새 테스트는 요청되지 않아 실행하지 않았다.
- Docker 엔진 접근 및 관리자 브라우저 도구가 현재 실행되지 않아 V22 적용, Compose rebuild, 외부 STAC 밴드 다운로드, 실제 로그인·화면 end-to-end 및 Worker 결과 검증은 미실행이다. DB/래스터/공개 자료에는 변경을 가하지 않았다.

- 후속 확인: `corepack pnpm format:check` 전체 통과, Python AST 구문 확인 통과, `git diff --check` 통과. `corepack pnpm typecheck`은 `frontend/node_modules/.pnpm/typescript.../tsc` 열기에서 `EPERM`으로 중단됐다. Gradle 검사는 임시 사용자 캐시로 다시 시도했지만 Gradle 9.7.1 배포본을 받는 네트워크 연결이 `Permission denied`로 차단되어 시작하지 못했다. 테스트는 요청되지 않아 실행하지 않았다.

### 2026-12-17 · 위성영상 검색 조건의 연월 선택

- 신규 위성영상 검색의 달력 입력을 연도·월 선택 박스로 바꿨다. 연도는 한국시간 기준 현재 연도와 직전 4년만 제공하고, 현재 연도의 미래 월은 비활성화한다. 선택한 월의 첫날과 말일을 기존 `start`·`end` 형식으로 전달한다. 최대 구름량은 0~100%를 20% 간격으로 고르고 기본값은 40%다. 백엔드 API 및 DB 변경은 없다.
- `docker compose up --build -d --wait frontend` 완료 후 DB·백엔드·프론트엔드 health 확인. 컨테이너 내 `pnpm build`와 수정 파일 ESLint·Prettier 검사는 통과했다. 전체 `pnpm lint`는 이번 변경과 무관한 기존 `SatellitePage.tsx`의 React effect/ref 규칙 위반 3건으로 실패했다. `git diff --check` 통과. 테스트 스위트와 브라우저 조작은 실행하지 않았다.

### 2026-12-18 · 후보 NDVI 생성부터 검수·공개까지 한 화면으로 연결

- 선택한 위성 후보 상세에서 NDVI 생성 상태와 실패 재시도를 유지하면서, 등록된 미공개 COG 미리보기·AOI 유효 비율·구간별 산출 개수를 표시한다. 구간 분석이 성공하면 같은 상세에서 산출물 검수와 공개를 순서대로 진행하고 공개 개정을 확인할 수 있다. 기존 작업 생성·Worker·분석·검수 및 공개 계약은 유지했다.
- 검수 전 NDVI 확인을 위해 관리자 인증이 필요한 `/api/admin/jobs/{id}/ndvi-refresh/raster-content` 경로를 추가했다. 성공 및 등록된 NDVI_REFRESH 작업의 자산이 같은 산에 연결된 경우만 스트리밍한다. 공개 래스터 경로의 접근 조건은 바꾸지 않았다. DB·Flyway 변경은 없다.
- 백엔드 `spotlessCheck bootJar` 통과. `docker compose up --build -d --wait frontend` 및 DB·백엔드·프론트엔드 health 통과. 컨테이너 `pnpm build`와 수정 화면 Prettier 검사는 통과했다. 미인증 프리뷰 요청은 401을 반환했다. 수정 화면 ESLint는 기존 `SatellitePage.tsx`의 effect/ref 규칙 위반 3건으로 실패했다. 인증된 실제 래스터 프리뷰와 브라우저 화면은 Computer Use 브라우저 호스트가 unavailable이고 Chrome 창이 최소화 상태라 확인하지 못했다. 테스트 스위트는 실행하지 않았다.

### 2026-12-18 · R16 NDVI 전체 산출물 목록과 한 화면 검수·공개

- 위성영상 관리에 산별 NDVI 전체 산출물 목록을 추가했다. 관측일, 품질, 생성 작업, 구간 분석 상태·통계 수, 공개 상태·개정 번호를 카드에 표시하고, 선택하면 관리자 전용 큰 미리보기와 구간별 통계를 확인할 수 있다. 산을 바꾸면 이전 선택과 목록을 비운다. 다수의 래스터를 한꺼번에 열지 않도록 카드 미리보기는 화면에 가까워질 때 불러온다.
- 관리자 `monitoring-sources` 응답에 산출물별 최신 NDVI 분석 작업 및 NDVI_REFRESH 생성 작업을 연결했다. `/api/admin/mountains/{mountainId}/raster-assets/{assetId}/content`는 산·자산 연결을 확인하고 관리자 경로에서만 스트리밍한다. `/api/admin/jobs/{id}/ndvi-stats`는 작업 산출 파일 체크섬을 검증한 뒤 구간 ID를 문자열로 반환한다. 공개 래스터 API와 환경 모니터링의 공개본 선택 조건은 변경하지 않았다.
- 선택 산출물의 `검수 완료 및 공개 적용`은 `POST /api/admin/jobs/{id}/review-and-publish?expectedRevision=...` 한 번으로 검수 기록과 공개 개정을 같은 트랜잭션에서 처리한다. 검수 전 검증 또는 공개 중 오류가 나면 검수 기록과 DB 공개 상태가 함께 롤백된다. `검수만 완료하고 보류`는 기존 검수 경로를 이용하고, 이후 상세에서 공개 적용할 수 있다. 분석 작업 목록의 실패·재시도와 결과 목록의 이력·복원은 유지했다. Flyway/DB 스키마 변경은 없다.
- 검증: 백엔드 `spotlessCheck test bootJar` 통과(37개 결과, 실패/오류 0, skipped 15). 프론트 `format:check`, `typecheck`, `build` 통과(356 modules; 기존 500KB 초과 번들 경고). 전체 ESLint는 기존 `SatellitePage.tsx`의 `react-hooks/set-state-in-effect` 1건과 `react-hooks/refs` 2건으로 실패했으며 이 변경으로 새로운 lint 오류는 추가되지 않았다. `docker compose config --quiet`, 전체 Compose build/health와 마지막 프론트 재빌드/health 통과. `git diff --check` 통과.
- 현재 Compose DB의 관악산 NDVI는 4건(공개 3, 검수 완료·보류 1)이며 네 건 모두 분석 성공, 각각 291/291 구간 통계를 가진다. 후보 생성 작업 연결 쿼리도 네 건 모두 성공 상태로 확인했다. 공개 NDVI 목록은 3건만 반환했고 관리자 목록과 미리보기는 비인증 요청에 401을 반환했다. 현재 DB에는 실패 작업이 없어 실패·재시도 동작은 실제 작업으로 재현하지 않았다. 공개 이력은 최대 revision 10까지 존재함을 확인했으나 복원 요청은 현재 공개본을 변경하므로 실행하지 않았다. 관리자 인증 후 화면 조작 및 검수·공개 실패 주입 검증은 이번 세션에서 수행하지 않았다.


### 2026-12-18 · 후보 처리 한 번 요청 후 NDVI 등록과 구간 분석 자동 연결

- 위성영상 관리의 별도 등록 NDVI 산출물 목록, 수백 개 구간 통계 표, 화면 안 검수·공개 조작과 수동 등록/분석 요청을 제거했다. 계절별 기존 보유 영상과 신규 후보 검색은 유지한다. 신규 후보에는 이 후보로 NDVI 생성·등록·구간 분석 버튼 하나만 둔다.
- 버튼은 NDVI_REFRESH 작업을 요청한다. 화면이 작업 목록을 폴링하다 생성 성공을 감지하면 POST /api/admin/jobs/{id}/ndvi-refresh/register를 자동 호출하고, 기존 등록 트랜잭션이 래스터를 등록한 뒤 NDVI 구간 분석 작업을 요청한다. 프론트는 연결 작업 상태를 갱신하며 운영 관리의 분석 작업/결과 화면으로 이동할 수 있게 했다. 등록 API의 네트워크 오류·408·429·5xx는 총 3회까지 자동 시도하고, 이후 실패는 분석 작업 확인 링크로 안내한다. 재시도는 무한 반복하지 않는다.
- 운영 관리의 실패 작업 재시도 및 분석 결과 확인/공개 기능은 기존 위치에 유지한다. 이번 정리에서 백엔드 API·DB/Flyway 스키마는 변경하지 않았다. 실제 외부 후보를 대상으로 한 인증된 생성 작업은 실행하지 않았고, analysis-worker 컨테이너는 기동 상태를 확인했다.
- 검증: pnpm format:check, pnpm lint, pnpm typecheck, pnpm build 통과(기존 500KB 초과 번들 경고). docker compose config --quiet, docker compose up --build -d --wait frontend, docker compose ps 통과. DB·백엔드·프론트엔드 healthy, analysis-worker 실행 중이며 /api/mountains가 관악산·북한산을 반환했다.

### 2026-12-18 · 공개 전 NDVI 관리자 미리보기 연결

- 원인: 계절별 NDVI 카드에는 공개본 판정을 통과한 경우에만 공개 래스터 URL이 연결된다. 비공개 분석 자산은 URL이 없어서 `미리보기 미제공`으로 표시됐다. 관악산 DB에서는 등록 자산 8건 중 3건이 미공개였고, 별도 1건은 현재 revision이 `visible=false`였다. 캐시된 STAC 후보 163건은 모두 HTTPS 썸네일이 있어 후보 썸네일 누락은 원인이 아니었다.
- 위성영상 관리 화면에서는 공개 영상에 기존 공개 URL을 쓰고, 그 외 등록 NDVI에는 관리자 전용 `/api/admin/mountains/{mountainId}/raster-assets/{assetId}/content` 경로를 쓴다. 새 경로는 mountain-asset 연결과 NDVI 여부를 확인하고 `AdminSessions` 인증 필터를 거친다. 공개 URL과 환경 모니터링 접근 조건은 유지했다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과. 백엔드 `spotlessCheck build` 통과. `docker compose up --build -d --wait frontend` 후 DB·백엔드·프론트엔드 healthy, Worker 실행 중. 비인증 관리자 미리보기는 401, 같은 미공개 자산의 공개 경로는 404를 반환했다. 로그인한 브라우저에서 래스터가 실제 렌더링되는 장면은 확인하지 않았다.

### 2026-12-18 · NDVI 후보 분석 완료 후 환경 지도 자동 적용

- 원인: 후보 생성·등록 흐름이 구간 NDVI 작업을 enqueue한 뒤 종료되고, 기존의 검수·공개 API 호출은 제거된 위성영상 화면에만 연결돼 있었다. 관악산 2026-10-08 후보도 생성과 291개 구간 분석은 성공했지만 공개 개정은 만들어지지 않았다.
- 신규 NDVI 후보 요청에 자동 적용 의도를 기록하고, 등록이 만든 NDVI 작업이 성공하면 위성영상 화면이 관리자 전용 자동 공개 API를 이어 호출한다. API는 기존 분석 파일 체크섬, 래스터, 등산로 스냅샷, 구간 통계를 동일 트랜잭션에서 다시 검증한 뒤 개정 이력과 활성 포인터를 함께 기록한다. 품질 상태 `UNKNOWN`은 기존 응답 규칙에 따라 참고용으로 노출한다. 실패 시 이전 공개본은 유지된다.
- 등록/분석의 비동기 상태와 공개 적용 완료·실패를 화면에 표시하고, 자동 처리 작업은 운영 관리에서 수동 검수·공개 버튼 대신 자동 적용 상태를 보여준다. 구버전에서 분석까지만 끝난 미공개 후보는 한 번의 재처리 요청으로 새 자동 흐름을 탈 수 있게 했다. Flyway 변경은 없다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 500KB 초과 번들 경고). 백엔드 `spotlessCheck bootJar` 통과. `docker compose up --build -d --wait backend frontend`와 `docker compose ps` 통과, DB·백엔드·프론트 healthy, analysis-worker 실행 중. 테스트 스위트는 실행하지 않았다.
- 현재 DB의 기존 2026-10-08 작업은 변경 전 작업이라 아직 미공개로 유지되며, 새 화면에서 재처리 CTA를 선택해야 자동 적용된다. 2026-10-28은 기존 공개 개정 3으로 유지된다. 10-08을 새 흐름으로 적용하면 같은 산·계절의 현재본은 새 개정으로 교체되고 이전 공개본은 이력에 남는다. 인증된 후보 재처리 및 공개 적용은 실제 실행하지 않았다.

### 2026-12-18 · NDVI 자동 적용 500 오류 수정

- 원인: `analysis_jobs.reviewed_by`는 `admin_accounts.username` 외래 키인데 자동 적용 코드가 존재하지 않는 `SYSTEM:NDVI_AUTO`를 저장했다. 2026-11-07 관측 후보는 생성과 291개 구간 분석이 성공했지만 공개 트랜잭션이 롤백되어 개정이나 활성 포인터가 생성되지 않았고, 기존 공개본은 유지됐다.
- 자동 검증 기록에 인증된 관리자 ID를 사용하도록 수정했다. 실패 후 같은 분석 결과를 재시도할 수 있게 화면에 `자동 반영 재시도` 버튼을 추가했다. Flyway 스키마와 기존 데이터는 변경하지 않았다.
- 검증: 프론트 포맷·린트·타입 검사·빌드, 백엔드 `spotlessCheck bootJar`, Compose backend/frontend 재빌드·health 통과. 재배포 후 DB의 분석 작업은 `SUCCEEDED`이나 아직 `applied_at`과 공개 개정이 없음을 확인했다. 수정 코드로 인증된 재시도는 실행되지 않아 실제 공개 완료는 미검증이다. 재배포 과정에서 관리자 세션은 재로그인이 필요할 수 있다.

### 2026-12-18 · 운영 관리 원천자료 업로드와 작업 진행 상태 개선

- 백엔드 확인: `POST /api/admin/files`는 `source_files`에 파일과 체크섬만 저장하며 산 ID를 받지 않는다. `analysis_jobs.mountain_id`에는 mountains FK가 없고 INTAKE 요청은 산 ID 형식만 검증한다. Worker 미리보기가 성공한 뒤 승인·등록을 하면 `SourceIntake`가 같은 트랜잭션에서 파일을 선택 산의 등산로/DSM 연결 테이블에 연결한다. 대상 산이 없으면 이 단계에서 `mountains`를 생성한다.
- 상단 운영 도구막대에 산 선택을 왼쪽에, `새 분석 요청` 아래 `원천 파일 올리기`를 오른쪽에 배치했다. 업로드는 대화상자에서 등산로 ZIP 또는 DSM GeoTIFF, 연결 산 및 필요한 원천 메타데이터를 받아 파일 업로드와 INTAKE 작업 생성을 이어서 실행한다. 새 산 선택은 ID·이름·좌표 및 별도 위성 검색 AOI를 받는다. Worker가 AOI를 검증하며 승인·등록 때 `analysis_area`와 `stac_search_area`를 각각 저장한다. 원시 JSON 등록 요청 UI를 제거하고 안전한 미리보기 승인 단계는 보존했다.
- 작업 목록의 산/유형/상태 필터를 제거하고 선택 산의 작업을 한 화면에 표시한다. QUEUED/RUNNING은 4초 폴링과 불확정 progress 표시기로 행 및 상세에서 확인한다. 새 분석 요청은 대화상자로 옮겼고 작업 상세, 취소·재시도·미리보기 승인, 결과 검수·공개 동작을 유지했다. DB 스키마 변경이나 Flyway 마이그레이션은 없다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 500KB 초과 번들 경고). 백엔드 `spotlessCheck bootJar` 통과. `docker compose up --build -d --wait backend frontend analysis-worker` 통과; DB·백엔드·프론트엔드·Worker 상태를 확인했고 프론트 HTTP 및 `/api/mountains` 응답을 확인했다. 테스트와 로그인 브라우저 조작, 실제 원천 파일 업로드·승인은 실행하지 않았다.

### 2026-12-18 · 위성영상 NDVI 진행 상태 국소 갱신

- 원인: 진행 상황을 확인할 때마다 위성영상 목록과 작업을 함께 다시 요청했고, 새 응답 전까지 화면 전체를 로딩 상태로 바꿔 깜빡임이 발생했다.
- 백그라운드에서는 작업 목록만 4초 간격으로 조회하고 선택된 영상의 상세 상태를 갱신한다. 기존 보유 영상과 카드 미리보기는 새 응답을 기다리는 동안 유지한다. 요청 직후 대기 작업을 화면 상태에 추가해 폴링 전에도 진행 표시가 이어지도록 했다.
- 영상 상세에 값이 없는 HTML `<progress>`를 추가해 요청 접수, NDVI 생성, 구간 분석, 환경 지도 반영 단계를 불확정 진행 상태와 함께 보여준다. DB와 API 계약 변경은 없다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 대용량 JS 청크 경고). `docker compose up --build -d --wait frontend` 완료; Compose 의존성으로 backend도 재빌드됐다. DB·백엔드·프론트 healthy, analysis-worker 실행 중이며 프론트 HTTP와 `/api/mountains` 응답을 확인했다. 인증된 화면 조작 및 실제 NDVI 작업 실행은 하지 않았다.

### 2026-12-18 · 운영관리 분석 작업·결과 탭과 페이지네이션

- 운영관리의 분석 작업 및 결과 화면을 단일 목록으로 바꿨다. `분석 작업` 탭이 기본 선택이며 `분석 결과`와 전환하면 페이지가 1로 초기화된다. 두 목록을 나란히 보여주던 상태 요약 카드를 제거하고, 전체 건수·10건 단위 범위·이전/번호/다음 페이지를 표시한다. 목록은 기존 작업 상세·취소·재시도·검수·공개 기능 및 실제 API 자료를 사용한다.
- 기존 `GET /api/admin/jobs`는 최근 100건을 반환하므로 기존 위성영상 화면과 호출 호환성을 유지하고, 관리자 전용 `GET /api/admin/jobs/page?mountain=&panel=&page=`를 추가했다. 서버에서 총 건수, 패널별 필터, 페이지당 10건, 현재 작업의 대기/실행 여부를 조회한다. 대기/실행/완료/실패 배지 색상을 맞추고 실행 중에는 퍼센트를 뜻하지 않는 4점 불확정 표시기를 보여준다. 운영관리 맨 아래 위성영상·환경설정 바로가기는 제거했다. DB 및 Flyway 변경은 없다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 500KB 초과 JS 청크 경고). 백엔드 `spotlessCheck bootJar`, `test` 통과. `docker compose up --build -d --wait backend frontend analysis-worker`와 프론트 변경 반영을 위한 재빌드 모두 성공, DB·백엔드·프론트·Worker healthy. `/api/mountains`는 산 2건을 반환했고 새 관리자 페이지 경로는 인증 없이 401을 반환했다. Compose DB에는 작업 30건(전부 `SUCCEEDED`), 성공한 NDVI/SUNLIGHT 결과 15건이 있어 10건 페이지의 예상 페이지 수는 각각 3/2이며, DB 조회로 작업/결과 필터 조건을 확인했다. 현재 대기/실행/실패 작업은 없어 해당 실시간 상태 전환을 관찰할 데이터는 없었다. Chrome에서 RidgeLens 탭은 발견했으나 사용자 입력 감지 뒤 브라우저 상태 캡처에 실패해 로그인 UI에서 탭 전환·페이지 이동을 직접 조작하지 못했다. 따라서 실제 브라우저의 빈 목록·상태 갱신·조회 실패/로딩 표시는 미검증이며 구현의 API 응답 분기와 컴포넌트 코드를 기준으로 확인했다.

### 2026-12-18 · 운영관리 분석 탭 상태 유지와 원천자료 도구 위치 조정

- 분석 작업·결과 화면을 각각 계속 마운트한 채 비활성 화면만 숨겨 탭 전환 후 목록 페이지 상태가 유지되게 했다. 두 목록의 범위는 전체 산으로 설정했다. 분석 목록 전체를 흰색 바탕에 놓고 기존 겨울철 점검·조치 화면은 변경하지 않았다.
- 공통 상단 도구막대에서 산 선택, 새 분석 요청, 원천 파일 버튼을 제거했다. 산 선택과 원천 파일 업로드 버튼은 원천자료 탭의 오른쪽으로 옮겼고, 버튼 표기를 `원천 파일 업로드`로 정리했다. DB/API/Flyway 변경은 없다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 500KB 초과 JS 청크 경고). `docker compose up --build -d --wait frontend` 성공, Compose DB·백엔드·프론트 healthy 및 Worker 실행 상태 확인. 프론트와 `/api/mountains` HTTP 200. 로그인 화면에서 두 탭의 실제 페이지 상태 유지와 원천자료 버튼 위치를 조작 확인하지 못해 브라우저 UI 검증은 미수행이다.

### 2026-12-18 · 원천자료 작업 목록 흰색 패널

- 원천자료 등록 작업 목록에만 흰 배경, 테두리와 안쪽 여백을 적용해 페이지 바탕과 구분했다. 분석 작업·결과 및 겨울철 점검·조치 스타일은 변경하지 않았다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 500KB 초과 JS 청크 경고). `docker compose up --build -d --wait frontend` 성공, 컨테이너 healthy. 브라우저에서 실제 대비 확인은 수행하지 않았다.

### 2026-12-18 · 후보 생성 작업과 구간 NDVI 분석 구분

- 목록에서 `NDVI_REFRESH`를 `후보 NDVI 생성` 또는 등록 후 `후보 NDVI 생성·등록`, `NDVI`를 `등산로 구간 NDVI 분석`으로 표시한다. 생성 작업 결과의 `analysisJobId`도 연결 분석 ID와 상태로 보여준다.
- Compose DB에서 `dd302053`은 2025-07-10 장면 `S2C_52SCG_20250710_0_L2A`의 생성·등록 작업이며, 결과가 `66d9dab4`를 분석 작업으로 지정한다. `66d9dab4`는 등록 asset `a8095ebb`를 사용해 291/291 구간 평균을 계산했고 상태는 성공, 품질은 `UNKNOWN`이다. 이 분석 작업은 아직 `applied_at`이 없고 현재 공개 target에도 해당 asset이 없어 공식 환경 지도 현재본은 아니다.
- 검증: 프론트 `format:check`, `lint`, `typecheck`, `build` 통과(기존 대용량 JS 청크 경고). Compose 프론트 재빌드 및 health 통과. DB의 부모·자식 작업 연결과 asset/구간 요약을 읽기 전용 쿼리로 확인했다.
