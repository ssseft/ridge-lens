# 현재 구현 기준선 및 검증 필요 사항

2026-12-11 R00/R01 로컬 기준선 확인. 코드/마이그레이션/명세를 대조하고 R01에서 실행 중 DB를 읽기 전용으로 조회했다. 실자료가 없는 기능은 자료 부재와 미검증 상태를 구분한다.

## 브랜치·커밋

- 기준 `origin/dev`/`dev`: `28b8ba9ffb198212df948a1b0cf9d5922cdc153d` — PR #24 병합 커밋이다. 기록된 이력상 #21 위성 수집 변경과 #22 리디자인 PR #23이 dev에 반영됐다. 이는 PR 병합 이력 증거이며 각 기능의 실행 검증 완료를 뜻하지 않는다.
- 현재 작업 브랜치: `feat/#25-mountain-environment-analysis`, HEAD `a9fab4195665212eeb58db4e46b61cab43876af1` (`docs(#25): AGENTS, README 문서 갱신`). HEAD의 부모는 기준 dev 커밋이다. 작업 트리 미추적 항목은 `analysis/ndvi-refresh-verification.md`, `docs/codex/`이며 사용자 자료로 간주해 보존한다.
- 현재 커밋 변경은 `AGENTS.md`, `README.md` 문서 변경뿐이다. 제품 코드 기준으로 `backend/`, `frontend/`, `analysis/`, `scripts/` 및 Flyway V1~V13가 존재한다. 기능 병합 및 로컬 브랜치 상태를 구분해서 기록한다.

검사 결과 `git merge-base HEAD origin/dev`는 `28b8ba9ffb198212df948a1b0cf9d5922cdc153d`이고 기준 dev는 HEAD의 조상이다. 이 작업에서 원격 fetch, GitHub 이슈 조회, 브랜치 변경은 하지 않았다.

## 확인된 서버 계약 (그대로 재사용할 대상)

