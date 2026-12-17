# R18 최종 통합 검증

2026-12-17 KST · `feat/#35-operations-admin-ui` · 기준 `d90fbf43fbdab5c43a52cee7364235818a524aba`

**최종 판정: R17 PASS · R18 PARTIAL · 1차 개발 종료 PASS(범위 한정) · 제한적 시연 PASS(읽기 전용) · 운영 배포 NOT_READY.** 초기 R18 검증에서 발견한 공개 요약·리비전 경합·지도 색상 결함은 후속 검증에서 수정했다. R01 자료에는 공식 일일 일조/COG, 최신 기상 관측, 등록 경로 및 현장점검 기록이 없다. 실제 외부 STAC 수집, Worker 신규 계산, 실제 자료 검수·공개·복원은 계속 **NOT_RUN**이다.

## 작업 트리와 변경 분류

작업 전 `git status --short --branch`, `git diff --name-only`, `git diff --stat`, `git log -1`을 확인했다. 추적 중인 제품 코드 변경은 기존 R17의 `frontend/src/pages/admin/AdminPage.tsx`와 `frontend/src/pages/admin/admin.css` 두 개다. `compose.override.yaml.disabled`와 기존 문서 묶음은 작업 전에 있었다.

| R01 복원·마이그레이션 주요 파일 9개 | 분류 |
| --- | --- |
| `docs/codex/R01-backup-restore-verification.md`, `docs/codex/progress.md` | 검증 문서 2개. 이번 작업에서 `progress.md`에 결과 추가 |
| `compose.yaml`, `checks/restore.sh`, `checks/verify.sh`, `checks/baseline.sql`, `checks/references.sql`, `flyway/R01Flyway.java`, `flyway/R01Api.java` | `data/verification/r01-backup-v20-20261217/compose-run/` 아래 격리 검증 보조 파일 7개. 오프라인 조사 스크립트·TSV·로그 및 생성된 런타임 파일도 동일한 Git 제외 검증 영역에 있다 |

이번 단계에서 기존 `R17-verification.md`와 `progress.md`를 갱신하고 이 문서를 추가했다. R17·R18 도구와 캡처는 Git에서 제외된 `data/verification/r17-r18-isolated-20261217/`에 보존했다. 기존 R01 보조 파일과 제품 코드의 변경, 커밋·푸시·PR·머지 및 GitHub 이슈 변경은 없다.

## 실제 복원자료와 실행 구성

- `desktop-linux`의 `ridgelens-r01-restore-20261217`을 사용했다. 복원 DB `ridgelens_r01_v20`와 보존 DB `ridgelens_r01_v16`의 17개 비교 항목이 R01 해시와 일치했다. 원본 백업 9개와 래스터 6개·operations 7개를 재검증했다. 산 2, 등산로 814, 스냅샷 26, 확정 집계 9, 공개 대상 6 및 공개 이력 16건을 보존했다.
- 배포 빌드 `frontend/dist`를 localhost 전용 게이트웨이로 띄웠다. `/api`는 지정된 격리 컨테이너에만 연결했다. 격리 백엔드는 DB를 읽기 전용 세션으로 사용하고 래스터·operations 볼륨은 읽기 전용이다. 포트가 공개된 제품 Compose나 제품 파일 경로를 사용하지 않았다. 브라우저 배경지도는 기존 OpenStreetMap 출처 표시를 유지한다.
- 실제 복원자료 증거는 `api-restored-data.log`, `api-raster-layout.log`, `api-route-catalog.log`, `db-catalog-publication.log`, `browser-real-*.log`, `screen/login-*`, `screen/operations-*`, `screen/real-*`에 있다. 60초 만료와 STAC 컬렉션을 별도로 설정한 읽기 전용 시험은 `api-expiry-isolated.log`, `api-saved-stac.log`에 기록했다. 브라우저의 응답 지연·409·공개 POST 가로채기는 `browser-simulated-*.log` 및 `screen/simulated-*`에 기록했다. 모의 시험에 분석값이나 래스터를 생성하지 않았다.

## T01~T15 검증

