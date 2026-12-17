# R10 착수 전 기준선 — 확인된 기록과 재확인 대상

## 근거 및 현재 상태

- 사용자 제공 docs.zip: `progress.md` 마지막 R07~R09 PR 준비, `R07-R09-final-verification.md`, `R07-R09-pr-preparation.md`, `R07-R09-issue-27-draft.md`, `R07-R09-pr-draft.md`를 기준으로 한다.
- #27 머지 완료는 사용자 보고. ZIP 기록상 준비 시 dev `523533d`, 기능 브랜치 `feat/#27-trail-route-analysis` `6b9dfc6`, 프론트 9개 미커밋. 이 값은 머지 이전 기록이다. 새 기준 SHA·CI·이슈 종료 여부는 R10에서 조회한다.
- 실제 로컬 DB 마지막 확인 V19, 경로 그룹/경로/구성 0건. V20은 격리 신규 설치 및 V19→V20 업그레이드/validate/데이터 지문 보존 PASS. 실제 적용 여부는 현재 확인 필요.
- 격리 JUnit 20건 PASS, FE format/lint/typecheck/build PASS. 인증된 실제 BE+PostGIS 경로 계산, 조건 재계산, 409 자동 한 번 제한, 요청 경합 및 복제 실자료 산별 회귀 PASS. 합성 경로 운영 실검수는 아님. 원천·확정 결과 불변성 유지. DB owner/애플리케이션 역할 분리 잔여 위험.
- 이전 실제/복제 산 기록 관악산 291구간, 북한산 523구간. 고정 상수가 아니다. 관악산 겨울 NDVI QA UNKNOWN 참고, 북한산 겨울 VERIFIED 기록. 실제 활성 자료의 버전·관측일·품질을 재확인.

## 재사용 후보 (과거 계약이며 현재 코드 확인 필요)

| 계층 | 후보 |
|---|---|
| 산/선형 | `/api/mountains`, TrailController, TrailCollectionResponse, trail_segments geometry 4326 / geography length; bigint 구간 ID 문자열 |
| NDVI | `/api/mountains/{mountainId}/trails/{segmentId}/ndvi`, raster_assets/mountain_raster_assets/segment_ndvi_stats/active_segment_ndvi, algorithm/config/asset/publication revision |
| 일조 | `/api/mountains/{mountainId}/trails/sunlight`, 단일 구간, `from,to` exact offset timestamps, segment_sunlight/active_segment_sunlight, terrainVersion/trailSignature |
| 분석 스냅샷 | R03~R06 및 V14~V17 봉인·확정 지표 구조; READY/PARTIAL/UNAVAILABLE 및 품질/출처; R10에서 실제 endpoint·schema 확인 |
| 경로 | R07~R09 / V18~V20, `/api/admin/analysis-snapshots/{snapshotId}/routes`, 상세 contextId/routeVersion, 409 복구 정책 보존 |
| 기상 | V10 mapping/sample/import, WeatherRepository/WeatherResponse/HikeContextService, 기존 KMA 수집 CLI; `docs/weather-hike-context.md` |
| 영상/등록 | STAC GET `/api/mountains/{mountainId}/stac-items` 역사 계약, StacService, V13 stac_items/mountain_stac_items; `analysis/ndvi_refresh.py`, `refresh_season.py` |
| 운영 | V11 점검/revision, V12 source_files/analysis_jobs/attempts/publications/history, Worker lease/token/retry/review/publish/restore, 기존 admin session/CSRF |
| 프런트 | App.tsx, AdminLayout, TrailMap/OpenLayers, 기존 dashboard/feature API·hooks, routeAnalysis/RouteCandidates/RouteComparison, 현재 CSS tokens |

## 일일 일조: 특히 확인할 기존 산출물

`../sunlight-verification.md`는 관악산 30m EPSG:32652, 30m 버퍼, 10km 가림, 2° 방위각, 5분 중점 샘플에서 24시간 슬롯과 하루 합계 25개 래스터/7,275행(291×25) 검증을 기록한다. 2026-01-08 낮 575분, 서비스 영역 셀 평균 423.7분; 봄 720/608.7, 여름 875/766.0, 가을 720/609.6. 이는 파일 수준의 과거 검증값이며 산 전체 등산로 가중 평균이나 현재 공개 DB 값이 아니다. 이전 분석 정책 기록은 공개 단일 시간창만 확인했다. 두 기록은 모순이 아니라 파일 생성과 공개/조회 상태의 차이일 수 있다. 기존 `analysis.verify_sunlight`, 일일 GeoTIFF/manifest, Worker 등록 범위, 실제 `data/verification/` 존재 및 체크섬·버전·라이선스를 R10에서 확인한다. 기존 하루 결과가 유효하면 재생성보다 등록/조회 확장을 먼저 검토한다.

## 기상: 현재 날씨의 근거

`../weather-hike-context.md`는 ASOS 시간자료 및 동네예보 수집, 관악산/북한산 대표 서울 ASOS 108, 예보격자, 시점값과 누적값, 2026-12-08 예보 성공을 기록한다. 이는 현재 기상 상태/실시간 갱신 보장이 아니다. 최신 관측 수집 방식, 실제 필드(습도/풍속 포함 여부), station mapping, 권한·누락을 R10/R14에서 확인한다. API 키는 환경변수로만 관리한다.

## 변경 금지

V1~기존 최대 적용 마이그레이션, 원천/봉인 스냅샷/확정 metric/검수 경로 보존. 기존 공개 API 소비자 및 admin CSRF/session 경계 유지. 신규 번호/endpoint/DTO는 현재 소스 확인 후 확정. 오래된 상세 기준선은 `archive/v2-pre-monitoring/02-baseline.md`에 보존했다.
