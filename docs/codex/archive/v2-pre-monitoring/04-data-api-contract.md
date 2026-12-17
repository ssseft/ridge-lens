# V2 데이터·API 제안 계약

이 문서의 신규 URI/테이블/필드는 설계안이다. 실제 코드·Flyway의 마지막 번호를 확인한 뒤 사용한다. 기존 API와 데이터는 `02-baseline.md` 참고. 신규 쓰기/관리 API는 기존 `/api/admin` 필터·세션·CSRF 계약 안에서 구현한다.

## 1. 분석 컨텍스트 및 시각

- `mountainId`: 문자열, 등록된 산 ID. `segmentId`: 문자열 표현 bigint. `routeId`, `snapshotId`: 제안 UUID. 날짜는 ISO local date, 시각은 ISO offset; DB timestamptz. KST 날짜는 [00:00, 다음날 00:00) 경계.
- `referenceDate`: 계절/영상 선택 기준 날짜(기본 KST 오늘); `simulationDate`, `windowFrom`, `windowTo`: 실제 잠재 일조 모의일과 시간창(독립, 대표 모의일 및 승인된 시간창 자동 선택, 없으면 null). 기존 `analysisDate`는 필요한 경우 호환 alias로만 유지하고 의미 명시. 시간창은 양수·동일 모의일·지원 범위 이내. 고급 입력에서만 지정 가능하며 기존 정시 슬롯 제약 유지. 기본 09:00–16:00은 승인된 비교 설정일 때만 사용.
- `asOf`: 정보 기준 시각(서버 수신 시각 또는 명시한 과거 기준; 미래 금지), `createdAt`: 실행 시각. 과거 기준일을 선택해도 조회 당시 계산 가능한 과거 자료를 사용할지(재현 분석) 또는 당시 알려진 자료만(시점 재현) 구분. `DATA_AS_OF_NOW` 기본 제안, NDVI 관측일이 referenceDate/asOf를 넘지 않는 조건과 별개. 일조 모의일은 독립이며 최신 기상 관측/예보 유효시각을 실제 값으로 표시한다. 당시 공개 이력을 복원할 수 없는 경우 `HISTORICAL_AS_OF` 제공하지 않음. 예보는 발행시각≤asOf, 유효시각이 대상 시간과 일치. 과거 고급 모드의 기상은 해당 요청의 명시적 시각 기준에 맞추고 최신 관측을 과거 관측으로 위장하지 않는다. 미래 기상에는 관측 대신 유효 예보만 가능.
- `season` spring/summer/autumn/winter 자동. `seasonYear`는 겨울 12월=다음 해 (현재 CLI 방식). 날짜 예: 2026-12-09 → winter 2027; 2027-01-01 → winter 2027. UI는 `2026–2027 겨울` 등 의미 명확화.
- NDVI 관측일/assetId/알고리즘/설정/공개 revision 및 실제 sourceSeasonYear, targetSeasonYear, selectionTier, ageDays, fallback, AOI 품질·정책/선정 시각/갱신 상태(06 참조); 일조 시간 슬롯마다 analysisId/terrainVersion/trailSignature; 기상 provider·station/grid·요소/관측/발표/유효 시각·샘플 기준; 점검 상태 기준 시각을 기록. 원천 자료가 달라져도 referenceDate 또는 다른 자료의 시각을 바꾸지 않는다.

## 2. 분석 스냅샷 제안

한 번 산별 분석 요청에서 사용한 공개본과 구간 집합, 정책 버전을 고정. 지도/상세/순위/계획에서 동일 snapshotId 사용. 새 자료 공개 후 기존 snapshot을 조용히 바꾸지 않고 새 조회에서 새 스냅샷 생성. 읽기 트랜잭션 snapshot consistency를 보장하고 장시간 외부 HTTP/래스터 계산을 넣지 않는다.

