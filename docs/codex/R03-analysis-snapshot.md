# R03 — 산별 분석 컨텍스트와 일관된 결과 스냅샷

P0 / Terra High / R01 / 신규 산별 환경 분석 이슈

## 목표

산 선택만으로 계절 대표 자료 분석 컨텍스트를 만들고, 같은 산의 모든 구간·카드·상세가 동일한 원천 및 공개 버전을 사용하도록 한다. 사용자에게 목적 선택을 요구하지 않는다. R04가 실제 지표 집계를 채우기 위한 기반.

## 현재 재사용

`MountainService`, `TrailRepository`, `RasterRepository`, `NdviRepository`, `SunlightRepository`, `WeatherService` 및 `HikeContextService`의 검증 규칙. `active_segment_ndvi`, `active_segment_sunlight`, `analysis_publications/history`, `mountain_raster_assets.published`. 구간별 context API를 N번 호출하거나 외부 기상/STAC를 집계 요청에서 호출하지 않는다.

## 설계/작업

1. `04-data-api-contract.md`의 시간/요청 계약을 구현 전 확정한다. 06의 referenceDate/asOf(기본 KST 오늘/현재), target season/year, 별도 simulationDate/time window 계약. 산만 선택한 빈 요청 허용. 대표 모의일/시간창은 승인·공개 설정이 있을 때만 자동 사용, 없으면 null/미산출. 명시적 고급 모의일·시간창 검증. FE는 실제 적용값을 응답으로 확인.
2. 산의 전체 등록 구간 집합과 식별자·길이·geometry signature를 읽는다. 기존 원천 active version이 없으므로 동일 구간 원천 버전을 명시적으로 고정. 구·신 버전 섞임 또는 산 원천 변경 경쟁이 있으면 snapshot 생성을 거부/품질 상태 표시; R12 전 위험 원천 전환 차단.
3. 공개 NDVI 선택: assetId 명시 시 산 연결·published·활성 revision·관측일 검증. 자동 선택은 06의 현재 계절 대표 공개본 및 기존 같은 계절 과거 공개본을 실제 출처 기준으로 선택한다. 여러 본 경쟁 시 공개 scope/정책에 따라 결정하고 임의 최신 선택 금지. R11 전 외부 과거 탐색은 하지 않고 등록된 공개본만 사용; 적합 본 없으면 미확보. 목표/실제 계절연도, 관측일, ageDays, fallback/tier(기존 기록 없으면 LEGACY_UNKNOWN), 품질 및 공개 revision 반환. 실제 관측연도를 현재로 덮어쓰지 않음.
4. 일조: 독립적인 대표 모의일 및 승인 시간창(없으면 미산출)에 필요한 exact hour slots와 각 활성 analysisId/terrainVersion/trailSignature를 조회. R04까지 실제 집계를 만들지 않되 슬롯 목록/누락/원천 차이 표기. 기상은 NDVI 관측일이나 일조 모의일과 독립적으로 최신 산 관측/예보 기준 시각을 `WeatherService`의 기존 규칙으로 조회. asOf/유효시각·예보 발행시각 제한; 명시 과거 기상 모드는 실제 해당 시각으로 구분. 기상 상태를 모든 구간의 관측값이라고 표시하지 않음.
5. 제안 테이블 `mountain_analysis_snapshots`, `mountain_analysis_segments`의 실제 사용 컬럼과 저장/보존 방식을 결정. R04와 일관된 트랜잭션을 위해 이 단계에서 schema 및 최소 메타 row/구간 참조를 구현. 불변 결과, 원천 refs/정규화 hash, 저장 폭증 방지 및 참조된 snapshot 보존. 잘못된 고정 ID/무한 재사용 금지.
6. `POST /api/admin/mountains/{id}/analysis-snapshots`, `GET /api/admin/analysis-snapshots/{id}` 및 DTO/repository/service. 기존 계층 규칙 유지. 동일 요청 중복 및 경쟁 시 일관성. snapshot 생성은 조회 집계(저장 포함)이며 계산 job 실행/원천 수집을 하지 않는다.
7. 미확보 카드 4종 상태와 기본 강조의 계약을 먼저 고정. 정책 미승인 및 route 미등록 원인. 이 단계에서 점수/경로/점검 계획을 구현하지 않는다.

## 검산/테스트

- 2026-12-09, 2027-01-01, 2027-02-28 모두 winter 2027; 2027-03-01 spring 2027. KST 자정이 UTC 날짜와 다름.
- 예시 KST 09–16 → 420분, 정확한 7개 1시간 슬롯. 경계 슬롯 누락은 `PARTIAL`이며 0으로 대체 금지.
- referenceDate/asOf 이후 관측 NDVI 및 asOf 이후 예보 발행본 제외. 과거 동일 계절 공개본 선택과 실제 sourceSeasonYear/ageDays 보존, 해당 계절 없음/QA 미확인/공개본 없는 경우 reason. 산만 선택한 요청에서 날짜·시간 요구하지 않으며 일조 설정 없음은 null.
- 잘못된 산, 다른 산 asset, 미인증, 세션/CSRF 거부. 등록 산에 구간 0건이면 빈 정상 상태.
- 공개 revision 동시 변경 중 스냅샷의 메타와 참조가 일관. 새로운 조회만 새 버전 사용, 이전 snapshot 결과 보존.
- DB 신규/업그레이드, API 정상/빈/오류, 291/523 참고 실제 산에서 시간/쿼리 수 측정. 운영 DB 미접속.

## 완료 기준

정확한 기준 시간·계절·모집단·공개 원천 참조를 가진 snapshot 조회가 가능하고 테스트로 재현됨. R04에 넘길 DTO/schema 및 slot refs, 품질 상태 문서화. 실제 지표 집계와 랭킹은 R04/R05.

## Codex 프롬프트

```text
R03-analysis-snapshot.md, 04-data-api-contract.md의 컨텍스트/스냅샷 절, 06-seasonal-source-policy.md 및 승인된 결정만 확인하고 R03만 진행하세요. 기존 산·공개 NDVI·일조·기상 계약을 재사용하여 동일 분석 snapshot에서 사용할 원천 버전과 모집단 및 독립 시간 기준을 고정합니다. 산 선택만으로 조회하고 과거 동일 계절 공개본의 실제 관측연도를 유지하며, 외부 fallback 탐색은 R11에서 구현합니다. 외부 HTTP나 구간별 N+1 조회를 만들지 말고 DB migration 및 인증/시간/버전/결측 테스트를 검증하세요. 점수, 경로, UI 개편은 아직 진행하지 않습니다. 계약과 검증 결과를 progress.md에 기록하고 종료하세요.
```
