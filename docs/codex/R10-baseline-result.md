# R10 기준선 및 개발 범위 확정

**판정: R10 조사·설계 완료 / R11 CONDITIONAL_READY.** 기존 관악산 일일 결과와 Python 엔진, V8/V12 시간창 저장·작업·공개 구조를 재사용한다. 별도 요청 시 격리 환경에서 일일 날짜 조회와 지표 계약 보강에 착수할 수 있다. 운영 채택은 M12/M15의 실자료 검산과 공개 적격 판정, M19의 별도 DB 변경 승인에 따른다.

## 1. Git·실행 환경

- `dev`, 로컬 `origin/dev`, 원격 `refs/heads/dev`, merge-base는 모두 `3cf10f3771f6df005832cc863deeadcb8984e1ec`. 부모는 기존 dev `523533d`와 #27 최종 `db0c251`. PR #28은 2026-12-14 17:29 KST에 dev로 머지, #27은 같은 날 17:44 KST 종료. PR head Checks의 backend Gradle 및 frontend lint/format/typecheck/build 성공. 머지 SHA의 push workflow 조회는 0건이며 Checks는 PR 이벤트로 설정됐다. [PR #28](https://github.com/ssseft/ridge-lens/pull/28) · [이슈 #27](https://github.com/ssseft/ridge-lens/issues/27) · [Checks](https://github.com/ssseft/ridge-lens/actions/runs/49243802306)
- 착수 시 신규 명세 패키지는 Git 미추적, 추적 파일 변경과 스테이징 없음. `docker compose config --quiet` 통과. 실행 중인 db/backend/frontend는 모두 healthy이며 작업 Worker는 실행 목록에 없었다. 로컬 HTTP는 기존 컨테이너의 관측값으로 기록한다.
- 저장소 마지막 SQL은 **V20** `V20__protect_confirmed_analysis_and_routes.sql`. 실행 중인 로컬 Compose PostgreSQL 17.5/PostGIS 3.5.2의 Flyway 이력은 **V19 성공, 체크섬 -142241383**, V20 미적용. V20은 봉인 스냅샷·확정 지표·검수 경로 보호 보완이며 과거 격리 신규 설치/업그레이드 검증은 [기존 검증 기록](R07-R09-final-verification.md)에 있다.

## 2. 로컬 DB 자료 인벤토리

| 자료 | 관악산 `gwanaksan` | 북한산 `bukhansan` |
| --- | --- | --- |
| 활성 선형 | 291, `2016-12-31-gwanaksan-v1` | 523, `2016-12-31-bukhansan-v1` |
| 공개 NDVI, 영상 상태·활성 통계 마스크 | 2025 봄 04-26·가을 10-28 APPLIED/verified, 2025 여름 07-10·2026 겨울 01-08 UNKNOWN/unknown. 각 활성 통계 291행 | 2025 여름 06-22·2026 겨울 02-20 APPLIED/verified. 각 활성 통계 523행 |
| 일조 통계 | 2026-01-08 하루 291행 및 24슬롯 6,984행, 총 7,275행과 분석 1건 | 2026-01-08 09:00–10:00 KST 523행, 분석 1건 |
| 일조 공개·DSM | 두 산 모두 `active_segment_sunlight` 및 `mountain_dsm_files` 0행. 로컬 검증 파일의 DSM과 운영 등록 상태는 별개 | 동일 |
| 대표 기상 | 산–관측소 매핑, 저장 관측·예보, 수집 상태 모두 DB 0행. 과거 문서의 서울 ASOS 108과 예보 실행은 별도 검증 기록 | 동일 |
| STAC | 산 연결 후보 5건 | 산 연결 후보 5건 |

공개 NDVI의 verified 4개 버전은 관악산 봄 `S2B_T52SCG_20250426T021532_L2A-earth-search-c1-scl-v1`, 가을 `S2C_T52SCG_20251028T022504_L2A-earth-search-c1-scl-v1`, 북한산 여름 `S2A_T52SCG_20250622T022128_L2A-earth-search-c1-scl-v1`, 겨울 `S2B_T52SCG_20260220T021905_L2A-earth-search-c1-scl-v1`이다. QA UNKNOWN 두 자산의 버전은 `2016-12-31-gwanaksan-v1`이다. 자산 QA와 구간 유효 커버리지는 별도 판단한다. 공개 이력의 현재 NDVI scope는 6개(리비전 1 세 건, 3 두 건, 5 한 건). 원천 파일 1건, 성공 NDVI 작업·시도 각 6건, 점검/리비전 및 경로 그룹/경로/구성 각 0건. 위 291/523은 현재 관측값으로 기록한다.

