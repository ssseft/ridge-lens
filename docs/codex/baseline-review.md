# R00 기준선 검토 결과

확인일: 2026-12-11
대상 브랜치: `feat/#25-mountain-environment-analysis`
HEAD: `a9fab4195665212eeb58db4e46b61cab43876af1`
기준 `origin/dev`: `28b8ba9ffb198212df948a1b0cf9d5922cdc153d`

## Git 및 환경

- 현재 브랜치는 `origin/dev`에서 이어졌고 `git merge-base HEAD origin/dev`가 `28b8ba9ffb198212df948a1b0cf9d5922cdc153d`를 반환했다. 로컬 기준 커밋의 변경은 AGENTS/README 문서 갱신이다.
- 현재 미추적 자료 `analysis/ndvi-refresh-verification.md`와 `docs/codex/`를 보존했다. 작업 시작 시점에서 두 자료는 사용자 변경으로 간주했다.
- 기록된 dev 이력에 PR #24가 있고 PR #23 관련 리디자인 커밋 및 #21 관련 STAC/NDVI 코드가 현재 트리에 포함되어 있다. 코드 존재/병합 이력은 실행 검증 완료와 별개다. GitHub에서 이슈·PR의 최신 상태는 조회하지 않았다.
- `backend/`, `frontend/`, `analysis/`, `scripts/`, `compose.yaml`, Flyway V1~V13이 존재한다. FE는 React 19, TypeScript, Vite 7, OpenLayers 10, pnpm 10.33 설정이다. BE는 Java 17, Spring Boot 4.1.1, JdbcTemplate, PostgreSQL/Flyway다. Python 분석 의존성은 `analysis/requirements-ndvi-audit.txt`, `requirements-sunlight.txt`, Worker Dockerfile로 분리되어 있다.
- Python 3.13.17 및 Node.js 실행 파일을 확인했다. Python 패키지 설치 상태, JDK, pnpm 실행 여부는 확인하지 않았다. `docker compose config --quiet`는 Docker CLI가 `사용자 Docker 설정 파일`에 접근하지 못해 실패했다. Compose 서비스나 DB를 실행·조회하지 않았다.
- 로컬 DB 적용 마이그레이션, 데이터 건수·대표본 공개 상태, 원천 GIS 파일 실재성, 실제 API 응답 및 브라우저 동작은 미확인이다. 실행 검증이 아니므로 모두 UNVERIFIED로 남긴다.

## 기능 기준선

| 기능 | 상태 | 코드·DB 근거 | 확인 내용과 차이 |
|---|---|---|---|
| 산별 등록·조회 | IMPLEMENTED | `MountainController`, `MountainService`, `MountainRepository`; V1~V3 | 산 목록 API와 산/AOI 스키마가 있음. 현재 DB 자료·API 실행은 미확인 |
| 등산로 적재·조회 | IMPLEMENTED | `scripts/import-trails/`; `TrailController`, `TrailService`, `TrailRepository`; V4 | manifest 기반 적재기와 산별 GeoJSON 조회가 있음. 활성 원천 버전 포인터는 확인되지 않음 |
| 래스터 등록·버전 메타데이터 | PARTIAL | `RasterAssetController`, `RasterService`, `RasterRepository`; V5,V9 | 자료 등록 및 계절/연도 메타데이터가 있음. 산별 계절 대표 활성 포인터와 선정 tier 추적은 현 스키마에서 확인되지 않음 |
| 구간 NDVI 통계 조회 | IMPLEMENTED | `NdviController`, `NdviService`, `NdviRepository`; `analysis/segment_stats.py`; V6,V7 | 버전·설정별 통계와 활성 결과 구조가 있음. 데이터 존재와 공개 상태는 미확인 |
| NDVI 검수·생성·등록 | IMPLEMENTED | `analysis/ndvi_audit.py`, `register_raster.py`, `ndvi_refresh.py`, `refresh_season.py`; `analysis/operations_worker.py` | 후보 기간 입력과 품질 평가·NDVI 작업 요청이 있음. 명세의 계층별 fallback 자동 탐색과 사계절 활성 대표 슬롯은 별도 확인/개발 필요 |
| 잠재 일조 계산·집계 | IMPLEMENTED | `analysis/terrain_input.py`, `terrain.py`, `sunlight.py`, `segment_sunlight.py`; BE `Sunlight*`; V8,V12 | DSM/지형/시간대 계산 및 구간 조회 경로 존재. 실제 산 자료로 재현 검증하지 않음 |
| 기상 수집·조회 | IMPLEMENTED | `WeatherImport`, `KmaWeatherClient`, `WeatherService`, `WeatherRepository`; V10 | 관측 자료 연결 및 조회 코드가 있음. 관측/예보 시각별 실제 데이터는 미확인 |
| 산행 시점 통합 컨텍스트 | IMPLEMENTED | `HikeContextController`, `HikeContextService`, `HikeContextResponse` | NDVI·일조·기상을 한 응답으로 묶는 API가 있음. V2의 산 선택 기본 자동 계절 조회 계약과 차이 검토 필요 |
| 관리자 인증·세션 | IMPLEMENTED | `AdminSessions`; `features/auth`; V11 | 관리자 로그인/세션/CSRF 구현이 있음. 공개 분석 API 접근 정책 변경은 승인 필요 |
| 현장 점검 및 조치 이력 | PARTIAL | `InspectionController`, `features/inspection`; V11 | 점검 기록·revision·검수는 있음. 분석 후보에서 점검 계획을 생성하는 업무 흐름은 별도 모델/연계 필요 |
| 자료 등록·작업 큐·Worker | IMPLEMENTED | `OperationsController`, `SourceIntake`, `AnalysisJobs`, `operations_worker.py`; V12 | 파일·입력·작업/시도 및 lease/token 기반 Worker 코드가 있음. 장애 복구 런타임 검증은 미실행 |
| 분석 검수·공개·복원 | IMPLEMENTED | `OperationResults`, `AnalysisPublication`; V12 | 검수·publication·history·restore 경로가 있음. 실행 데이터의 revision은 미확인 |
| Sentinel-2 STAC 검색·아카이빙 | PARTIAL | `StacController`, `StacService`; V13 | STAC 검색·캐시 저장·산 연결 구조가 있음. 요청 흐름과 단계별 계절 탐색은 동일 기능이 아니며 외부 API 실행은 검증하지 않음 |
| 리디자인 화면 및 기능 연결 | PARTIAL | `frontend/src/app`, `pages/{admin,analysis,inspection,satellite,settings}`, `features/*` | 관리자 레이아웃, 산/지도, 분석/비교, 현장점검, 위성/설정 화면 모듈이 존재. 화면별 API 연동 및 임시·미지원 상태는 브라우저에서 검증하지 않음 |
| 경로망·연결 경로 분석 | MISSING | V2 R07~R09 명세 대상 | 등록·검수 가능한 경로 네트워크와 경로별 환경 통계가 확인되지 않음. SHP 선형을 경로로 간주하면 안 됨 |
| 종합 점수·순위 정책 | UNVERIFIED | `docs/codex/01-decisions.md` D10~D18 | V2 화면 방향은 있으나 승인된 가중치·위험 등급·유사 후보 기준은 없음. 임의 산출 금지 |
| 계절별 대표본 fallback 및 스케줄 | PARTIAL | `analysis/refresh_season.py`, `StacService`; R11/R13 | 수동 기간 기반 영상 후보 처리 일부 존재. 단계별 fallback 자동화, 산별 사계절 대표본 선택/공개 연결, 승인된 스케줄은 미완성 또는 검증 필요 |