- `mountain_analysis_snapshots`: id, mountain_id FK, reference_date, simulation_date(nullable), window_start/end(nullable), as_of, season, target_season_year, context_hash, trail_version_ref(현 단계는 정렬된 id/source_version/geom signature의 해시와 원천 키 목록; R12에서 실제 활성 버전 FK), policy_version nullable, source_refs jsonb(공개 버전, 기상 샘플 참조, 슬롯 참조, 자료 품질), status(READY/PARTIAL/UNAVAILABLE), created_at. unique(context_hash)는 결과에 영향을 주는 모든 입력·버전/시간이 실제로 정규화된 경우만; asOf 임의 버림 금지. 조회마다 동일 결과 생성 폭증 방지, 보존 정책 필요. 점검 계획이 참조한 snapshot은 삭제 금지.
- 계절 대표본 연결(제안): 산+season별 target season/year, source asset/revision 및 실제 source season/year, 선정 tier/anchor/quality/정책 version/갱신 상태를 기존 publication scope와 연계. 필요 시 별도 버전 매핑; 기존 `mountain_raster_assets.season_year` 실제 관측연도 보존. 과거 스냅샷/점검은 실제 source refs를 고정. 신규 schema 이름은 실제 코드 확인 후 결정.
- `mountain_analysis_segments`: snapshot_id, segment_id FK(원천 보존), length_m, ndvi_mean, ndvi_coverage/status, sun_minutes, sun_window_minutes, sun_coverage/status, quality_reasons jsonb, metric_source_refs jsonb, 필요 시 경사/고도/사면의 실제 분석 참조; PK(snapshot_id,segment_id). 자료 없는 구간도 행 보존. 버전 참조 및 값의 범위 제약. geometry 자체는 원천 ID 보존이 보장될 때 join; 원천 업데이트가 불변이 아니면 geometry hash/불변 snapshot 또는 버전 구조를 먼저 적용. R12까지 구·신 공개 섞임 금지.
- 순위/카드 결과는 정책/모집단으로 결정된 서버 함수에서 산출하고 필요 시 스냅샷에 결과를 보존. 실제 지원되는 쿼리 및 291/523 구간 성능 기준선 측정 후 인덱스 선택. SQL/Java N+1 금지.
- 경로는 `trail_routes`(id, mountain_id, route_version, topology_version, comparison_group, start_node, end_node, status, created/reviewed), `trail_route_segments`(route_id, seq, segment_id, direction, length_m, node refs); 이름/구조 실제 코드 맞춤. 원천 변경 후 이전 경로 보존/STALE. 경로 비교 결과는 산 스냅샷+출발시각+속도+경로버전으로 식별, 점검에 참조하면 입력/결과 보존.
- 정책 저장: versioned immutable policy definition, state DRAFT/APPROVED/RETIRED 및 activation reference, author/reviewer/time. 첫 정책 미승인 상태. 임의 SQL INSERT로 승인하지 않음. 수치 파라미터는 검증된 schema, weight 합 1, 유효 범위. 정책 변경은 새 snapshot 생성; 기존 점검 계획 근거 보존.

## 3. 신규 API 제안 (기존 상세 API 유지)