## 3. 기존 HTTP·DB·호출 경계

아래 URL은 `/api` 기준이다. `B`는 `backend/src/main/java/org/ridgelens`, `F`는 `frontend/src`를 뜻한다. 구간 ID는 Java/DB bigint, GeoJSON·응답·브라우저에서 문자열이다. 등산로는 EPSG:4326, 길이는 geography 미터다.

| 영역 | 실제 HTTP 및 DTO | 실제 DB·실행·소비자 |
| --- | --- | --- |
| 산·구간 | GET `/mountains`, `/mountains/{m}/trails`, `TrailCollectionResponse` GeoJSON | `mountains` V1–3, `trail_segments` V4의 선형, GiST, 원천/파트, 길이. `TrailController/TrailService` → `F/features/trail/trails.ts`, `TrailMap.tsx`. 산 없음 404, 등록 산의 빈 선형은 빈 컬렉션 |
| NDVI | GET `/mountains/{m}/trails/{s}/ndvi?assetId=&revision=` → `SegmentNdviResponse`의 평균, 비교 픽셀·커버리지, QA/결측. GET `/mountains/{m}/raster-assets?type=NDVI` → `RasterAssetResponse` 목록의 관측일/계절/연도/품질/리비전. POST `/raster-assets` multipart manifest+file, 관리자. GET `/raster-assets/{id}/content` Range | V5–7/V9/V12 `raster_assets`, `mountain_raster_assets`, `segment_ndvi_stats`, `active_segment_ndvi`; 산·자산과 algorithm/config 선택, 공개 여부와 revision 확인. `NdviController/Repository`, `RasterAssetController/RasterService/RasterRepository` → `F/features/ndvi/SegmentNdvi.tsx`, `features/raster/rasterAssets.ts`, `TrailMap.tsx`. 현재 게시 목록은 산·type, 개별 상세는 assetId 기반. 명시 연도·계절 공개 조회가 별도 계약으로는 없음 |
| 잠재 일조 | GET `/mountains/{m}/trails/sunlight` 및 `/mountains/{m}/trails/{s}/sunlight`, `from,to` 필수 offset 시각. `SunlightWindowResponse/SegmentSunlightResponse`에 분석·지형 ID, KST 경계, 구간 `meanSunMinutes/coverage` | V8 `segment_sunlight` identity는 분석·구간·시간창, V12 `active_segment_sunlight`는 산·정확한 시간창. `SunlightRepository`는 현재 구간 서명 일치와 전 구간 행 수를 확인. 포인터가 없으면 최신 완전 행 세트, 값이 null인 포인터가 있으면 비활성. `F/features/sunlight/sunlight.ts` 및 지도는 기존 벡터 색상. 일일 날짜 목록/낮 길이/공개 상태/래스터 연결은 없음 |
| 산별 확정 분석 | 관리자 POST `/admin/mountains/{m}/analysis-snapshots`; GET `/admin/analysis-snapshots/{id}` 및 `/summary`, `/rankings`, `/segments`, `/segments/{s}`; POST `/metrics` (동일 snapshot 경로). `AnalysisSnapshotRequest/Response`, summary/metric/ranking DTO | V14–17 `mountain_analysis_snapshots`, `mountain_analysis_segments`, `mountain_analysis_metric_sets/segments`. 원천 참조·구간 봉인·READY 확정값 고정. `AnalysisSnapshotService`는 요청 날짜의 목표 계절/연도와 실제 source 연도·fallback을 기록하며 명시적 모니터링 연도 선택과 의미가 다름. `F/features/analysis/snapshotAnalysis.ts`, `AnalysisDashboard.tsx` |
| 경로 | 관리자 GET/POST `/admin/mountains/{m}/routes`, POST `/{id}/verify`; GET `/admin/analysis-snapshots/{id}/routes` 및 `/{routeId}`. 그룹·버전·컨텍스트, KST 출발/명시 속도, 고정 슬롯 기반 잠재 노출 | V18–20 `trail_route_groups/trail_routes/trail_route_segments`, 검수본 보호 및 STALE/RETIRED 처리. `RouteService`, `RouteAnalysisService`, `RouteExposure`; `F/features/analysis/routeAnalysis.ts`는 AbortController/요청 순서 및 409 자동 1회·수동 복구, `pages/analysis/RouteComparison.tsx` 소비. 단일 원천 구간 및 임시 AOI는 경로 등록 없이 조회할 대상 |
| 기상 | GET `/mountains/{m}/trails/{s}/context?from=&to=&asOf=&assetId=&season=&revision=` → `HikeContextResponse`와 `WeatherResponse`; 뒤 네 항목은 선택. 스냅샷은 최신 관측/예보 참조를 고정 | V10 `weather_station`, `mountain_weather_station`, `weather_sample`, `weather_fetch_status`. `WeatherRepository.source`는 override 우선, `snapshot` 최신 참조는 KMA 종류/코드·시각 조건 및 정렬로 선택. `WeatherService.weather`는 시간창의 관측/예보 선택, 온도 평균 및 누적 강수/적설 등. 산 단위 최신 저장 관측의 요소 집합을 반환하는 API는 없음. `WeatherImport` 및 `KmaWeatherClient`, [기상 실행 기록](../weather-hike-context.md) 재사용 |
| STAC | 기존 GET `/mountains/{m}/stac-items?start=&end=&limit=&offset=`. start/end 필수, 기본 20/0, 최대 100. 반환 items와 pagination | `StacService`가 산 `analysis_area`로 Earth Search Sentinel-2 L2A에 요청하고 next를 따라 V13 `stac_items/mountain_stac_items`에 upsert 후 목록 조회. 공개 GET에 외부 I/O와 저장 부작용이 있음. 검색일 처리는 기존 UTC 경계로 새 KST 계약과 다름. 현재 `SatellitePage.tsx`, `analysis/refresh_season.py`, `ndvi_refresh.py`, `register_raster.py`, NDVI Worker의 준비/등록·검수·공개 기반 유지 |
| 운영 | 관리자 POST `/admin/files` octet-stream; GET `/admin/mountains/{m}/inputs`; GET/POST `/admin/jobs`; job 하위 GET `attempts/publication/history`, POST `cancel/retry/register/review/publish/restore` | V12 `source_files`, 산별 원천 연결, `analysis_jobs/attempts/publications/publication_history`. `SourceIntake`, `AnalysisJobs`, `AnalysisPublication`, `analysis/operations_worker.py`; INTAKE/NDVI/SUNLIGHT, lease/token/체크섬·검수·expectedRevision·복원. `SourceFiles.tsx`, `AnalysisJobs.tsx`, `MountainInputs.tsx` 재사용 |
| 점검·인증 | 공개 GET `/mountains/{m}/trails/{s}/inspections`; 관리자 영역의 대응 GET/POST, 하위 POST `/{id}/revisions`, `/{id}/review`. 관리자 POST/GET `/admin/session`, POST `/admin/logout` | V11 `admin_accounts`, `trail_inspections/inspection_revisions`. `AdminSessions` 세션 쿠키, 보호된 쓰기에 `X-RidgeLens-CSRF`, API 미인증 401/CSRF 403. `InspectionController`, `InspectionEditor.tsx`, `useAdminSession.ts`, `adminApi.ts`. UI 개편은 공개 읽기 인증 변경과 독립 |

