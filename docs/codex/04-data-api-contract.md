# 모니터링 데이터·API 계약 (설계 초안)

이 문서의 이름/URI/필드는 제안이다. R10에서 실제 기존 계약을 확인해 재사용을 우선한다. 기존 공개 읽기·admin 인증/CSRF·404/409 규칙을 훼손하지 않는다. 기존 스냅샷/metric/경로 불변성 제약을 유지한다. 승인되지 않은 DB 이름/마이그레이션 번호를 고정하지 않는다.

## 1. 식별·시각·품질 공통

- mountainId 문자열, segmentId bigint 문자열(브라우저 Number 금지), geometry GeoJSON lon/lat EPSG:4326. 실제 길이는 geography 또는 기존 검증된 length_m. sourceVersion/trailSignature, assetId/revision/algorithm/config, terrainVersion, analysisId 및 snapshot/metric 결과 ID를 정확히 고정한다.
- NDVI: selectedSeasonYear/season, 실제 sourceSeasonYear/observedAt, publicationRevision, QA/coverage. 명시 선택에 다른 연도 무표시 대체 금지. 겨울 12월 다음 해 규칙.
- 일조: simulationDate ISO local date KST, daylightMinutes(기존 샘플 정의), dailySunMinutes, exposureFraction(분모>0), analysis/version/config/coverage/status; 하루 범위 [00:00,다음날 00:00). 슬롯과 일일 identity를 구분.
- 기상: observedAt/issuedAt/validAt/fetchedAt, station/grid, provider, sample kind, metric/units/accumulationWindow, freshness/status. 분석 날짜와 독립. 관측·예보 혼합 금지. 같은 발표본 일관성.
- 상태는 기존 enum을 우선 재사용: READY/PARTIAL/UNAVAILABLE, QA VERIFIED/UNKNOWN, REFERENCE_ONLY 등 실제 값의 의미를 확인. 유효 0≠null, QA 미확인≠미확보, 실패≠후보 없음. 결측 이유 반환. 수치 표시 정책과 정식 통계 적격은 독립.

## 2. 읽기 흐름 및 제안 endpoint

| 기능 | 우선 재사용 또는 제안 |
|---|---|
| 산 목록/선형 | 기존 `/api/mountains`, 실제 TrailController API |
| 자료 목록 | 기존 raster/publication 조회에 연도·계절/일일 공개 날짜 필터 또는 최소 신규 읽기 계약 |
| 모니터링 컨텍스트 | 기존 산별 snapshot/segment metric 조회 재사용 또는 모니터링용 별도 읽기 projection. 날짜 중심 일일 계약을 legacy 경로 시간창 계약과 혼용하지 않음 |
| 일일 일조 | 기존 exact day window가 호환되면 재사용, 아니면 `/api/admin/mountains/{mountainId}/daily-sunlight?date=YYYY-MM-DD` 제안 |
| 범위 분석 | 기존 snapshot/metric에서 산/segment 직접 조회, 다각형은 `POST /api/admin/monitoring/{contextId}/selection` 제안(읽기 전용 계산, 큰 GeoJSON body, CSRF 유지) |
| 래스터 | 기존 COG asset content/Range 및 등록 metadata; 일일 일조 raster 조회에 동일 analysisId/published revision 필요 |
| 최신 날씨 | 기존 weather read 계약 재사용, 없으면 `/api/admin/mountains/{mountainId}/weather/latest` 제안 |
| 영상 | 보유·캐시 읽기 GET, 외부 검색·후보 저장은 관리자 POST. R16 계약과 기존 작업 상태 참조 |
| 운영 | 기존 admin files/inputs/jobs/attempts/review/publication/history/restore 및 inspection API |

위 URI는 실제 존재를 주장하지 않는다. 쿼리 한 번에 구간 지표를 batch 제공하고 N+1 요청 금지. 읽기에서 외부 수집/Python 계산/공개 변경 금지. 공개된 결과로만 반환하거나 참고 상태 표시. contextId 및 산/version/조건 검증, 409 한 흐름당 자동 복구 1회 및 수동 재조회, 이전 성공·오류 응답 차단.

## 3. 지표와 선택 범위

- 산 전체 및 AOI 제안(M11 승인 필요): L=Σ 전체 선택 구간 길이, Lv=Σ 유효 구간 길이, 평균=Σ(value×length)/Lv, validLengthRatio=Lv/L, 값 없는 경우 null. 단일 구간은 해당 원본 값. 중복 구간 ID 제거. QA UNKNOWN 참고 평균을 공식 평균에 혼합하지 않는다. 분포도 동일 길이 모집단/단위, 결측 별도.
- AOI 교차 전체 구간 정책이면 전체 구간 길이를 합산하며 AOI 내부 길이/면적 평균이라고 표현 금지. 선택 영역 polygon validity, SRID/좌표/산 경계, size/vertex/area cap, 공간 인덱스 사용, 교차만으로 새 원천/경로 저장 금지. 경계 접점 포함/제외는 승인 필요. 교차 구간이 없으면 정상 빈 결과. 실제 clipped raster 정책으로 전환 시 별도 산식·검산 필요.
- 일일 일조는 지형 모의의 잠재 직사 일조(구름/기온/실측과 다름), 유효한 밤 0 포함. 동일 일광 샘플 기준의 낮 길이 분모 사용. 누락/공간 지지집합 불일치 시 전체 평균/비율 null 또는 참고 상태, knownMinutes를 전체처럼 표시 금지. 저장된 일일 산출물과 구간 결과 동일 ID/terrain/trail/config. 일일 일조 비율은 0~1, 분자는 0~daylightMinutes.