| Method/URI | 기능·핵심 계약 |
|---|---|
| POST `/api/admin/mountains/{id}/analysis-snapshots` | `{referenceDate?,season?,simulationDate?,from?,to?,asOf?,assetId?,comparisonGroupId?,departureAt?,speedKmh?}` (빈 body `{}` 허용: 산만 선택, 서버 기본 적용; from/to 함께 지정 시 모의일 일치 검증); 조회 컨텍스트 고정 및 집계. R03/R04. 래스터/외부 호출 없음; 부족 상태도 반환. 입력이 무거운 신규 분석은 기존 job API로 별도 요청. |
| GET `/api/admin/analysis-snapshots/{snapshotId}` | 메타, sourceRefs, 산 요약, 4개 카드 상태, defaultFocus, cohort. 카드 값은 실제 준비된 경우만. |
| GET `.../{snapshotId}/segments?card=...&sort=...&limit=10&offset=0` | 카드별 동일 모집단, 정렬 whitelist, total/eligible/excluded/rows. 정렬 방향/동점 규약 적용. |
| GET `.../{snapshotId}/segments/{segmentId}` | 같은 snapshot의 구간 값/평균/근거/인접 순위 후보/현장 상태. 다른 산/버전 구간 거부. |
| GET `.../{snapshotId}/routes?groupId=...&card=...&sort=...` | 검수 경로 및 비교 조건에 맞는 결과만. route generation/compute 분리 여부 R08. |
| GET `.../{snapshotId}/routes/{routeId}` | 지표·순서/방향·지도 geometry(GeoJSON EPSG4326)·이동시간 근거·품질. |
| GET/POST `/api/admin/mountains/{id}/routes` | 검수 경로 목록/등록. 요청에 순서·방향·원천 버전·출도착 그룹. 등록/검수 권한 확인 및 유효성 검증. |
| GET/POST `/api/admin/inspection-plans` | 점검 계획 목록/후보 추가(근거 snapshotId, 대상 ID, 카드, 예정일, 담당 등); 중복 기준 및 상태 제어. |
| GET `/api/admin/analysis-policies` | 활성 정책/승인 상태/버전/기준/가중치/시간·자료 설정. 승인/변경 endpoint는 필요 시 별도 승인. |
| GET `/api/admin/mountains/{id}/satellite-candidates` | 이미 수집된 후보를 읽기만 함; 원본 id/관측/구름량/품질/상태·pagination. |
| POST `/api/admin/mountains/{id}/collection-runs` | 기간·collection·수동 실행 요청, 202/job/run id; 외부 수집은 비동기. R11/R13. |
| POST `/api/admin/mountains/{id}/ndvi-refresh-runs` | target season/year/anchor/selection policy 또는 명시 수동 기간, 202/job/run id; 실제 관측연도 별도; 기존 등록·분석·검수 연결. |
| GET/PUT `/api/admin/mountains/{id}/collection-policy` | 수집 활성·스케줄·증분 lookback·탐색 단계/최대 연도·quality policy version; 기본 비활성, validation/revision. R13. |

`...`는 같은 prefix의 약칭이다. 실제 URI는 구현 전에 확정·문서화. 반환 필드 camelCase 사용 제안(기존 STAC snake_case 응답과 명시 adapter). HTTP 400 입력/정렬 검증, 401 미인증, 403 권한/CSRF, 404 산·snapshot·구간·경로 없음, 409 버전/중복/상태 전이 충돌, 503 외부 의존 장애 등 기존 오류 계약에 맞춤. 정상이나 미산출은 200/상태+null. 조회가 등록된 산의 결과가 없다는 이유로 404가 되지 않음.

## 4. 최소 응답 예 (합성 계약 예, 실제 데이터 아님)

```json
{
  "snapshotId":"<uuid>", "mountainId":"<registered-id>",
  "referenceDate":"2026-12-11", "season":"winter", "targetSeasonYear":2027,
  "simulationDate":null, "from":null, "to":null,
  "status":"PARTIAL", "policyVersion":null, "defaultFocus":"SNOW_INSPECTION",
  "summary":{"totalSegments":2,"ndviEligibleSegments":1,"sunEligibleSegments":0,"meanNdvi":0.35,"meanSunMinutes":null},
  "sourceRefs":{"trailVersion":"<signature>","ndvi":{"assetId":"<uuid>","observedOn":"2025-12-15","sourceSeasonYear":2026,"targetSeasonYear":2027,"selectionTier":"PREVIOUS_YEAR","fallback":true,"ageDays":361,"revision":3},"sunlight":{"slotsExpected":null,"slotsAvailable":0},"weather":{"snowEvidence":"UNKNOWN"}},
  "cards":[
    {"kind":"SNOW_INSPECTION","status":"UNAVAILABLE","reason":"SUNLIGHT_NOT_COMPUTED","topCandidate":null},
    {"kind":"LOW_SOLAR_ROUTE","status":"UNAVAILABLE","reason":"NO_VERIFIED_ROUTES","topCandidate":null},
    {"kind":"HIGH_SOLAR_ROUTE","status":"UNAVAILABLE","reason":"NO_VERIFIED_ROUTES","topCandidate":null},
    {"kind":"VEGETATION_ROUTE","status":"UNAVAILABLE","reason":"NO_VERIFIED_ROUTES","topCandidate":null}
  ]
}
```