최신 기상의 최소 확장은 같은 관측소·관측 시각의 저장 표본을 요소별로 읽고 같은 시각 중복은 수집 순서/ID로 해소하는 방식이다. 관측·예보를 구분하며 유효/발표/수집 시각과 누적 분을 반환한다. 기존 관측 파서는 기온·강수·신적설·적설을 저장한다. 습도·풍속은 미확보다. 두 산의 현재 DB에서 R14 정상 관측 실자료 검증을 하려면 매핑과 수집 표본이 있는 복제본 또는 승인된 수집이 필요하다.

`refresh_season.py`는 산·목표 계절/연도·시작/끝·`--minimum-quality`를 받아 DB 후보로 NDVI와 품질 자료를 생성하고 관리자 등록 및 분석 작업을 요청한다. AOI 유효 비율 임계값은 명시 인자다. 현재 위성 화면의 검색/자동 정책 영역과 실제 CLI·Worker를 구분하며 R16에서 실데이터 UI 연결을 개발한다.

## 4. 하루 일조 재사용 판정

[기존 실자료 검산](../sunlight-verification.md)의 관악산 Copernicus GLO-30 N37 E126/E127, EGM2008·m, EPSG:32652 30m, 선형 버퍼 30m, 가림 탐색 10km, 2° 방위, 5분 중점 샘플을 확인했다. `analysis/sunlight.py`는 KST 하루에 시간창을 나누고 동일 격자에 슬롯별·하루 누적을 남긴다. `segment_sunlight.py`는 일치하는 trails SHA-256을 확인하고 각 시간창과 합계를 집계한다. 기존 `verify_sunlight.verify_season`을 저장된 데이터로 실행하여 각각 24슬롯의 확인/유효 분 합계, 별도 지형 입사·가림 계산, SPA/Ephemeris 비교 및 아래의 결과가 일치함을 확인했다. 겨울 저장본 두 세트 래스터 25개를 격자·밴드·수치·NoData까지 대조했고, 겨울 구간 JSON도 창당 291행×25=7,275행이다. 네 날짜 모두 일일 분석 manifest의 지형 manifest 체크섬이 실제 파일과 일치했다.

