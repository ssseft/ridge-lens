# R14 검증 결과 · 2026-12-16 (잔여 통합 검증)

## 기준 및 범위

- 이슈 #32, #31 머지 이후 `dev` 기준 SHA `38afda4`; 브랜치 `feat/#32-season-weather-context`에서 수행했다.
- 기존 NDVI 계절 귀속·공개/검수, R11~R13 일일 일조·래스터·공간 선택 API와 기상 저장/import 구조를 재사용했다. 분석 Worker, Python 엔진, Flyway migration, 환경변수, 프론트엔드는 변경하지 않았다.
- 사용자가 승인한 M13/M14 정책과 M16 180분 freshness 정책을 반영했다.
- 통합 검증에서 `RasterRepository.monitoringSources`의 `active_segment_ndvi` 조인 결함을 확인하고 수정했다. 앞선 `analysis_jobs` 조인이 `mountain_id`를 추가한 뒤 `USING(mountain_id, asset_id)`를 사용해 PostgreSQL에서 모호한 공통 컬럼 오류가 발생했다. 명시적 키 조건으로 바꿨다.

## 기존 기능 재사용 및 계약

### NDVI 연도·계절

- `mountain_raster_assets.season/season_year`, `raster_assets.observed_on/version/sha256/quality_status`, 공개 포인터·이력, 활성 분석 버전, 구간 QA 통계를 재사용한다.
- `GET /api/admin/mountains/{mountainId}/monitoring-sources`는 KST 현재 계절·겨울 연도, 정확히 일치하는 공개 NDVI 기본 후보, 산별 원천 및 공개/검수/분석 상태, 관측일·공개 리비전·작업 ID·알고리즘/설정·QA 건수·STAC 연결을 제공한다. 공개되지 않은 자료의 래스터 URL은 반환하지 않는다.
- `POST /api/admin/mountains/{mountainId}/environment-selection`에 `ndviSeason`과 `ndviSeasonYear`를 함께 선택하면 원천 메타데이터와 일치 여부를 검사한다. 미확보는 `UNAVAILABLE`; 다른 연도/계절로 대체하지 않는다. 불일치는 `SEASON_MISMATCH` 및 null 지표다. 컨텍스트에는 계절·연도와 공개/분석/원천 버전이 반영된다.
- 기존 `/api/mountains/{mountainId}/raster-assets?type=NDVI` 계약은 유지했다.

### 일일 잠재 일조

- R11/R12 `GET /api/admin/mountains/{mountainId}/daily-sunlight/dates`, `GET /api/admin/mountains/{mountainId}/daily-sunlight?date=YYYY-MM-DD`, versioned raster URL 및 COG Range 제공을 재사용한다.
- NDVI 관측일과 KST 일조 모의일은 독립적이다. 선택 날짜의 자료가 없으면 다른 날짜로 대체하지 않는다. 가장 최근 검수 공개 날짜는 선택 후보일 뿐 자동 적용하지 않는다.

### 최신 저장 기상