## 4. 버전·공개·저장

R03~R09의 봉인 snapshot, READY metric set, 검수 경로를 UPDATE/DELETE/TRUNCATE로 변경하지 않는다. 기존 공개 활성 포인터와 expectedRevision/감사 기록 사용. 새 일일 결과가 준비·검수되기 전 이전 공개본 유지. 파일 checksum/path/CRS/NoData 검증 및 파일+DB 원자적 공개 경계(실패 시 안전한 복구) 필요. 같은 날/원천/알고리즘/설정 재요청 idempotent, 새 결과는 새 revision. 일일과 시간대별 결과를 섞거나 기존 시간대별 API 의미 변경 금지. 과거 점검/경로 조회 유지. 적용된 Flyway SQL 수정 금지, 실제 최대 버전 뒤 신규 migration만.

## 5. 응답 예시 (형식 설명, 구현 확정/운영값 아님)

```json
{
  "mountainId": "example", "contextId": "example-context",
  "trailSignature": "example-signature", "scope": "AOI_INTERSECTING_FULL_SEGMENTS",
  "ndvi": {"observedOn": "2026-01-08", "assetId": "example", "revision": 1, "status": "REFERENCE_ONLY"},
  "sunlight": {"simulationDate": "2026-01-08", "analysisId": "example", "daylightMinutes": 575, "status": "UNAVAILABLE", "meanMinutes": null},
  "selection": {"segmentIds": ["123"], "totalLengthM": 100, "validLengthM": 0, "mean": null},
  "qualityReasons": ["daily_result_unavailable"]
}
```

필드명은 R10 이후 실제 구현에 맞춘다. 모니터링 컨텍스트의 sourceRefs와 구간/범위/래스터는 동일한 공개 revision과 구간 집합을 공유한다. 독립 시각의 다른 지표를 함께 표시하면 각각의 실제 기준을 반환한다.

## R14 구현 계약 (2026-12-16)

### 자료 선택 목록

`GET /api/admin/mountains/{mountainId}/monitoring-sources`는 관리자 세션 인증이 필요한 읽기 전용 요청이다. 응답은 `mountainId`, KST 기준 `{defaultSeason: {season, seasonYear}}`, `defaultNdviAssetId`, `suggestedSunlightDate`, `ndviSources[]`, `sunlightDates[]`다. 계절 기본 후보는 현재 공개된 실제 season/year와 정확히 일치할 때에만 설정하고, 일조 후보는 실제 `PUBLISHED` 날짜 중 가장 최근 값이다.

각 NDVI 원천은 `assetId`, source `season`/`seasonYear`, `observedOn`, `sourceVersion`, `sha256`, `qualityStatus`, `publicationStatus`, `publicationRevision`, `analysisId`(DB의 검수 작업 UUID), `algorithmVersion`, `configHash`, 전체/verified/unknown 통계 건수 및 STAC 출처를 가진다. `rasterUrl`은 현재 검수된 공개본에만 제공한다. 공개 상태는 `PUBLISHED`, `LEGACY`, `VERSION_MISMATCH`, `UNREVIEWED`, `REVIEWED_NOT_PUBLISHED`, `PROCESSING`, `FAILED`, `REGISTERED` 중 실제 DB 상태로 구분한다.

### 명시 NDVI 선택과 공간 통계

R13 `POST /api/admin/mountains/{mountainId}/environment-selection`의 요청에 `ndviAssetId`, `ndviSeason`, `ndviSeasonYear`, `simulationDate`, `contextId`를 사용한다. season/year는 함께 전달하고 선택 source의 저장된 season/year와 일치해야 한다. 불일치는 `ndviSourceStatus=SEASON_MISMATCH`, null NDVI 통계를 반환한다. 부재한 season 자료는 `UNAVAILABLE`이며 자동 과거자료 선택을 하지 않는다. 원천 구간 ID는 R13과 같고 NDVI 통계는 공개 revision의 활성 algorithm/config에 고정한다. publication, algorithm/config, asset/checksum 또는 trail 변경으로 context가 바뀌면 이전 `contextId` 요청은 409다.

### 날짜별 일조