공통 로컬 폴더는 `data/verification/13-seasonal-cold-replay/`. `sunlight/<analysisId>/sunlight.json`과 `total.tif`, `window-00.tif`–`window-23.tif`; 겨울은 `segments/segment-sunlight-<analysisId>.json` 파일, 요약은 `verification.json`. 지형 버전은 `dd9092e571fb2dcd0179c8eeb43e8bfac752ba7b074af611b8213ce8b9d35556`.

| KST 날짜 | 낮 분 / 유효 셀 / 셀 평균 분 | 파일 분석 ID | `total.tif` SHA-256 |
| --- | --- | --- | --- |
| 2026-01-08 | 575 / 5,879 / 423.7438 | `de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2` | `0189ca23f15f86303cb6427a44fdd7f6904c00b8311939bd7339615a8b6b3315` |
| 2026-03-20 | 720 / 5,879 / 608.6673 | `ebe547c0272cbf500ecdefb5e00c70ab53f1970338600da50ccdabe27c449795` | `86a54c7d217a5740b4ddf107a31433d198e1d6e644827cefe08d693493879d52` |
| 2026-06-21 | 875 / 5,879 / 765.9517 | `af5ea7849d9df94eb85924e81d689e669faad63ffc8fcf70bae280b23a23fdd8` | `d62fe092b302cb889e8a534538f25bb281f3d12b7c5b378c788af4895ac937de` |
| 2026-09-23 | 720 / 5,879 / 609.5960 | `1490daca628cfad44fa9592436dcdffac5aed093e9e486f8e75ab2b4d3516b95` | `100f5783d7b06f51a6eb93cf13f86589a54b48c8ae5560befb812d79ff3c9cd0` |

위 평균의 모집단은 서비스 영역 셀이며 등산로 길이 가중 평균과 별개다. 확인 파일은 DEFLATE GTiff, float32 3밴드 `sun_minutes`(완전한 시간), `confirmed_sun_minutes`(확인 시간만), `valid_minutes`(확인된 시간), 단위 min, NoData NaN. COG 레이아웃 플래그가 없고 생성 코드는 일반 GTiff 드라이버를 사용한다. R12에서 COG 구조 검증 및 필요 시 변환이 필요하다. DSM 제공처·타일·수직 기준은 로컬 manifest에서 확인했고 외부 배포 조건의 확정은 남았다.