| ID | 판정 | 결과 |
| --- | --- | --- |
| T01 인증 | PASS | 관리자 미인증 401, 로그인 목적 헤더 누락 403, 기존 시험 계정 로그인 200, 세션 유지, CSRF 누락 403과 분석 POST 200, 실제 브라우저 로그아웃 401. 보조 앱에서 동일 쿠키 60초 유휴 만료 재현 |
| T02 산·등산로 | PASS | 산 2개, 관악산 291·북한산 523개, 미등록 산 404. 브라우저의 빠른 산 변경에서 늦은 북한산 응답이 관악산 화면을 덮지 않았다. 등산로 0개 상태는 별도 신규 설치 DB의 시드 건수로 확인 |
| T03 연도·계절·QA | PASS | 관악산 2026년 겨울 관측일 2026-01-08·R3, 북한산 2026년 겨울 관측일 2026-02-20·R1. 관악산 여름·겨울 두 자산은 버전 불일치/품질 미확인 표시. 없는 연도는 `UNAVAILABLE`. 봄·가을의 적용된 품질 상태 및 관측일을 확인 |
| T04 공식 일일 일조 | PARTIAL | 관악산 2026-01-08을 `LEGACY`, 북한산 공식 자료를 미확보로 표시. 공식 하루 통계, 낮 길이 분모, 유효 일조 0분 및 일일 일조 COG는 실자료 미확보로 NOT_RUN |
| T05 래스터·범례 | FAIL | NDVI 6개 모두 Range 206, 범위 초과 416, 전체 SHA-256 일치, NoData `-9999`. Rasterio에서 4개 COG와 2개 기존 GeoTIFF 확인. 2025년 봄 관악산 R1 영상 토글 및 COG 렌더링 확인. 구간 강조 과정에서 291개 선이 값과 관계없이 고정 주황색으로 그려져 화면의 NDVI 색상 범례와 일치하지 않는다. 일조 COG와 두 래스터 네 가지 조합은 NOT_RUN |
| T06 전체·단일·AOI | PARTIAL | 복원자료 API에서 관악산 291/1/3, 북한산 523/1/3, 잘못된 AOI 400. 실제 선 끝점 인근에 시험 AOI를 설정했다. 구간별 결과로 길이 가중 평균을 교차 계산해 관악산 가을 0.7202771464(291/291), 북한산 겨울 0.3388605000(522/523)과 일치. 지도에서는 전체 결과와 NDVI 렌더링 확인. 단일 선 클릭·AOI 그리기·초기화 전체 브라우저 시나리오는 NOT_RUN |
| T07 기상 | PARTIAL | 두 산의 저장 기상 조회 `NOT_MAPPED`와 화면의 미확보 상태 확인. 최신 관측·stale 비교·외부 기상 수집은 NOT_RUN |
| T08 위성영상 관리 | PARTIAL | 실제 저장 자산·작업 검수 정보와 관악산 봄 R1 영상의 지도 연결 확인. 기본 `sentinel-2-l2a` 캐시는 0건, 백업과 같은 `sentinel-2-c1-l2a`의 읽기 전용 보조 앱에서는 기간 내 산별 연결 5건을 캐시 GET으로 확인. 새 STAC 수집은 NOT_RUN |
| T09 운영 작업·공개 | FAIL | DSM 미등록, 성공 NDVI 작업 6건, 시도·검수·공개 개정과 이력 조회 확인. 관악산 `현재 활성` 표시 0 대비 실제 4건. 다른 작업 행의 잘못된 리비전 전송을 브라우저 가로채기로 재현. 실제 검수·공개·복원 및 작업 생성·취소·재시도는 NOT_RUN |
| T10 현장점검 | PARTIAL | 세 탭 이동과 현장 기록·조치 화면에서 구간 선택 안내 확인. 두 산의 실제 구간 기록 GET은 빈 배열. 계획 API 미제공 안내 확인. 실제 점검 기록·조치·개정 쓰기는 NOT_RUN |
| T11 경합·오류 | PASS | 실제 API에서 지난 컨텍스트를 두 번 보내 모두 409. 브라우저 합성 409에서 컨텍스트 포함 1회·제외 1회 뒤 종료, 이전 결과 제거·오류 표기, 수동 새로고침 성공. 복원 응답의 북한산 결과를 인위적으로 늦추자 관악산 최근 선택과 291구간 유지 |
| T12 기존 시간창·경로 | PARTIAL | 북한산 2026-01-08 09:00~10:00 KST 523구간·구간 292의 평균 6.6666666667분, 커버리지 1.0. 경로 카탈로그 양 산 200 및 빈 등록 그룹 확인. 기존 R07~R09 격리 검증 기록 보존. 실제 경로 등록·검수·분석은 NOT_RUN |
| T13 DB | PASS | 복원 V16과 마이그레이션 V20 기준 해시 동일. 별도 빈 `ridgelens_r18_fresh`에서 V1~V20 신규 적용·Flyway validate 20건, 시드 산 1건·등산로 0건 확인 |
| T14 화면 | PARTIAL | 로그인·운영 화면 1440×900, 1920×1080, 2560×1600에서 6장 캡처. 운영 세 크기 문서 너비가 viewport와 일치. 실제 지도·위성영상·점검·작업 상세 캡처. Figma 01~07 전 프레임 재비교와 픽셀 비교는 NOT_RUN |
| T15 장애·복구 | PARTIAL | 실제 미확보/401/403/404/409/416 및 모의 지속 409 수동 복구 확인. 외부 STAC 장애, Worker 실패·재시도, 공개 후 서버 재시작 회귀는 NOT_RUN |