segment row example: `{segmentId:"9007199254740993",lengthM:100,ndvi:{value:0.0,status:"VALID",coverage:1},sunlight:{minutes:null,status:"NOT_COMPUTED",coverage:null},rank:null,score:null,qualityReasons:["SUNLIGHT_NOT_COMPUTED"]}`. 합성 테스트 외 실제 값 0을 결측으로 취급하지 않는다.

## 5. 공통 상태·품질·순위

대표 영상 탐색/공개 상태는 06의 tier 및 마지막 실행 상태로 구분한다. `NO_ELIGIBLE_CANDIDATE`와 `INCOMPLETE`/`FAILED`를 동일 처리하지 않는다. 선택된 본의 품질과 갱신 시도 실패를 별개로 표시한다.

`VALID`, `NOT_COMPUTED`, `OUTSIDE_COVERAGE`, `QUALITY_UNVERIFIED`, `INSUFFICIENT_COVERAGE`, `NO_SOURCE`, `STALE_SOURCE`, `NOT_APPLICABLE`, `ERROR` 등 서버 enum 명칭은 기존 상태와 매핑. `null`의 사유를 제공, coverage 분모를 명시. `PARTIAL` 결과는 개별 유효 지표 표시하되 순위 가능 여부 별도. 강설 상태 `OBSERVED`/`NOT_OBSERVED`/`FORECAST`/`UNKNOWN`은 근거/시각/조건을 포함하고 NOT_OBSERVED는 자료 확인 조건 충족 시만. 미확인 = 없음 아님.

랭킹은 같은 산·스냅샷·카드·대상종류·그룹에서만. 카드별 eligibility를 기록. 기본 top 10, 최대 page size 제안 100; 서버 whitelist 정렬, tie 공동순위, stable ID 정렬. 정책 미승인 score=null, `scoreStatus=POLICY_UNAPPROVED`, 개별 지표 정렬 명시. rank가 단일 지표 순위인지 종합 순위인지 `rankBasis`로 구분. 승인된 공식의 산출값과 각 성분·가중치·분모를 반환. 점수 단위와 실제 환경 측정값 분리.

## 6. 운영·데이터 안전

- CSRF·session 및 admin actor 유지. 공개 조회 API의 인증 확대는 D02 승인 후 기존 소비자/Compose healthcheck 및 프록시를 함께 검증. 권한 검사 및 요청 body/파일 크기·ID 검증은 서버에서 시행.
- 새로운 계산/수집은 기존 job/attempt/lease/token 및 publication 흐름 활용. request_key에는 작업 종류, 산, 입력/버전/시간/정책을 포함. 외부 HTTP/파일 작업 중 긴 DB transaction 금지. 산출물 파일은 attempt별 경로, 체크섬, 원자적 파일 이동 및 검수. 활성 포인터 갱신은 transaction + expected revision. 실패 시 이전 공개본 유지.
- source refs의 내부 절대경로, 인증키, 실제 계정 정보 및 원천 private 속성은 API에 노출하지 않는다. 관리자 점검 private note는 접근 범위 확인.

## 7. R03 구현 계약