- 기존 수동 ASOS import, `weather_sample`, `weather_fetch_status`, `mountain_weather_station`/`weather_station` 매핑을 재사용한다. `GET /api/admin/mountains/{mountainId}/weather/latest`는 외부 호출·DB 갱신 없이 대표 관측소의 최신 저장 observation만 요소별 조회하며 forecast와 혼합하지 않는다.
- 요소는 `temperature`(°C), `rain`(mm), `fresh_snow`(cm), `snow_depth`(cm)다. 강수·신적설의 누적 기간, 관측(`observedAt`) 및 적재(`fetchedAt`) 시각을 보존한다. 유효한 0, 원천 결측(`missing`), 표본 없음(`NO_SAMPLE`)은 구분된다. 습도·풍속 신규 수집은 이번 범위에 없다.
- M16 승인값: 요소별 `observedAt` 경과시간이 180분 이하이면 `LATEST`, 초과이면 `STALE`; 시각 누락/미래 시각은 `UNASSESSED`. 오래된 표본도 시각·경과시간과 함께 돌려준다. mapping 없음, 자료 없음, 값 결측, 최근 수집 실패 상태는 freshness와 별도 제공한다. 단일 상수 `WeatherFreshnessPolicy.MAX_AGE_MINUTES=180`으로 관리하고 운영 수집 주기 확정 후 재검토한다. 운영 import는 관리자 CLI 수동 실행이며 고정 주기는 없다. 시간 단위 ASOS 생산주기를 수집 주기로 간주하지 않았다. [기상청 ASOS API 안내](https://apihub.kma.go.kr/apiList.do?seqApi=2)

## 검증 결과

| 항목 | 결과 | 근거 |
|---|---|---|
| M16 경계 및 시각 결측 | PASS | `WeatherFreshnessPolicyTest`: 경계 직전(179:59) 및 정확히 180:00은 `LATEST`, 180:01은 `STALE`; null/미래 시각은 `UNASSESSED` |
| 격리 PostGIS 및 전체 기존 14건 | PASS | Docker `postgis/postgis:17-3.5`, 별도 DB `ridgelens_test`에 tmpfs 데이터 디렉터리만 연결. 신규 DB V1~V20 설치 후 Gradle 테스트 수행. 이전에 skip된 Snapshot 12건, AOI 1건, 최신 기상 repository 1건이 모두 실행됨 |
| 최신 관측 DB repository | PASS | `WeatherRepositoryLatestPostgisTest`: 요소별 최신값, 미래 관측 제외, forecast 분리, 강수 0/누적 180분, 신적설 missing 검증 |
| Backend format/build/JUnit | PASS | `backend`: `GRADLE_USER_HOME=C:\Users\admin\.gradle`, `RIDGELENS_TEST_PG_URL=jdbc:postgresql://127.0.0.1:55483/ridgelens_test`, `gradlew.bat --offline spotlessApply spotlessCheck build --rerun-tasks`; BUILD SUCCESSFUL, 총 31건, 실패 0·오류 0·skip 0 |
| Admin HTTP 인증 및 CSRF | PASS | 무인증 admin GET=401, 일회용 테스트 계정 로그인=200 및 CSRF 발급, CSRF 포함 공간 선택 POST=200. 합성 테스트 계정은 격리 DB 안에서만 생성 |
| 계절 원천 목록 및 무대체 | PASS (빈 격리 DB) | 인증 GET 성공. 응답 기본값 winter/2027, NDVI 공개 원천 0건, 일조 날짜 0건, 기본 NDVI 없음. 명시 winter/2027 공간 선택은 `UNAVAILABLE`, source 없음; 다른 계절·연도 fallback 없음. 실제 계절별 등록 자료 검증은 아님 |
| 최신 저장 기상 HTTP | PASS (합성자료) | 대표 관측소 108, status `PARTIAL`, 최근 수집 `timeout`; temperature 숫자, rain=0, fresh_snow=`missing`, snow_depth=`NO_SAMPLE` 분리. 요청 시점 기준 synthetic 관측이 180분을 넘어 `STALE`; age 및 단위 반환 확인 |
| 실제 보유 NDVI 공개본·연도/계절·공개 리비전 | NOT_RUN | 개발 Compose DB 컨테이너가 실행 중이지 않았고 실제 저장 DB를 연결하지 않았다. 빈 격리 DB 결과를 실제 공개자료 증거로 취급하지 않음 |
| 실제 저장 기상 관측소/표본 | NOT_RUN | 현 운영 DB의 station mapping, 수집 시도·관측값은 읽지 않음. HTTP 합성자료와 격리 PostGIS 테스트로 계약만 확인 |
| 실제 KMA 외부 요청/정기 수집 | NOT_RUN | 외부 기상 API 요청 및 수집 작업 미실행 |
| Python Worker 및 브라우저 지도 | NOT_RUN | R14에서 계산 Worker/프론트엔드 변경이 없으며 이 검증에서 Worker 배포와 브라우저 렌더링은 범위 밖 |
| V19→V20 업그레이드 | NOT_RUN | 신규 migration은 없고 격리 DB 신규 V1~V20 설치만 검증 |
| 실제 DB·원천자료 수정 | NOT_APPLICABLE | 실제 Compose DB 접근/변경 없음. 제품 DB migration 없음. 격리 DB는 tmpfs 전용 |
| `git diff --check` | PASS | 최종 tracked diff 검사와 R14 문서·코드 whitespace 검사를 수행했다 |

## 미확인 항목과 잔여 위험

- 현재 실제 자료의 계절 NDVI 공개 분석 ID/리비전/구간 통계 일치, 기상 station mapping·관측 표본·수집 이력은 검증하지 않았다. Docker에는 작업용 격리 DB만 실행되어 있었다.
- 새 SQL 조인 오류는 통합 HTTP 검증이 드러내어 수정했고, 수정 빌드에서 빈 자료 조회를 통과했다. 비어 있지 않은 실제 NDVI 후보와 공개 분석 버전 대조는 실제 자료 미연결로 미확인이다.
- 180분은 사용자 승인된 1차 정책값이지만 저장소에는 운영 수집 주기가 없다. 수집 cadence 확정 시 freshness 경계를 다시 검토한다.
- stale 값도 제공하므로 화면에서 값·관측 시각·경과시간·freshness를 같이 표시해야 한다. 산 대표 관측소 자료를 산 정상의 실제 기상으로 표현하지 않는다.
- R15는 API DTO 계약대로 구현할 수 있다. 실제 자료를 연결할 때 NDVI 빈 시즌, 미검수 자료, 공개 revision 교체, `UNAVAILABLE`/`SEASON_MISMATCH` 동작을 추가 확인한다.

## 판정

**R14 PARTIAL / R15 CONDITIONAL_READY.** 코드, M16 경계 정책, PostGIS 31건(기존 skip 14건 포함), 인증 HTTP, 빈 시즌 무대체 정책 및 합성 최신 기상 응답은 PASS다. 실제 공개 NDVI와 운영 기상 저장자료는 연결하지 못해 해당 검증은 NOT_RUN이며, 이를 이유로 제품 자료를 만들거나 공개하지 않았다. R15는 현재 계약으로 착수 가능하나 실제 산별 자료 연결 검증은 데이터가 제공되는 환경에서 보완한다.