### 릴리스 차단 사항

1. `AnalysisJobs.tsx`의 활성 요약이 실제 현재 공개 대상의 상태와 건수를 반영해야 한다. 검증에서는 `appliedAt`이 없는 관악산 공개 작업 4개가 모두 활성 상태였다.
2. 공개 버튼은 그 버튼이 속한 작업의 현재 리비전을 사용해야 한다. `b0f3b124…`의 상세 R1을 연 뒤 `2f7d1d49…`의 R3 공개 버튼에서 `expectedRevision=1`이 나가는 것을 브라우저에서 가로챘다. 발행 POST는 서버에 도달하지 않았다.
3. `EnvironmentMonitor.tsx`는 선택된 구간 전체에 `#d56a1e` 강조색을 적용하므로 실제 NDVI 데이터가 있는 291개 전체 구간에서 지표별 색을 가린다. 범례와 선의 관계를 바로잡은 뒤 0·NoData 및 선택 강조를 함께 다시 검증한다.

## 자동 검사와 인수인계

- 프론트엔드 `npm.cmd run lint`, `format:check`, `typecheck`, `build` **PASS**. Vite 메인 청크 약 1,148.65 kB(압축 362.49 kB) 경고. 백엔드 `gradlew.bat --offline spotlessCheck build` **PASS**. 테스트 작업은 `UP-TO-DATE`, 기존 XML은 JUnit 36건·실패 0건이다. Python GIS 가상환경에 올바른 PROJ 경로와 기존 psycopg 라이브러리를 지정하고 `python -B -m unittest analysis.test_*`의 6개 모듈을 명시해 17건 **PASS**. `git diff --check` **PASS**. 원격 CI 추가 검증은 NOT_RUN.
- 시연은 실제 복원자료로 로그인 → 위성영상 관리의 관악산 2025년 봄 영상 → 환경 지도 및 291구간 → 북한산 → 운영 관리 3탭과 작업 상세까지 재현할 수 있다. 운영 공개와 일일 일조·기상 최신 자료는 위 판정을 확인한 후 시연 항목으로 사용한다.
- 전용 볼륨 `ridgelens-r01-restore-20261217_postgis-data`, `ridgelens-r01-restore-20261217_raster-data`, `ridgelens-r01-restore-20261217_operations-data`를 보존했다. 기본 격리 DB는 healthy, 백엔드는 실행 중이다. 만료와 캐시 확인용 보조 컨테이너만 중지했고 신규 스키마 검증용 컨테이너는 종료 코드 0이다. 신규 설치 DB는 같은 전용 볼륨에 별도 이름으로 보존했다. `ops-r12`, `ops-r13` 병합은 없다.

## 지정 화면 결함 수정 후 재검증 · 2026-12-17

**지정 화면 결함 3건 PASS · R18 PARTIAL 유지.** 아래 결과로 앞선 T05·T09의 화면 결함을 해소했다. 실제 쓰기 작업 및 실자료 미확보 항목의 판정은 이전 검증 범위를 유지한다.