- `POST /api/admin/mountains/{mountainId}/analysis-snapshots`와 `GET /api/admin/analysis-snapshots/{snapshotId}`는 관리자 세션/CSRF 필터를 유지한다. R03 입력은 `referenceDate`, `season`, `simulationDate`, `from`, `to`, `asOf`, `assetId`만 처리한다. 경로 비교·출발·속도 입력은 후속 범위다.
- `referenceDate` 기본값은 Asia/Seoul 오늘이고, 현재 계절은 3–5월 봄, 6–8월 여름, 9–11월 가을, 12–2월 겨울이다. 겨울의 seasonYear는 12월에 다음 연도, 1–2월에는 해당 연도다. 승인된 대표 일조 모의일·시간창이 없어 기본 조회의 `simulationDate/from/to`는 `null`이다. 명시한 시간창은 KST의 같은 날짜 내 정시 슬롯 1–24개여야 한다.
- `asOf`는 UTC 기준 저장하며 미래 시각은 400이다. 명시한 시각에서는 공개 이력에서 당시 활성 상태인 NDVI만 선택한다. 공개 이력이 없는 레거시 공개본은 `asOf`를 생략한 현재 조회에서만 후보가 된다. 산 데이터는 버전 이력이 없으므로 명시한 `asOf`에서는 현재 구간 스냅샷을 `CURRENT_ONLY` 및 `TRAIL_VERSION_HISTORY_UNAVAILABLE`로 알린다.
- `sourceRefs.ndvi`는 래스터 asset ID, 연결된 경우 STAC `sourceImage` 식별자, raster version, 관측일, 실제 source season/year, target season/year, fallback, 공개 revision·시각, publication source, 알고리즘/config, raster `qualityStatus`, 현재 산 통계/예상 구간 수와 실제 `qualityMaskStatus`를 담는다. 목표 seasonYear 후보가 없고 과거 공개 후보가 하나일 때만 과거 자료로 대체하며, 복수 후보는 `REPRESENTATIVE_SELECTION_AMBIGUOUS`로 둔다. STAC 원본 ID가 저장되지 않은 자료는 `SOURCE_IMAGE_ID_NOT_RECORDED`다. asset 등록 상태와 픽셀 QA 상태를 동일시하지 않는다. `UNKNOWN` QA는 `QUALITY_UNVERIFIED`로 보존한다.
- `sourceRefs.sunlight.slots`는 명시된 시간 슬롯마다 실제 `analysisId`, terrain version, segment 수, 상태를 고정한다. 명시한 `asOf`에서 일조 공개 상태 이력을 판별할 수 없으면 현재 계산 결과를 재사용하지 않고 `CURRENT_ONLY`로 표시한다. 기본 모의일 정책이 미승인인 경우 `POLICY_UNAPPROVED`; 기상은 외부 호출 없이 `asOf`까지 적재된 실제 관측/예보 표본 ID·발표/유효/수집시각과 마지막 수집 시도 상태/시각을 참조한다. 표본 부재, 산 관측소 미연결, 외부 수집 실패를 각각 구분한다. 명시한 `asOf`에서 산 관측소 매핑 이력이 없으면 `sourceMappingStatus=CURRENT_ONLY`로 표시한다.
- 같은 정규화 요청과 같은 자료 참조는 `context_hash`로 한 스냅샷을 재사용한다. 스냅샷 생성과 segment ID/길이/geometry signature 저장은 repeatable-read 트랜잭션 하나에서 수행한다. V14가 스냅샷·구간 테이블을 추가했고 V15가 두 테이블의 UPDATE/DELETE를 거부해 생성 결과를 불변으로 유지한다. V1–V13은 수정하지 않는다.
- R03 응답의 `summary.metricStatus`는 `NOT_COMPUTED_R04`, 네 카드 값은 미산출 상태다. 승인이 필요한 D06·D07·D10 정책은 이 API 구현으로 확정되지 않는다. 임의 점수·순위·대표 모의일은 반환하지 않는다.
# R04 snapshot metric reads (2026-12-11)

The admin snapshot resource exposes `GET /api/admin/analysis-snapshots/{snapshotId}/segments?limit=100&offset=0` and `GET /api/admin/analysis-snapshots/{snapshotId}/segments/{segmentId}`. The list starts from immutable `mountain_analysis_segments` and left joins the NDVI statistic selected by the snapshot's `sourceRefs.ndvi` asset, algorithm version, and config hash. Segment IDs are returned as strings. Missing statistic rows remain in the result with null values.

