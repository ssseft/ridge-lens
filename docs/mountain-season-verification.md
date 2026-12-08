# 11–12 · 북한산과 사계절 NDVI 검증

## 11 · 북한산 등산로와 DSM

[산림청 공개 등산로](https://www.forest.go.kr/kfsweb/kfi/kfs/trail/trailInformation.do?pblicDataId=PBD0000041&tabs=3&mn=NKFS_06_08_02&searchCnd=0&searchWrd=%EB%B6%81%ED%95%9C%EC%82%B0)에서 북한산과 북한산_백운대 SHP 두 건을 받았다. 원천 기준일은 2016-12-31이다. 선형 도형만 적재하고 상세·안전 지점 레이어는 제외했다. DBF를 CP949로 읽고 `.prj`의 `PCS_ITRF2000_TM`에서 EPSG:4326으로 변환했다.

| SHP 산 코드 | 원천 선형 | 선형 분할 후 | SHA-256 |
| --- | ---: | ---: | --- |
| 113050202 북한산_백운대 | 296 | 312 | `c5666a57de38c3c3b614519bff45c31b21d17083cb8ff1725a9dfbe860e904eb` |
| 114100801 북한산 | 211 | 211 | `97c965021a559867813c454f25a44ec8f2f91542177bd317568a0f9a31ad835d` |

dry-run 예상 신규 523개, 실제 신규 523개, 재적재 신규 0개였다. 로컬 DB에서 북한산 구간 ID는 `292`–`814`로 유지됐고 관악산의 작업 전후 GeoJSON SHA-256은 일치했다. 북한산의 최단 선형 0.08m는 원천 MultiLineString 분할에서 나온 부분이며 별도의 길이 컷오프를 적용하지 않았다.

새 산은 `mountains`에 서비스 ID와 대표 좌표를 등록하고 산별 manifest로 적재한다. 이 검증에서는 `bukhansan`의 대표 좌표로 경도 126.977°, 위도 37.659°를 사용했다. 원천 ZIP은 `data/trails/bukhansan/`에 둔다.

```powershell
python -X utf8 scripts/import-trails/import_trails.py --manifest scripts/import-trails/bukhansan.json --input-dir data/trails/bukhansan --dry-run
python -X utf8 scripts/import-trails/import_trails.py --manifest scripts/import-trails/bukhansan.json --input-dir data/trails/bukhansan
curl.exe -fsS http://localhost:5173/api/mountains/bukhansan/trails -o data/verification/11-12-source/bukhansan-trails.geojson
```

`data/verification/11-12-source/`에는 원천별 적재 기록과 API 스냅샷을 저장했다. 관악산에서 사용한 Copernicus GLO-30 타일 두 장을 재사용했다. EPSG:32652, 30m 격자, 등산로 버퍼 30m, 가림 탐색 10km에서 서비스 픽셀 11,362/11,362개와 가림 탐색 픽셀 751,065/751,065개가 유효했다. `bukhansan-grid/grid.json`에 AOI의 범위와 원천 체크섬이 있다.

```powershell
$run = 'data/verification/11-12-source'
python -m analysis.terrain_input --mountain-id bukhansan --trails "$run/bukhansan-trails.geojson" --tiles data/verification/gwanaksan-complete-tiles.json --crs EPSG:32652 --out "$run/bukhansan-grid"
python -m analysis.terrain --grid-manifest "$run/bukhansan-grid/grid.json" --out "$run/bukhansan-terrain"
$terrain = (Resolve-Path "$run/bukhansan-terrain/*/terrain.json").Path
python -m analysis.sunlight --terrain-manifest $terrain --start 2026-01-08T09:00:00+09:00 --end 2026-01-08T10:00:00+09:00 --out "$run/bukhansan-sun"
$sun = (Resolve-Path "$run/bukhansan-sun/*/sunlight.json").Path
python -m analysis.segment_sunlight --sunlight-manifest $sun --trails "$run/bukhansan-trails.geojson" --out "$run/bukhansan-sun-segments" --store
```

북한산 일조 API에서 09:00–10:00 한국시간 분석으로 구간 523개를 반환했다. 구간 `292`의 6개 유효 셀은 각각 15, 25, 0, 0, 0, 0분이었다. 래스터 검산 평균과 API 평균이 6.6666666667분, 커버리지가 100%로 일치했다. 같은 시간대 관악산도 기존 분석으로 구간 291개를 반환했다. 브라우저에서 시간대를 고정하고 두 산을 전환해 지도에 각 분석 ID가 표시되는 것을 확인했다.

- 북한산 지형 버전 `22809e937fb3ef8eda06b0ca638b23e38c65db80f2575b007c10c31c85e74659`
- 북한산 일조 분석 ID `c8302dc392d5de941f6572468f8afb51ac95e9df40e03d287df19b20eebe7ac3`
- 관악산 일조 분석 ID `6e4c0f7727263affec904f1128641046063d6c1a7360d80f425e2d144df15b10`

## 12 · Sentinel-2 후보와 계절 선택

[Earth Search Sentinel-2 Collection 1 L2A](https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md)에서 타일 `T52SCG`의 B04·B08·SCL 자산을 확인했다. 계절마다 두 장씩 예비 검수했다. 아래 비율의 분모는 산별 예비 경계 상자에 포함된 SCL 20m 픽셀이다. 실제 구간 품질은 등록 후 30m 구간 버퍼의 대상 픽셀을 분모로 계산했다.

| 계절 | 후보 ID | 타일 구름량 | 관악산 SCL 통과 | 북한산 SCL 통과 |
| --- | --- | ---: | ---: | ---: |
| 봄 | `S2B_T52SCG_20250426T021532_L2A` | 0.01% | 98.96% | 99.35% |
| 여름 | `S2A_T52SCG_20250622T022128_L2A` | 0.79% | 99.84% | 99.87% |
| 가을 | `S2C_T52SCG_20251028T022504_L2A` | 1.07% | 99.73% | 99.41% |
| 겨울 | `S2B_T52SCG_20260220T021905_L2A` | 0.76% | 99.00% | 98.35% |

NDVI는 B04/B08에 제품 스케일 0.0001과 오프셋 -0.1을 한 번 적용하고 SCL을 최근접 보간으로 10m 격자에 맞춰 계산했다. SCL의 식생·비식생·수역(4·5·6)과 유효 반사율만 남겼다. 봄·가을 COG는 두 산에 공유하고 여름·겨울 신규 COG는 북한산에 연결했다. 처리 범위 밖과 QA 탈락 픽셀은 NoData다. 관악산 여름·겨울 상세에는 기존 관측을 사용한다. 후보와 검수 수치는 `data/verification/11-12-source/candidate-review.json`에 있다. 북한산 여름·겨울의 원본 자산 멀티해시는 `bukhansan-summer-product.json`, `bukhansan-winter-product.json`에 기록했다.

기본 대표 계절은 봄 3–5월, 여름 6–8월, 가을 9–11월, 겨울 12–2월이다. 12월은 겨울이 끝나는 해로 분류한다. 예를 들어 2025년 12월과 2026년 1월의 기본 대표 계절은 `2026년 겨울`이다. `observedOn`은 실제 촬영일이고, 대표 계절은 등록 manifest의 `season`·`season_year`로 지정할 수 있다. 사용자에게 표시할 출처는 `source_label`에 기록한다. 영상 식별과 구간 상세 조회는 기존 `assetId`를 사용한다.

기존 CLI에서 `ndvi_audit --season … --season-year … --source-label …`로 manifest를 생성하고, `register_raster`가 반환한 UUID로 `segment_stats --mountain-id … --asset-id … --activate`를 실행한다. 이미 QA를 적용한 TIFF에서 `nNumeric`은 전달 파일의 수치가 있는 픽셀 수이므로 `nValid`와 같다. 원본 보정 전 픽셀 수는 구간 통계에 담지 않는다. 마스크가 미확인된 기존 파일은 잠정 평균을 표시한다.

### 동일 구간 비교

관악산 구간 `1`에서 사계절을 바꾸는 동안 지도 레이어와 상세 패널의 `assetId`가 일치했고 구간 선택이 유지됐다. 북한산으로 전환하면 관악산 구간 선택이 해제됐다. 북한산 겨울 영상을 등록하기 전에는 겨울이 `미등록`으로 표시되고 지도 영상과 구간 NDVI가 사라지는 것을 확인했다.

| 계절 | 촬영일 | `assetId` | 평균 NDVI | 구간 QA 통과율 |
| --- | --- | --- | ---: | ---: |
| 봄 | 2025-04-26 | `586fb431-a2aa-3c65-a25c-58c00f0efd28` | 0.69016526 | 100% |
| 여름 | 2025-07-10 | `c7789a00-8524-351f-a93a-015a341ae470` | 0.77298087 | 미확인 |
| 가을 | 2025-10-28 | `13882e0c-6437-3327-8bfc-e9ab5be942a0` | 0.68559561 | 100% |
| 겨울 | 2026-01-08 | `42b5f248-7977-309e-8e4d-4e2ae15eb84a` | 0.51662695 | 미확인 |

원본 B04/B08/SCL에서 독립 계산한 봄·가을 평균은 관악산 구간 `1`에서 각각 0.69016523과 0.68559558, 북한산 구간 `292`에서 각각 0.61838363과 0.69680951이었다. 네 표본 모두 API와 절대 오차 `1e-6` 이내였으며, QA 통과 픽셀 수는 관악산 524/524개와 북한산 60/60개였다. 보고 파일은 `sample-ndvi-verification.json`이고 브라우저 확인 화면은 `four-seasons-browser.png`다.

두 신규 영상 각각 관악산 291개·북한산 523개의 구간 통계를 저장했다. 같은 파일을 다시 등록하고 통계를 재계산했을 때 영상 4개, 산–영상 연결 6개, 통계 2,210개, 활성 분석 6개가 유지됐다. 마이그레이션 V9는 기존 V8 DB와 빈 PostGIS DB 모두에서 검증했다. 잘못된 대표 연도는 HTTP 400, 다른 산의 구간 조회는 HTTP 404였다.

### 북한산 여름·겨울 추가

두 후보 모두 기존 `ndvi_audit` → `register_raster` → `segment_stats --activate` 경로로 등록했다. 북한산 등산로 선형 523개가 두 영상 범위에 모두 포함됐고 각 영상에 구간 통계 523행을 저장했다. 여름은 523개, 겨울은 522개 구간에 평균이 있다. 겨울 구간 `527`은 버퍼 대상 72픽셀 모두 수치가 없어 평균이 `null`이다. 북한산 관측을 추가하기 전후의 관악산 관측 목록 응답은 동일했다.

| 계절 | 촬영일 | `assetId` | 북한산 구간 `292`의 평균 NDVI | QA 통과 |
| --- | --- | --- | ---: | ---: |
| 봄 | 2025-04-26 | `586fb431-a2aa-3c65-a25c-58c00f0efd28` | 0.61838365 | 60/60 |
| 여름 | 2025-06-22 | `7b90d107-fc94-3319-9d03-8d1422267d7a` | 0.74092928 | 60/60 |
| 가을 | 2025-10-28 | `13882e0c-6437-3327-8bfc-e9ab5be942a0` | 0.69680954 | 60/60 |
| 겨울 | 2026-02-20 | `1f7e8b66-b21f-3920-8f22-a57389181d3e` | 0.23458856 | 60/60 |

구간 `292`의 네 계절 평균은 Sentinel-2 원본 픽셀에서 독립 계산한 값과 절대 오차 `1e-6` 이내로 일치했다. 브라우저에서는 북한산 구간 `478`을 선택하고 사계절을 전환했다. 모든 계절에서 상세 요청 구간 ID가 `478`로 유지됐고 지도와 상세 패널의 영상 ID가 일치했다. 로그와 스크린샷은 `bukhansan-four-seasons-browser.txt`, `bukhansan-four-seasons.png`에 있다.

## 20–21 · 이후 자동 수집과 연결

- [20번](codex/20-stac-search.md)은 산별 AOI와 목표 기간으로 STAC 후보를 검색한다. `provider + collection + item ID`로 중복을 제거하고, 페이지네이션과 과거 기간 재탐색을 처리한다. 장면 전체 구름량은 사전 필터로 사용한다.
- [21번](codex/21-ndvi-refresh.md)은 산별 SCL 유효 비율과 대표성을 기준으로 후보를 비교한다. 03번 영상 등록, 05번 구간 통계, 19번 검수·공개 경로를 사용한다. 새 자료의 품질이 부족하거나 다운로드가 중단되면 기존 공개 관측을 유지한다.
- 이번 검수는 일회성 STAC 조회와 로컬 처리로 진행했다. 반복 검색, 자동 채택과 공개, 스케줄 실행의 구현은 후속 업무에 해당한다.