- **T09 운영 공개 화면 PASS.** 읽기 전용 공개 요약 API와 관악산 화면에서 현재 활성 4건, 검수 대기 0건, 이전 개정 8건이 일치했다. 다른 작업의 상세를 열어둔 상태에서 대상 행의 공개 버튼이 비활성화된다. 모의 사전 리비전 변경에서는 POST 0건, 모의 409에서는 R3의 `expectedRevision=3` 요청 1건만 가로챘다. 두 경우 모두 목록·상세·요약 재조회와 사용자 안내를 확인했다. 실제 공개·검수·복원은 NOT_RUN. [R17 재검증](R17-verification.md)
- **T05 지도 범례 PASS.** 전체 분석에서 선택 테두리를 사용하지 않고 값별 선 색을 표시한다. 개별·AOI 선택 시 지표 선 색을 유지하면서 남색 테두리와 범례 설명을 추가한다. 관악산 2025년 봄 실제 자료에서 유효 NDVI 291/291, 전체 구간의 NDVI 팔레트와 고정 강조색이 사라진 것을 캔버스에서 대조했다. 실제 구간 290을 선택해 유효 NDVI 0.708의 녹색 중앙선, 남색 선택 테두리 및 `선택 구간 1개` 범례를 확인했다. 양 산의 공개 NDVI Range GET은 206이었다. 일일 일조 COG 및 두 래스터 조합은 NOT_RUN이다.
- **자동 검사 PASS.** 프론트엔드 lint·format:check·typecheck·build, 백엔드 `gradlew.bat --offline spotlessCheck build`, `git diff --check`. 백엔드 JUnit 21건 통과, 별도 쓰기 가능 PostGIS 테스트 DB가 필요한 15건은 조건부 생략했다. 복원 DB에서 이번 요약과 기존 산별 분석·NDVI Range는 읽기 전용으로 재검증했다.
- **데이터 보존 PASS.** R01 백업 원본 9개, V16·V20의 비교 해시 각 17개, 래스터·operations 13개가 기존 기준선과 일치한다. 전용 볼륨 3개와 기존 격리 DB·백엔드가 보존됐다. 수정본 검증용 보조 백엔드만 중지했다. 외부 STAC 수집, Worker 신규 계산, 실제 공개 및 DB·파일 변경은 하지 않았다.

증거는 `data/verification/r17-r18-screen-fixes-20261217/`의 `api.log`, `browser-publication.log`, `browser-map-all.log`, `browser-map-selection.log`, `data-preservation.log` 및 `screen/`의 실제 자료·모의 응답 캡처에 있다. 공식 일일 일조/COG, 최신 기상, 외부 STAC 수집, Worker 신규 계산 및 실제 검수·공개·복원은 NOT_RUN으로 남는다.

## R18 최종 판정 및 1차 종료 기준 · 2026-12-17

**R17 PASS · R18 PARTIAL · 1차 개발 종료 PASS(범위 한정) · 제한적 시연 PASS · 운영 배포 NOT_READY.** 복원자료로 확인 가능한 읽기·표시·분석 경로와 지정 화면 결함 수정은 검증했다. R18 전체는 PARTIAL로 유지한다. 이전 PostGIS 실행에서 실패했던 테스트 fixture 시간을 고정하고 기존 테스트를 재실행해 전부 통과했다. 외부 자료·실제 쓰기 검증의 운영 게이트는 해소되지 않았다.

### 미검증 및 잔여 항목 분류