NDVI fields retain the stored `n_target`, `n_inside`, `n_numeric`, `n_valid`, numeric and valid coverages, mean status, QA status, and observation date. The source reference is returned with each row. `mean_ndvi` is not converted to zero. `POST /api/admin/analysis-snapshots/{snapshotId}/metrics` explicitly materializes a fixed aggregation set; GET requests never create it. Until that POST succeeds, summary and list report `NOT_COMPUTED` and do not read changing source rows.

The R03 snapshot only pins individual sunlight slots. A single pinned one-hour result may be attached to a segment. Multi-slot sums are intentionally not exposed because stored rows do not prove that the spatial sample support is consistent across slots. Missing or unpinned sunlight remains null. Weather and terrain statistics remain governed by their snapshot source reference and are not fabricated by this read API.

`GET /api/admin/analysis-snapshots/{snapshotId}/summary` returns a full-population summary, independent of the segment list page. The existing snapshot GET reports the set status. `aggregationId` is the immutable metric-set UUID and `aggregationVersion=r04-metrics-v1`. The summary includes total segment count/length; numeric NDVI count/length/length ratio and length-weighted mean; quality groups and verified-only mean; and the supported single-window sunlight count/length, length-weighted minutes and exposure ratio. A mean is null when its valid length denominator is zero.

The NDVI numeric population requires a stored mean, `mean_status` of `verified` or `provisional`, and a value in [-1,1]. In the current worker, `provisional` means `n_valid` is null; it can still carry a numeric mean and is therefore reported as a numeric reference value while the QA status remains separate. QA VERIFIED and UNKNOWN are separate populations; QA VERIFIED does not assert final R05 eligibility. Sunlight contributes only when exactly one pinned slot exists and its stored row is found. A multi-slot sourceRef yields no sunlight aggregate and remains marked NOT_COMPUTED/PARTIAL. No additional quality or coverage thresholds are applied. Metric-set rows become immutable on confirmation; the header can transition only BUILDING→READY.

V16 adds `mountain_analysis_metric_sets` and `mountain_analysis_metric_segments`. The POST is transactionally idempotent per `(snapshot_id, aggregation_version)`, copies every snapshot member (including missing sources), verifies row count, then confirms the set. Foreign keys reject non-member segments; insert triggers allow detail inserts only while BUILDING and UPDATE/DELETE are rejected. GET summary/list/detail read only a READY set. A new algorithm version requires a new aggregation version.

## R05 purpose-specific segment rankings (2026-12-11)

`GET /api/admin/analysis-snapshots/{snapshotId}/rankings?cardKind=VEGETATION_ROUTE&limit=10&offset=0` returns a page of ranks computed only from the snapshot's READY V16 metric set. `cardKind` is one of `SNOW_INSPECTION`, `LOW_SOLAR_ROUTE`, `HIGH_SOLAR_ROUTE`, or `VEGETATION_ROUTE`; limit is 1–100. All candidates are ranked before pagination, so changing offset/limit does not change a segment's rank. Segment IDs remain strings. Equal numeric values receive competition ranks (1, 1, 3); exact numeric values are compared before presentation rounding and signed zero compares equal.

The response includes snapshot and aggregation IDs/versions, purpose policy version `purpose-indicator-v1`, target kind `SEGMENT`, status/reason, ranking basis/direction/unit, eligible/total/excluded/not-evaluated counts, per-reason counts and segment IDs for exclusions, and each candidate's rank/value/length/source evidence. Before a READY R04 set exists, `status=NOT_COMPUTED`, `notEvaluatedCount=totalCount`, and `excludedCount=0`; uncomputed members are not represented as evaluated exclusions. Vegetation ranks descending NDVI and includes only `quality_mask_status=VERIFIED`, `mean_status=verified`, and finite NDVI in [-1,1]. QA UNKNOWN and provisional means remain excluded with explicit reasons. Solar ranks ascending/descending `mean_sun_minutes / window_minutes` only when exactly one available slot is pinned in the snapshot and the value is within the pinned window. Solar results are `REFERENCE_ONLY` while D06/D10 remain unapproved; they describe that snapshot's exact window, not a season default or full-day result. Missing slots/values are excluded, never treated as zero.