상태는 코드·스키마의 정적 확인 기준이다. `IMPLEMENTED`도 런타임 성공을 뜻하지 않으며 실제 실행 검증 상태는 별도 표기했다.

## V2 요구와 재사용·차이

- 재사용 기반: 산/AOI, trail segment 조회 및 적재, raster metadata, NDVI와 일조 분석 결과, 기상 응답, 관리자 세션, inspection revision, 작업 큐·Worker·publication, STAC 캐시, React 관리자 프레임워크.
- 산 선택 즉시 현재 계절 대표 분석을 표시하는 UX, 사계절 대표 NDVI 슬롯과 단계별 과거 탐색, 목표 계절과 관측 계절/연도 분리, 계절 대표 일조 모의일 연결은 현재 코드에서 완결된 계약으로 확인되지 않았다.
- 네 분석 결과(강설 후 점검 후보, 열 노출 저감 경로, 일조 풍부 경로, 식생 풍부 경로)는 V2 제품 요구다. 현재 승인된 복합 점수·가중치·위험등급은 없고, 경로망/경로 통계는 R07~R09 범위다.
- 우선점검 후보에서 계획을 만들고 실제 점검·조치 이력까지 연결하는 흐름은 점검 기록 모델을 재사용할 수 있으나 분석 snapshot·계획 모델은 별도 요구다.
- V2에 제안된 API·테이블·설정은 설계 제안이다. 현재 API와 V13 이후 실제 마이그레이션을 확인하기 전 새 이름을 구현 계약으로 간주하지 않는다.

## 미확정·승인 필요 결정

- 승인 필요: 분석 읽기 API의 서버 인증 범위(D02), 봄/가을 카드 강조(D07), NDVI 및 구간 품질 게이트 수치(D10), 종합 점수/유사 후보(D11~D12), 강설 판정 기준(D13), 경로 연결 오차·속도·모집단(D15~D18), 수집 스케줄 활성화와 주기(D21), 실제 STAC collection 및 asset 규칙(D22), 점검 계획 권한/중복(D23), NDSI·결빙 모델 공개(D24).
- 사용자 제공 요구로 확인: 관리자 중심 서비스, 산 선택 기본 흐름, 네 가지 결과 방향, 날짜/목적 필수 선택 금지, 계절 대표 자료의 단계 탐색, 실제 관측일 및 자료 시간 기준 보존. 구체 임계값은 포함되지 않는다.
- 삭제된 디자인 원본은 복구하지 않는다. R02는 현재 구현 화면과 V2 화면 요구를 비교하며 원본 대조가 필요한 경우 자료 재제공을 요청한다.

## 다음 단계 인계

R01에서는 이 기준선 커밋을 유지하고 현재 사용자 변경을 보존한다. `origin/dev`에서 작업 브랜치가 분기한 점은 확인됐지만, 이번 작업은 R01 통합·브랜치 조작을 하지 않았다. Docker 설정 접근 문제를 해결한 뒤 격리 DB/Compose 검증 환경 및 실제 입력 자료를 확인하고, PR #23/#24와 이슈 #25 상태를 최신 원격 기록으로 재확인한다.