| 항목 | 판정 | 분류 | R01 자료로 확인 가능한 범위와 남은 이유 |
| --- | --- | --- | --- |
| PostGIS 통합 테스트 15건 | PASS | 운영 배포 전 필수 | 별도 tmpfs PostGIS에서 기존 15건 모두 통과했다. 앞선 실패는 fixture의 `collected_at`이 고정 조회 기준 뒤로 생성된 문제였다. 테스트 자료 적재 시각을 각 관측/발표 시각 1분 뒤로 고정해 재검증했다. 이는 R01 복원 DB와 무관하며 제품 코드는 변경하지 않았다. |
| 실제 검수·공개·복원 흐름 | NOT_RUN | 운영 배포 전 필수 | R01에는 기존 검수 상태·공개본·리비전·복원 기준 자료가 있어 읽기와 참조 정합성은 검증했다. 상태를 실제 변경하거나 공개·복원하는 쓰기 경로는 제품 데이터와 이력을 바꾸므로 격리된 승인 시나리오 또는 운영과 분리된 표본 DB가 필요하다. 제한적 데모는 읽기 전용으로 진행한다. |
| 외부 STAC 수집 | NOT_RUN | 운영 배포 전 필수 | R01에 저장된 영상과 캐시 조회는 확인했다. 외부 공급자 인증·응답·저장 실패 처리는 R01만으로 검증할 수 없다. 검색/수집을 운영에 활성화하기 전 공급자 연결과 격리 검증을 해야 한다. |
| Worker 신규 분석 계산 | NOT_RUN | 운영 배포 전 필수 | R01 결과 파일·기존 분석 결과는 소비 경로에서 검증했으나 새 계산을 생성하지 않았다. 실제 자료를 새로 계산·등록하는 Worker 경로는 별도 표본 자료와 격리 저장소에서 성공·실패·재시도를 확인해야 한다. |
| 공식 일일 일조·COG | NOT_RUN | 후속 고도화 이관 가능 | R01에는 공식 일일 통계와 해당 COG가 없다. 현재 화면은 미확보/LEGACY 상태를 표시한다. 일조 기능을 공식 제공 범위에 포함하기 전에는 실자료의 분모·커버리지·COG 참조를 검증해야 하며, 제한 시연에서는 결과를 공식 최신값처럼 제시하지 않는다. |
| 최신 기상자료 | NOT_RUN | 후속 고도화 이관 가능 | R01에는 산별 저장 관측이 없고 API가 `NOT_MAPPED`/미확보를 표시한다. 최신 관측 연결, freshness, 공급자 장애는 운영 기상 자료와 실제 수집이 있어야 검증된다. 기상을 제공한다고 설명하거나 의사결정에 사용하기 전에는 운영 배포 차단 항목이다. |
| 현장점검 기록 | NOT_RUN | 후속 고도화 이관 가능 | 복원 DB에서 두 산의 점검 기록 조회는 빈 배열이고 계획 API도 없다. 읽기 화면의 빈 상태는 확인했다. 실제 현장 업무에 이 기능을 제공하기 전에는 승인된 구간 기록과 조치 이력이 필요하다. |

분류는 기능을 노출하거나 운영에 사용하기 전의 조건을 뜻한다. 화면이 미확보를 올바르게 드러내는 제한 시연과 해당 기능을 실제 운영 기능으로 제공하는 시점을 구분한다. 실행하지 않은 검증은 모두 NOT_RUN으로 유지한다.

### PostGIS 통합 테스트 실행

- 기존 테스트만 `backend`에서 실행했다. 새 테스트·제품 기능은 추가하지 않았다.
- 전용 컨테이너 `ridgelens-r18-postgis-tests-20261217`에 기존 로컬 `postgis/postgis:17-3.5` 이미지를 사용했다. DB 이름은 `ridgelens_test`, 데이터 디렉터리는 1 GiB tmpfs, 네트워크는 Docker bridge, 호스트 바인딩은 `127.0.0.1:55439`였다. 컨테이너에 named volume이나 bind mount가 없음을 확인했다.
- `.\gradlew.bat --offline test --rerun-tasks`: 36건 중 35 PASS, 1 FAIL, 0 skip. 앞선 실행에서 건너뛴 PostGIS 테스트 15건 가운데 14 PASS, 1 FAIL. 실패는 `WeatherRepositoryLatestPostgisTest.java:64`에서 `temperature`가 없을 때 난 NPE다. 테스트가 2026-12-16T09:30Z를 조회 기준으로 쓰지만, 테스트가 넣은 행의 `collected_at`은 DB 기본 현재 시각(2026-12-17)으로 설정되어 repository의 `collected_at <= asOf` 필터에 제외된다. 시간 기준이 고정되지 않은 테스트 fixture 문제로 판단하며 이번 범위에서 코드나 테스트를 수정하지 않았다.
- 테스트 후 전용 컨테이너를 중지했다. 볼륨 삭제 명령을 실행하지 않았고 이 컨테이너는 volume이 없었다. R01 복원 DB·파일·전용 볼륨은 기존 기준으로 계속 보존된다.

### 별도 종료 판정