| 경계 | 실제 범위와 R11/R12 처리 |
| --- | --- |
| 계산·집계 | 기존 엔진과 하루 합계 파일을 우선 사용. 분모는 동일 태양 위치·중점에서 고도 >0인 시간 합계. `sunlight.json`의 요청 1,440분은 검증 시간창이고 낮 길이는 현재 별도 검증 요약에 있다. 운영 결과에 재현 가능한 분모·설정·품질을 남기는 부분만 보강. 시간 슬롯별 구간 평균은 유효 픽셀 모집단이 달라질 수 있으므로 저장된 하루 합계를 우선 |
| DB·HTTP | 관악산 2026-01-08 KST 하루 legacy 분석 `6e4c0f7727263affec904f1128641046063d6c1a7360d80f425e2d144df15b10`의 291행 모두 coverage 1, 현재 선형 서명 일치, 평균 범위 131.617647–554.090909분. 현행 검증 파일과 구간 ID·일일 평균·커버리지 291/291 일치(최대 평균 차이 0분). 실제 exact-window HTTP 200/291. 2026-03-20 같은 요청은 200/빈 세트. 파일 현행 ID와 DB legacy ID를 별도로 유지하며 묶어서 공개할 때 하나의 검수 identity를 택하고 각 참조를 검증 |
| Worker·승인 | `AnalysisJobs`는 KST 하루 경계 이내의 요청을 받으므로 00:00→다음 00:00 가능. Worker는 슬롯 파일도 만들지만 요청 `total` 창의 구간 행만 보고하고, `AnalysisPublication`은 해당 정확한 창을 등록·활성화·복원한다. 로컬에는 일조 포인터/공개 이력이 없으며 기존 조회는 포인터 부재 fallback이다. 파일과 연결된 모니터링 검수 공개 및 일일 날짜/낮 길이/상태 계약을 보강한다 |
| 지도 래스터 | 현행 `RasterService.register`는 NDVI로 처리하고, `type=SUNLIGHT`는 로컬 200/빈 목록. 지도 일조는 구간 벡터 표현. R12에서 GTiff/COG 자산과 같은 결과 identity를 연결한 뒤 일반 content 및 Range를 재사용하고 R15에서 두 레이어를 표시 |

R11 입력 후보는 위 겨울 산출물과 `data/verification/00-base/gwanaksan-trails.geojson`, `data/verification/gwanaksan-complete-tiles.json` 및 연결된 원본 두 타일이다. 새 산/날짜 출력은 기존 `python -B -m analysis.sunlight --terrain-manifest <terrain.json> --start <KST-midnight> --end <next-KST-midnight> --out <dir>`와 `python -B -m analysis.segment_sunlight --sunlight-manifest <sunlight.json> --trails <same-trails.geojson> --out <dir>` 사용. R11 완료 전 600→240분(40%), 야간 0/미확인 시간/낮 길이 0, 길이 가중 300분·유효 길이 80%, 자정/버전/재공개/레거시 슬롯 회귀 및 HTTP–DB–파일 일치 검산. 북한산 하루 검증은 DSM 및 같은 구간 집합의 결과 확보 후 가능하다.

## 5. Figma 구조와 현행 화면 차이