Snow inspection returns `BLOCKED` for current snapshots because they have no confirmed snow event evidence; current R01 `source_unmapped` is unknown, not an assertion of no snowfall. D13's confirmation period remains unapproved, so no official snow candidate is emitted. R05 ranks segments only; the `*_ROUTE` card names do not mean validated trail routes. All responses set `compositeScore` to null. `GET /api/admin/analysis-snapshots/{snapshotId}` keeps the four card kinds and reports each card's status, eligible/total counts, rank basis, policy version, target kind, and top segment candidate when available.

The existing `/summary` remains the R04 descriptive full-population summary. Its `aggregationId` is the actual READY V16 metric-set UUID. Ranking requests do not create a metric set or read current source statistics. An uncomputed set returns `NOT_COMPUTED`; ranking data is materialized only by the existing explicit `POST .../{snapshotId}/metrics` operation.

## R06 dashboard consumption contract (2026-12-11)

The existing authenticated snapshot endpoints remain the dashboard source of truth. The dashboard creates a snapshot with `POST /api/admin/mountains/{mountainId}/analysis-snapshots`, reads that exact ID, checks `/summary`, explicitly posts `/metrics` only while the set is not READY, then reads summary, all snapshot-member pages (up to 1,000 per request), per-card ranking pages, and selected segment detail using the same snapshot ID. All summary/list/detail/ranking payloads are tied to the READY V16 `aggregationId`/`aggregationVersion`; no ranking or score is recomputed in the browser. The existing R05 rank pages carry the global rank, so pagination preserves competition ties and ranks.

The UI caches IDs by mountain and request context in browser `sessionStorage` for reuse within that tab session. The documented API has no snapshot search/list operation keyed by mountain, season, and analysis context, so a fresh tab cannot discover an older snapshot solely by mountain selection; it creates a snapshot through the supported POST and reuses the returned ID afterward. The request leaves season selection to the server's current-season policy by default. Optional date and start-hour conditions are sent only when the user selects them; no default solar day/window is inferred. D06/D07/D10/D13 remain unapproved.

`GET /api/mountains/{mountainId}/trails` adds a top-level `sourceVersion` to the GeoJSON FeatureCollection. It is the SHA-256 of the sorted `id|source_version|geometry_signature|length_m` rows, using the same calculation as snapshot `sourceRefs.trails.version`. Trail geometry and hash are read in one repeatable-read transaction. The dashboard only joins map ranking/detail state when this hash, segment count, and ID set all match the snapshot. The NDVI map uses only the asset matching the snapshot's pinned `sourceRefs.ndvi.assetId`; if it is no longer in the current published raster list, the raster layer is unavailable instead of switching to the latest asset.

The four ranking cards display backend status, eligible count, ranking basis, page results, exclusion reasons, and evidence. Candidate selection is segment-level, not route-level. `BLOCKED`, `REFERENCE_ONLY`, and official `READY` are distinct; the single-window solar reference result is never presented as a daily/seasonal total. The R04 reference weighted mean is labeled separately from R05 official cohort ranking and is not called directly comparable when cohort definitions differ. Map colors emphasize only the selected card's returned top ten and are explicitly described as relative rank, not safety or risk.


## #25 V17 스냅샷 구간 확정

구간 등록과 확정은 같은 생성 트랜잭션에서 완료한다. 확정된 스냅샷만 조회·집계·순위에 사용한다. 기존 스냅샷은 기록된 구간 수와 산 소속, READY 집계의 구간 ID 집합을 확인한 뒤 확정한다. 불일치가 있으면 Flyway 트랜잭션 전체가 중단된다. 오류에 표시된 ID를 기준으로 생성 당시 자료와 백업을 대조하고, 일관성이 확인된 백업을 사용하거나 복구 방안을 별도로 승인받는다. 스냅샷 ID, 집계 ID, API 응답 형식, 정책 버전은 유지한다.