| 판정 대상 | 결과 | 근거 및 제한 |
| --- | --- | --- |
| R17 구현·검증 | PASS | 관리자 인증·CSRF·세 탭·회귀와 지정 공개 건수·리비전 경합 결함 재검증이 통과했다. 실제 쓰기 공개 동작 자체는 범위 밖이다. |
| R18 통합 검증 | PARTIAL | R01 기반 산·등산로·NDVI·공개 참조·지도·읽기 API와 회귀가 확인됐다. 공식 일조/COG·최신 기상·현장 기록 및 외부 STAC/Worker/실제 쓰기 흐름은 미검증이다. PostGIS 15건도 현재 1건 실패가 남았다. |
| RidgeLens 1차 개발 종료 | PASS · 범위 한정 | 기존 PostGIS 테스트 15건과 전체 JUnit이 통과했고, R17 지정 결함과 확보 자료의 R18 통합 경로를 검증했다. 공식 일조·최신 기상 등 미확보 기능과 외부 수집·신규 계산·실제 쓰기 작업은 범위 밖으로 남기며 운영 배포 승인을 뜻하지 않는다. |
| 전무님 대상 제한적 시연 | PASS · 읽기 전용 범위 | 격리 프로젝트 `ridgelens-r01-restore-20261217` 및 R01 복원 자료를 사용한다. 기존 프로세스에 연결된 Compose/DB/볼륨은 읽기 전용 검증 범위이며 복원된 R01 이미지의 관측일은 관악산 봄 2025-04-26, 겨울 2026-01-08, 북한산 겨울 2026-02-20이다. 화면에는 자료 관측일·검증 수준·R01 복원본임을 함께 표시한다. |
| 실제 운영 배포 | NOT_READY | 실제 검수·공개·복원, STAC 수집, Worker 생성 계산 검증이 없고 공식 일조/COG·최신 기상·현장점검 입력이 확보되지 않았다. 데이터 변경 권한·백업/복구 절차의 운영 승인도 별도 필요하다. |

제한 시연에서는 산 목록/등산로, 저장된 NDVI와 복원 공개 리비전 연결, 분석·COG 읽기, 관리자 인증과 운영 화면의 조회 기능을 보여줄 수 있다. 외부 STAC의 신규 수집, Worker의 신규 계산, 공식 일일 일조 또는 최신 기상으로 오인될 값, 실제 검수·공개·복원 동작은 시연하지 않는다. R01의 저장 원천/분석 산출물은 “R01 백업 복원 실자료”, 모의 네트워크 응답이나 경합은 “모의 응답”으로 구분하고 이를 실자료 결과와 섞지 않는다. `ops-r12/r13`은 계속 분리한다.

### 다음 조치

1. 운영 배포 전에는 격리 환경에서 실제 검수·공개·복원, 공급자 STAC 수집, Worker 계산의 별도 인수 시나리오와 승인된 운영 자료가 필요하다.
2. 공식 일조/COG, 최신 기상, 현장 기록은 원천 및 운영 범위 확정 후 별도 자료 확보·검수 과제로 진행한다. R12/R13은 개별 등록·대조·승인 절차 없이 R01에 병합하지 않는다.

### PostGIS 테스트 fixture 수정 및 최종 재검증 · 2026-12-17

- 테스트 전 변경 파일은 `backend/src/test/java/org/ridgelens/weather/repository/WeatherRepositoryLatestPostgisTest.java` 한 개였다. 제품 코드는 변경하지 않았다. fixture INSERT에 명시적인 `collected_at`을 추가하고 각 샘플의 `validAt + 1분`으로 고정했다. 조회 가능한 08:00·09:00 관측은 `asOf=09:30Z` 이전 적재로 일관되고, 10:00 관측은 미래 항목으로 계속 제외된다.
- 별도 컨테이너 `ridgelens-r18-postgis-tests-20261217-recheck`에서 대상 테스트 `--tests org.ridgelens.weather.repository.WeatherRepositoryLatestPostgisTest` **PASS**. 이어 `gradlew.bat --offline test --rerun-tasks` **PASS**: JUnit 36건, 실패 0, 오류 0, skip 0. 대상 테스트와 전체 suite 모두 같은 분리 테스트 DB를 사용했다.
- 테스트 컨테이너에는 named volume/bind mount가 없음을 확인하고 종료 시 중지했다. R01 Compose DB와 기존 세 볼륨은 그대로 실행/보존된다. 제품 DB와 백업 원본은 사용하지 않았다.
- **최종 판정 갱신:** PostGIS 15건 **PASS**, R18은 실자료·기능 범위 제한 때문에 **PARTIAL**, 1차 개발 종료는 요청한 코드/복원자료 범위에서 **PASS**로 갱신한다. 제한적 시연은 종전대로 **PASS(읽기 전용 R01 복원자료)**, 실제 운영 배포는 종전대로 **NOT_READY**다.
- 실제 외부 STAC 수집, Worker 신규 계산, 실제 검수·공개·복원은 계속 **NOT_RUN**이다. 공식 일일 일조/COG, 최신 기상 및 현장점검 기록도 미확보 또는 미검증 상태를 유지한다.