Figma 세션 1회, `get_metadata(0:1)` 1회에서 구조/레이어와 예시 레이블을 대조했다. 원본 7개는 각 2560×1600이다. 첫 네 프레임은 한 환경 모니터링 메뉴의 화면 상태다. 시각 캡처·픽셀 일치와 실제 화면 반응형 검증은 R15–18에서 수행한다. [Figma 원본](https://www.figma.com/design/AUFIwZUlKIm2FCq8PhIf2q/Untitled?node-id=0-1)

| 프레임 | 변경 범위 |
| --- | --- |
| 01 `8:2` | 기존 `App`/분석 대시보드의 시각·카드·지도 흐름을 좌 설정과 최신 날씨 / 중앙 OpenLayers / 우 집계로 정리. 기본 구간 평균 NDVI, 명시 실제 연도·계절, 실제 관측일 |
| 02 `8:243` | 정시 시작·시간창 중심 선택을 날짜별 일일 지표로 교체. 잠재 직사 일조의 분과 낮 길이, 품질/결측. 독립 NDVI/일조 래스터 토글과 구간 벡터 레이어, 투명도·배경 토글 제외 |
| 03 `8:465` | `TrailMap`의 기존 단일 구간 클릭과 강조를 사용해 해당 원천 구간 지표를 오른쪽에 표시. 등록된 검수 경로·그룹 선택은 기존 관리 흐름으로 접근 |
| 04 `8:693` | OpenLayers 다각형 선택·초기화, 교차 구간 강조·집계와 경계 정책 설명 추가. Figma도 교차 구간 전체의 예시를 명시 |
| 05 `8:925` | 기존 위성 화면을 보유 연도·계절, 검색과 상세, 정확한 공개 asset 지도 링크로 개편. 시안 합성 검색, 미등록 후보의 지도 열기, 가상 보유 수치 제외 |
| 06 `8:1522` | 기존 AdminLayout/운영·설정 메뉴를 운영 관리 세 탭(원천자료, 작업 및 결과, 현장점검)으로 연결. 설정·경로·점검·공개/복원 등 기존 세부 동선은 탭/상세에서 유지할 위치를 R17에서 확정 |
| 07 `8:1609` | 브랜드 좌측과 실제 인증 폼 우측, 기존 로그인·세션·만료·로그아웃. 시안 둘러보기는 인증 우회로 연결하지 않음 |

메인에서 비교 전용 화면, 순위, 속도·시간대 조작을 정리하되 기존 경로/시간대 API와 기존 기능 진입점을 유지한다. 기상 예시 수치·습도·풍속·예시 지도·분석 분포는 실자료 및 승인된 모집단에 한해 표시한다.

## 6. 정책 결정

| 항목 | 제안과 승인/검증 책임 |
| --- | --- |
| M11 AOI | **사용자 승인.** 교차하는 원천 선 전체를 선택하고 전체 선 길이 집계. 경계 접점만의 포함 여부를 명시적으로 결정(권장: 접점만은 제외, 경계와 양의 길이를 공유하는 선 포함). 산 경계·좌표/면적/정점 상한은 실제 쿼리 성능으로 확인. 잘라낸 선/픽셀 집계는 후속 |
| M12 일일 일조 | **R11 검증.** 기존 일일 합계와 동일 일광 샘플 분모를 우선 채택. 충분한 검산 근거 없이 슬롯 평균 합산 또는 날짜 대체를 적용하지 않음 |
| M13 명시 연도·계절 | **사용자 승인.** 실제 sourceYear/season이 정확히 일치하는 공개 자료만 반환하고 12월의 겨울은 다음 해. 기존 대표 fallback은 실제 source 및 대체 여부 표기 |
| M14 기본 선택 | **사용자 승인.** KST 현재 계절/연도, 없으면 보유 범위를 표시. 현재 환경에 winter 2027 공개본은 없음. 일조 기본값은 최신 검수 일일 날짜 후보, 없으면 미산출. 명시 날짜는 그대로 |
| M15 QA/집계 | **R11/R13 실자료 검증 후 확정.** 승인된 기존 QA·커버리지, 정식/참고 분리, 길이 가중 및 유효 길이·개수 표시. 분포 bin/새 임계값 또는 미확인 QA 포함은 별도 결정 |
| M16 freshness | **사용자 승인.** 최신 저장 관측 시각 기준으로 stale 표기. 시간별 ASOS와 실제 운영 수집 지연을 검증해 허용 시간을 정함. 현 DB가 비어 숫자 기준은 확정 보류. 습도·풍속 신규 수집이 필요한 경우 별도 범위 합의 |
| M17 래스터 겹침 | **R15 시각 검증 후 결정.** NDVI 아래, 일조 위의 고정 혼합을 후보로 두고 구간선을 최상단에 유지. 4개 토글 조합, 두 범례, NoData와 유효 0 확인 |
| M18 STAC | **사용자 승인.** 공개 GET 소비자 호환을 확인한 뒤 캐시 GET과 인증된 외부 요청/저장 POST 분리. 검색 기간·페이지 상한, 기존 GET 부작용 제거/이행 방식, 등록까지 연결 여부 승인. 기존 작업 및 공개 절차 사용 |
| M19 DB | **사용자 별도 승인.** 실제 V19→V20 및 미래 migration 적용은 복원 검증 후 시행. 로컬 대상과 배포 대상을 각각 확인 |
| M01/D02 인증 | **기존 공개 정책 보존.** 공개 API 자체의 보호 정책을 바꾸는 경우 별도 사용자 결정 |
| 문서/운영 적용 | AGENTS의 R00~R16 범위와 결빙·열 노출 중심 목적, README의 이전 화면·이용 흐름을 새 색인 R10~R18, 환경 모니터링 3메뉴 및 기존 기능 보존 정책으로 맞추는 문서 변경을 제안. AGENTS의 과거 자동 탐색 규칙은 기존 자동 대표 경로에 유지하고 신규 명시 검색·수동 운영과 의미를 분리. 변경은 승인 후 |

## 7. 개발 이슈·변경 파일 후보

이슈는 아래 8개로 분리하고 각 이슈 본문에 선행 단계·검산·제외 범위를 기재한다. PR은 단계 단위로 base `dev`, 제목 `[타입] 작업 내용 (#이슈번호)`. 신규 이슈 번호는 실제 등록 후 사용한다.

| 이슈/단계 | 재사용 / 수정·신규 개발 및 파일 후보 | 선행·검증/DB |
| --- | --- | --- |
| R11 일일 구간 지표와 날짜 조회 | Python 계산·집계/Worker/V8/V12 재사용. `analysis/sunlight.py`, `operations_worker.py`, `B/sunlight/{controller,service,repository,dto}/`, `B/operations/AnalysisPublication.java`에 낮 길이·날짜의 최소 조회/품질·identity 보강. 기존 저장 구조로 필요한 메타·감사를 보장하기 어려울 때만 추가 migration | R10, M12/15 검증, 관악산 겨울 파일/DB 및 합성 경계. 기존 슬롯 유지 |
| R12 일일 일조 COG 공개/Range | `analysis/register_raster.py`의 검증·변환 패턴, `B/raster/{controller,service,repository}/` 및 Worker/공개 흐름 재사용. 동일 일일 identity의 밴드/파일 등록 및 조회, 필요 시 메타/연결 migration | R11. 실제 total.tif 변환 전후 픽셀·밴드, 200/206/416, 손상/경합/복원. FE 토글은 R15 |
| R13 공간 선택 조회 및 집계 | `B/trail`, `B/analysis/snapshot` 구간·batch 지표 및 공간 인덱스 재사용. 새 컨텍스트 projection/선택 쿼리는 기존 계약 부족분만. 산/단일 구간/다각형 일관 버전, 검산 및 면적·경계 검증. 임시 AOI는 DB 영속화 불필요 | R11, M11/M15. AOI 공간 쿼리 EXPLAIN, 경계·빈·교차·길이 가중, ID/버전 불일치 |
| R14 NDVI 연도·계절 및 최신 기상 | `B/raster/repository/RasterRepository.java`, `B/ndvi`, `SeasonCalendar.java`, `B/weather/{repository,service,dto}/` 및 기존 산 경로의 최소 읽기 endpoint. 명시 자료 조건, 최신 저장 관측 요소·시각·stale. 기존 조회 인덱스 우선, 실측 결과에 따라 보강 | R11–13 계약, M13/14/16. 두 산 실제 보유/빈 겨울, 관측·예보·과거 날짜 독립. 미매핑 로컬 확인 및 실표본 확보 |
| R15 환경 모니터링 화면 | `F/app/App.tsx`, `app/layouts/AdminLayout.tsx`, `features/map/TrailMap.tsx`, `features/{analysis,sunlight,ndvi,raster}/`, `pages/analysis/`, 스타일. 신규 화면 상태 및 AOI 그리기·두 래스터·날짜/품질 연동, 지도 인스턴스/레이어·클릭·409 복구 재사용 | R11–14, Figma 01–04, 세 해상도·빠른 변경·권한·빈 결과·두 래스터; DB 없음 |
| R16 보유 영상·STAC·상세/지도 | `F/pages/satellite/SatellitePage.tsx`, `F/features/raster/`, `B/stac/{controller,service}/`, 필요 최소 보유 projection. V13/cache 및 기존 CLI/Worker/NDVI 등록 절차로 연동. 외부·저장 분리와 기간/페이지/실패 계약 추가. 신규 정기 수집/자동 공개 없음 | R14–15, M18. 실제 보유 및 후보·출처/늦은 응답·권한·페이지·보존. 기본 schema 재사용 |
| R17 운영·관리자 로그인 | `F/pages/admin/{AdminPage,AdminDashboard,MountainInputs}.tsx`, `F/app/layouts/AdminLayout.tsx`, `F/features/{operations,inspection,auth}/`. 운영 3탭·로그인 레이아웃과 기존 진입점. 기존 서버 세션·작업·검수·점검 API를 그대로 소비하는 것이 우선 | R15–16, Figma 06–07, 격리 인증·CSRF·재시도·복원·점검 이력. 기본 DB 변경 없음 |
| R18 통합 검증·실행서 | `docs/codex/R18-release-verification.md`에 대응하는 검증 결과, `progress.md`, 승인된 README 실행서와 기존 관련 테스트. 신규 제품 기능 추가 범위 없음 | R11–17. 실제 두 산·권한·장애/버전·기존 경로 회귀, 신규 및 업그레이드 Flyway, Figma 7개와 3해상도 |

후속 고도화 범위는 영속 네트워크/연결 저장/독립 버전/실검수 경로, 자동 수집 스케줄·서비스 계정, 실제 AOI clipped 재처리, 점검 계획 자동화다.

## 8. 백업·업그레이드 및 검증 기록

1. M19 승인 후 대상 볼륨·이미지·Flyway 이력과 활성 파일의 저장소 관계를 재확인한다. 변경 구간에 DB 쓰기와 Worker 공개를 정지할 수 있는 절차를 마련한다. DB 일관 백업(`pg_dump` custom 형식)과 raster/source 파일 저장소의 체크섬 스냅샷을 같은 복구 시점으로 남긴다. 백업 권한과 운영 시크릿은 기존 환경으로 처리한다.
2. 운영과 다른 포트·볼륨에 먼저 복원한다. V19 복원 후 기존 Flyway validate 및 원천 814행(실행 시 실제 수치), 봉인 구간·READY 집계·검수 경로·공개 target/파일 지문을 확인. 깨끗한 격리 DB 전체 설치와 복제 V19→V20, 대상이 미래 단계면 연속 migration을 검증한다. TRUNCATE 보호·앱/소유/읽기 권한과 데이터/API 회귀를 확인한다. Flyway repair 및 이미 적용된 SQL 편집은 복구 절차에 포함하지 않는다.
3. 사용자 승인으로만 실제 적용하고 버전/health/read API 및 파일 연결을 재확인한다. 실패 시 쓰기를 중단하고 이전 이미지와 검증된 DB/파일 백업으로 함께 복원하며, 이후 입력이 있다면 재적재/재실행 범위를 먼저 합의한다. 격리 복원·V20 적용은 이번 조사에서 수행하지 않았다.

**실행 근거.** `git status --short --branch`, `git rev-parse`, `git merge-base`, `git ls-remote origin refs/heads/dev`, GitHub PR/이슈/Actions 읽기, `docker compose config --quiet` 및 `docker compose ps -a`, `docker compose exec -T db … psql -X -v ON_ERROR_STOP=1` 내 `BEGIN READ ONLY`/집계/`ROLLBACK`, 기존 환경 Python `-B`로 rasterio·검산 함수 및 파일 해시 확인. 로컬 HTTP GET에서 산 200/2, 관악산 GeoJSON 200/291, 1월 8일 일일 200/291, 3월 20일 일일 200/0, NDVI 목록 200/4, NDVI 바이트 Range 206/16바이트, SUNLIGHT raster 목록 200/0, 무인증 관리자 401, 미등록 산 404.

**미수행.** 제품 신규 테스트/빌드·이전 단계 재실행은 R10 범위 밖으로 PR 검사와 현재 읽기 검증을 인용했다. 외부 STAC GET은 DB upsert를 동반하고 기상 수집은 DB 쓰기이므로 호출하지 않았다. 현재 날씨 실자료·실제 검수 경로·북한산 일일 자료·일조 COG HTTP와 Figma/브라우저 픽셀·반응형 검증은 이후 해당 단계의 검증 항목이다. 운영 마이그레이션·자료 공개·GitHub 변경과 R11 이후 구현은 수행하지 않았다.