R11/R12의 날짜 목록·상세·COG endpoint를 그대로 사용한다. `simulationDate`는 KST 달력 날짜이며 exact date만 조회한다. 미확보 또는 미공개는 `UNAVAILABLE`/실제 공개 상태와 null 지표로 유지한다. `suggestedSunlightDate`는 기본 후보일 뿐 현재 관측 시각을 뜻하지 않는다.

### 최신 저장 기상

`GET /api/admin/mountains/{mountainId}/weather/latest`는 `provider`, `status`, `freshnessStatus`, `asOf`, 매핑된 대표 `station`, 최신 관측 시각과 경과 분, `lastCollection`, `supportedElements`, 요소별 `elements[]`를 반환한다. 최상위 `status`는 `NOT_MAPPED`, `NOT_AVAILABLE`, `COLLECTION_FAILED`, `NO_VALID_VALUES`, `PARTIAL`, `AVAILABLE`을 사용한다. 최상위 `freshnessStatus`는 평가된 요소 상태가 동일하면 `LATEST` 또는 `STALE`, 혼재하면 `MIXED`, 평가 가능한 관측 시각이 없으면 `UNASSESSED`다. 현재 supported elements는 `temperature`, `rain`, `fresh_snow`, `snow_depth`다. 각 요소는 값/단위, source sample status, `observedAt`, `fetchedAt`, 누적 분 및 누적 시작, 경과 분, `freshnessStatus`, 원천 범위 문구를 포함한다. 최신 저장 observation만 사용하며 forecast, NDVI observedOn 및 sunlight simulationDate와 독립적이다. 없는 요소는 null 및 `NO_SAMPLE`; 수집 오류는 가장 최근 attempt로 구분한다.

M13/M14와 M16은 2026-12-16 사용자 승인을 받았다. 요소별 `observedAt` 경과가 180분 이하면 `LATEST`, 초과이면 `STALE`이다. 오래된 표본도 관측 시각·경과 분과 함께 반환한다. 누락/미래 관측 시각은 `UNASSESSED`; 수집 실패·자료 미확보는 별도 상태다. 180분은 `WeatherFreshnessPolicy.MAX_AGE_MINUTES` 단일 상수이며 운영 수집 주기가 확정되면 재검토한다. DB migration/환경변수 추가는 없다.

## R16 위성영상 관리 및 M18

- `GET /api/mountains/{mountainId}/stac-items?start=2025-03-01&end=2025-05-31&limit=10&offset=0`은 해당 산에 연결된 Earth Search 설정 컬렉션의 저장본만 반환한다. 외부 요청 및 쓰기가 제거됐다. 기존 `{mountain_id,collection,total,limit,offset,items}` 형태와 원본 STAC item을 유지한다. limit 기본 20, 1~100. offset 기본 0 이상.
- `POST /api/admin/mountains/{mountainId}/stac-items?start=2025-03-01&end=2025-05-31`은 세션과 `X-RidgeLens-CSRF`가 필요하다. 기존 등록 AOI로 검색하고 교차하는 후보를 건별로 저장한다. 두 경로 모두 KST 날짜 양끝 포함 1~366일, 내부는 다음 날 00시 미만. 선택 사항 `maxCloud`는 0~100 정수(%)이며 지정 시 구름량 미확인 장면은 제외한다. 장면 단위 조건이며 AOI 유효 픽셀 검수 기준과 구분한다.
- 401 세션, 403 CSRF, 400 기간·조건 또는 POST의 AOI 누락, 404 산 없음, 409 같은 인스턴스에서 같은 산 검색 중. 공급자 응답은 HTTP 200 본문 `{status,reason,pages,items}`로 판별한다. COMPLETE의 빈 배열만 정상 0건이다. PARTIAL은 일부 저장, FAILED는 성공 항목 없이 중단. 정상 reason은 빈 문자열이고 실패 시 HTTP_403, HTTP_429, TIMEOUT, NETWORK, CURSOR, LIMIT, INVALID, SAVE, INTERRUPTED 등을 반환한다. pages는 읽은 정상 페이지 수다. 요약 item은 id, collection, bbox(WGS84), properties의 datetime·platform·eo:cloud_cover 및 제공된 red/nir/scl/thumbnail/rendered_preview 링크만 포함한다.
- 원천은 provider/collection/item_id, 산 연결은 mountain_id와 같은 키 조합을 사용한다. 후보 저장은 밴드 다운로드와 구분한다. NDVI 등록은 기존 multipart `POST /api/raster-assets`, 작업은 `POST /api/admin/jobs`에 kind=NDVI, mountainId, assetId를 전달한다. 기존 작업 조회와 실패·취소 재시도를 재사용하며 검수 및 공개는 별도다.
- 보유 현황은 monitoring-sources의 실제 seasonYear/season을 사용한다. 지도는 PUBLISHED이면서 유효한 공개 참조 및 rasterUrl이 있는 항목만 연결한다. 선택한 산, assetId, 연도·계절, sourceVersion, sha256, analysisId, publicationRevision을 재확인하며 유효하지 않으면 다시 선택하도록 안내한다.