R06 클라이언트는 최신 분석 요청과 자료 공개·복원 후 새 스냅샷을 요청한다. 동일 화면의 같은 요청 조건에서만 메모리에 있는 스냅샷을 재사용한다. 페이지 전체 건수와 요약의 구간 수가 일치해야 분석을 표시한다.
## R08 경로 비교 구현 계약

- `GET /api/admin/analysis-snapshots/{snapshotId}/routes`는 `groupId`, `departureAt`(ISO offset), `speedKmh`(양의 유한 수), `contextId`, `card`, `sort`를 선택적으로 받는다. `groupId` 생략 시 R07에서 명시 지정한 현재 기본 그룹만 조회한다. `card`는 `VEGETATION_ROUTE`, `LOW_SOLAR_ROUTE`, `HIGH_SOLAR_ROUTE` 중 하나다. 생략 시 세 카드 모두 반환한다. `sort=ASC|DESC`는 카드 선택 시 목록 표시 순서를 바꾸고 순위 방향에는 영향을 주지 않는다.
- `GET /api/admin/analysis-snapshots/{snapshotId}/routes/{routeId}`는 동일 시각·속도와 선택적 `groupId`, `contextId`, `routeVersion`을 받는다. 목록에서 받은 `contextId`를 넘겨 확정 집계 또는 경로 버전 변경을 409로 확인할 수 있다. 상세는 순서와 방향을 보존한 EPSG:4326 GeoJSON FeatureCollection 및 문자열 구간 ID를 제공한다.
- `context`에는 산·스냅샷·확정 집계 ID, 비교 그룹과 출·도착 노드, 원천 서명, KST 출발시각·모의일, 명시 속도, 출처 및 알고리즘 버전을 반환한다. 새 조건의 조회는 계산 결과나 스냅샷을 저장하지 않는다. 이미 확정된 R04 구간 집계의 내용을 변경하지 않는다. 이전 구간 순위·카드 URI의 의미는 유지된다.
- 경로별 `distanceM`, `ndvi.mean/validLengthM/validLengthRatio/unknownQualityLengthM/status`, `movementMinutes`, `sunlight.exposureMinutes/exposureRatio/knownMinutes/unknownMinutes/status/windows`, `meanSlopeDegrees`를 반환한다. 평균 경사 근거는 이번 계약에 없어 null이다. `knownMinutes`는 유효 슬롯에 덮인 통과시간이며, 확인된 잠재 노출은 `windows[].exposureMinutes`로 확인할 수 있다.
- 목록은 검수 완료·현재 topology 및 스냅샷 버전 일치 경로만 계산한다. 그룹/비교 대상이 없거나 STALE 및 스냅샷 불일치면 상태와 빈 분석 결과를 반환한다. RETIRED는 순위에서 제외한다. 상세에서 잘못된 그룹/경로는 404, RETIRED·DRAFT·STALE·버전 충돌은 409다. 각 카드의 `totalCount`, `eligibleCount`, `excludedCount`, `topCandidate`, `rankings`, `status`, `reason`을 제공한다. 적격 경로가 두 개 미만이면 순위와 후보를 생성하지 않는다.
- NDVI는 동일 확정 집계에서 QA와 평균이 모두 verified인 값만 길이 가중한다. 부분 확보는 참고값이다. 일조는 동일 run·terrain·원천 서명과 완전 공간 커버리지가 확인된 공개 1시간 슬롯만 사용한다. 슬롯 값은 확정 집계를 생성하는 시점에만 고정되며 기존 확정본에 슬롯을 추가하지 않는다. 슬롯 결측·오래된 확정본·모의일 불일치는 null로 처리하고, 자료가 완전한 수치 계산도 승인되지 않은 시간·품질 정책을 감안해 `REFERENCE_ONLY`로 표시한다. 기본 속도, 종합 점수, 위험 등급은 제공하지 않는다.