| 기능 | 확인된 경로/타입 |
|---|---|
| 산 목록 | `/api/mountains`, `mountain/controller/MountainController.java` |
| 등산로 지도 | `trail/controller/TrailController.java`, `TrailCollectionResponse`, 실제 매핑은 착수 시 확인 |
| 구간 NDVI | `GET /api/mountains/{mountainId}/trails/{segmentId}/ndvi?assetId=...&revision=...` |
| 일조 전체/구간 | `GET /api/mountains/{mountainId}/trails/sunlight`, `.../trails/{segmentId}/sunlight` — `from,to` offset timestamps |
| 구간 컨텍스트 | `GET /api/mountains/{mountainId}/trails/{segmentId}/context?from=...&to=...&asOf=...&assetId=...&season=...&revision=...`; `HikeContextResponse`에 `hikeWindow,asOf,mode,vegetation,sunlight,weather,qualityReasons` |
| 위성 후보 | `GET /api/mountains/{mountainId}/stac-items?start=YYYY-MM-DD&end=YYYY-MM-DD&limit=20&offset=0` (#21에만). 반환 `mountain_id,collection,total,limit,offset,items` |
| 관리자 인증 | `/api/admin/session`, `/api/admin/logout`; `AdminSessions` 필터는 `/api/admin/` 및 래스터 등록 POST 보호. CSRF 헤더와 세션 쿠키 유지 |
| 자료·작업 | `/api/admin/files`, `/api/admin/mountains/{mountain}/inputs`, `/api/admin/jobs`, `/api/admin/jobs/{id}/attempts`, `cancel/retry/register/review/publication/history/publish/restore` (실제 HTTP verb 및 요청은 `OperationsController.java`) |

기존 구간 ID는 DB bigint/API GeoJSON 문자열. 브라우저에서 `Number` 변환 금지. 기존 날짜/응답/오류 형식을 임의 변경하지 않는다. 새 기능은 별도 `/api/admin/...` 계약을 우선하고 R00에서 접근 범위 승인.

## DB 구조 (확인된 마이그레이션)

- V1~V4: mountains, 산 확장, `trail_segments(id, mountain_id, source_dataset, source_version, source_mountain_code, source_id, part_no, geom LineString 4326, length_m generated geography, ...)`. 유일 키에 source_version 포함. 같은 원천의 새 버전을 삽입하면 기존 ID와 달라질 수 있음. 현재 테이블 자체에는 활성 구간 집합 버전 포인터가 없음(V4 기준).
- V5~V7/V9: `raster_assets`, `mountain_raster_assets`, `segment_ndvi_stats` (segment_id, asset_id, algorithm_version, config_hash 복합키, n_target/n_inside/n_numeric/n_valid, numeric_coverage/valid_coverage, mean_ndvi, quality_mask_status, mean_status), `active_segment_ndvi` 산·asset별 활성 algorithm/config. V12 published 컬럼 추가. 관측일·계절·시즌 연도는 실제 DTO·schema 확인.
- V8: `segment_sunlight` (analysis_id,segment_id,window_start,window_end,mean_sun_minutes,coverage,terrain_version,trail_signature). coverage 범위 0~1, mean은 해당 시간창 분 이하. V12 `active_segment_sunlight` (mountain_id,window_start,window_end,analysis_id) 활성 결과.
- V10: 기상 산별 매핑·샘플·수집 이력. 실제 시각·요소별 키는 `WeatherRepository`, `WeatherResponse` 확인.
- V11: `admin_accounts`, `trail_inspections`, `inspection_revisions` (관측 시각, 위치, 잔설/결빙 PRESENT/ABSENT/UNKNOWN, 조치 NONE/OPEN/DONE, 작성/검수자). 계획 상태와 현장 관측은 현재 별도 모델로 확장할 필요가 있음.
- V12: `source_files`, `mountain_dsm_files`, `mountain_trail_files`, `analysis_jobs`, `analysis_attempts`, `analysis_publications`, `analysis_publication_history`, `active_segment_sunlight`. `analysis_jobs.kind`는 INTAKE/NDVI/SUNLIGHT만 허용. state QUEUED/RUNNING/SUCCEEDED/FAILED/CANCELLED, attempt/token/lease_until, 부분 유일 request_key. requested_by FK admin_accounts. 자동 실행 actor와 job kind 확장 필요 여부 검토. 공개는 review 필요·expectedRevision 경쟁 제어·이력 보존.
- V13 (#21): `stac_items` PK(provider,collection,item_id), datetime, cloud_cover, footprint, properties/assets/item jsonb, first_seen_at; `mountain_stac_items` 산 연결. 마이그레이션은 최신 번호 확인 후 추가하고 적용된 SQL은 수정하지 않는다.

## STAC/NDVI 현재 구현과 차이

- `StacService.java`는 검색 GET 호출 시 공급자 `/search` POST 및 페이지 순회·DB upsert를 수행한다. 따라서 GET이 외부 요청/쓰기 부작용을 갖는다. 기본 URL Earth Search `/v1`, 기본 collection `sentinel-2-l2a`(과거 목표와 다름). 페이지 상한 1000, 요청 타임아웃/재시도/중복 토큰/완료 커서가 현재 코드에서 명시적으로 구현되지 않았다. 검색일은 UTC 문자열로 조립하고 DB date 경계와 동일한지 검증 필요. 요청 실패를 badRequest로 처리하는 부분 및 누락된 AOI 처리, 공급자 next URI 검증도 점검. 관리자 전용 쓰기 경로와 읽기 전용 캐시 조회 분리 권장.
- `analysis/refresh_season.py`: AOI 및 저장 후보 로드, `season_of` 한국시간 겨울 12월을 다음 연도로 묶음, 시작 inclusive/끝 exclusive offset datetime, `--minimum-quality` 필수, `prepare`로 `quality.json`, `ndvi.tif`, `asset.json` 생성. `main`은 admin 로그인 후 래스터 등록 및 기존 NDVI job 요청. **정기 스케줄러가 아니며 대화형 관리자 로그인을 무인 Worker에서 사용하면 안 됨.** no selected 시 보고 후 종료. 품질 마스크 accepted SCL 4/5/6, 나머지 제외, AOI 전체 B04 격자 중심이 분모로 명시. 실제 scale/offset/asset key 및 `ndvi_refresh.py` 검산을 R01/R11에서 확인한다.
- `AnalysisPublication.java`가 계절 공개본 교체/검수/복원 코드를 추가함. 자동 생성이 자동 승인과 같지 않음. 원천 변동 시 비교 대상 구간/체크섬을 확인.
- `analysis/operations_worker.py` 및 `AnalysisJobs.java`의 lease/token/attempt/실패 복구를 재사용. 새 broker를 도입하지 않는다. R13은 실제 claim/update 조건을 읽어 누락만 보완.
- `SourceIntake.java`는 등록된 산/원천 파일 및 trail_segments를 INSERT. 새 source_version 등록 시 현재 조회가 구·신 구간을 동시에 반환하는지 확인하고 R12 전까지 변경 공개를 제한.

## 프론트 기준선

#22 원격 구조: `frontend/src/app/App.tsx`, `app/layouts/AdminLayout.tsx`, `app/dashboard.css`, `features/map/TrailMap.tsx`, `features/map/map.css`, `features/auth/{adminApi,useAdminSession}.ts`, `features/inspection/{InspectionEditor,Inspections}.tsx`, `features/comparison/HikeComparison.tsx`, `features/ndvi/SegmentNdvi.tsx`, `features/operations/{AnalysisJobs,SourceFiles}.tsx`, `features/raster/{NdviRegistration,rasterAssets}`, `features/sunlight/sunlight.ts`, `features/trail/trails.ts`, `pages/analysis/{AnalysisPage,AnalysisResults}.tsx`, `pages/admin/{AdminPage,MountainInputs}.tsx`, `styles/{global,tokens}.css`. 현재 실제 branch에는 이전에 제안한 모든 page 폴더가 생성된 것은 아니다. 필요 시만 분리.

이전 개발 기록으로 추정되는 수치는 현재 저장소에 검증 근거가 없으면 기준선으로 사용하지 않는다. 브라우저 및 격리 환경에서 재현한 결과만 기록하고 운영 자료와 구분한다.

## 실행 환경 및 미확인 사항

R00에서 Docker 사용자 설정 접근 제한이 있었으나 R01에 권한 승인으로 Compose 설정/서비스/DB를 읽기 전용 확인했다. `docker compose config --quiet`는 PASS, 실행 중 서비스 4개(worker/backend/db/frontend)는 Up이고 backend/db/frontend는 healthy였다. Flyway V1~V13은 모두 성공 적용. DB에는 산 1건, 등산로·래스터·NDVI 통계·일조·STAC·기상 매핑/샘플·분석 작업/시도/공개·점검 자료는 각각 0건이다. 운영 DB인지 별도 개발 DB인지는 확인되지 않았으므로 향후 쓰기 작업 전 연결 대상을 검토한다. Python 3.13.17과 Node.js 실행 파일 확인. Python 호스트 의존성은 없으나 Worker 컨테이너에서 12개 테스트가 통과했다. `pnpm`은 Corepack으로 실행했다. JDK는 사용 가능했고 Gradle/FE 검사 통과 여부는 `progress.md` R01 기록을 참조한다.

저장소에 삭제된 디자인 자료는 없으며 사용자 지침에 따라 복구하지 않는다. 화면 요구는 `docs/codex/03-screen-map.md`와 현재 코드로 대조한다. 원본 비교가 반드시 필요한 단계에서는 자료 재제공이 필요하다.

## 로컬 기준선 재확인 항목

- 현재 코드의 실제 HTTP 동작, 사용자 권한 경계, 산별 자료/공개 데이터 인벤토리와 Worker 복구는 후속 R01 이후 작업에서 격리 환경으로 확인한다.
- 원격 PR #23/#24 및 이슈 #25 최신 상태는 원격 조회를 하지 않아 미확인이다. 현재 브랜치가 dev에서 분기한 점은 확인됐으나 해당 PR/이슈와 연결된 별도 브랜치 변경은 이 R00에서 합치지 않았다.
- 운영 기본값, 계절 대표 모의일, 영상 품질 임계값, 경로 연결/이동속도, 종합 가중치, 스케줄 활성화는 승인 전 미확정이다.

## 개정 정책과 현재 구현 차이 (추가 설계, 구현 확인 아님)

#21의 기존 CLI는 입력 기간/season/year로 후보를 제한하고 실제 관측일의 seasonYear를 산출한다. 단계별 과거 탐색, 목표 계절 슬롯과 실제 관측연도 분리, 사계절 활성 대표본 및 조건부 스케줄은 06에 정의한 신규 요구이며 기존 기능으로 간주하지 않는다. R03/R11/R13에서 각각 공개 조회/탐색/정기화로 분리한다.
