# R12 — DSM·등산로 원천 변경 및 영향 구간 재분석 (기존 22)

P1 / Terra High / R01,R03,R07 / 기존 로드맵 22-source-refresh.md 후속

## 목적 및 필수 안전 조건

원천자료가 새 버전으로 들어와도 기존 공개 구간/분석/경로/현장점검 이력을 유지하고, 영향 분석 및 검수된 새 결과만 일관되게 활성화한다. 현재 `trail_segments`의 unique key에 source_version이 포함되고 기존 산별 조회가 active set을 구분하지 않을 수 있으므로 단순 INSERT 후 전 구간 합산이나 DELETE/UPDATE 기존 geometry로 해결하지 않는다. 활성화 전 구·신 버전 섞임 금지. 명세 실행 시 기존 22번 상세 문서를 함께 확인.

## 원천 버전 및 활성 집합

1. `source_files`, `mountain_trail_files`, `mountain_dsm_files`, `SourceIntake`, 기존 import-trails 스크립트를 조사. 파일 체크섬, 원천 식별자/버전, CRS, DBF encoding, DSM vertical datum/grid/extent·NoData, 실제 산 AOI 및 지평 탐색 범위를 검증. 동일 파일+설정+원천 버전 재등록은 idempotent; 같은 버전 다른 checksum은 충돌/명시 새 revision.
2. 제안 `mountain_source_revisions`(산, revision/UUID, 상태 STAGED/VALIDATED/ACTIVE/RETIRED, manifest/signature, 작성/검수/공개) + membership 관계 (`source_revision,segment_id`, DSM 파일 membership) 또는 기존 publication 구조 확장. 산별 active source pointer와 revision history. 초기 migration은 기존 산의 실제 공개 구간/DSM을 조사해 일관된 baseline 활성 집합을 backfill; 여러 버전이 섞인 경우 임의 최신 선택 금지, 별도 정리/승인. PK와 FK 보존.
3. 기존 `TrailRepository`, 관리자 inputs, Python segment_stats/sunlight 및 worker, `AnalysisPublication`의 구간 집합 검사, snapshot/route/점검을 모두 조사해 활성/지정 버전 조회로 바꾼다. 예전 revision을 조회할 때 해당 집합을 사용. 기존 `trail_segments`의 공간 도형은 불변 유지; 현장점검/과거 snapshot/route FK를 위해 old rows를 남긴다. 신규 분석이 staging 버전을 명시할 수 있도록 request와 source refs를 확장.
4. 구간 버전 매핑: 기존과 새 원천의 stable business key (`source_dataset,source_mountain_code,source_id,part_no`; source_version은 revision 비교에서 별도), 정규화 geometry hash 및 relevant attribute hash. ADDED, REMOVED, UNCHANGED, GEOMETRY_CHANGED, ATTR_CHANGED, AMBIGUOUS(SPLIT/MERGE 포함). 동일 key라도 geometry 변경이면 새 ID/분석, 방향 반전의 영향 검증. spatial overlap는 후보 매핑 근거일 뿐 자동 이력 이전 금지. 애매한 대응은 수동 검수; 삭제된 구간의 기존 기록 보존.

## 영향 범위와 재산출

- 등산로 변경: geometry/분석 buffer/지표 의존 속성 변경 시 기존 NDVI asset별 통계와 해당 시간/terrain의 일조 재분석. unchanged 결과 재사용은 geometry·source signature·asset/terrain/config/algorithm·분모/단위가 동일함을 증명하고 새 revision과의 참조를 명시할 때만. 구간 삭제는 새 활성 집합에서 제외, 과거 결과는 유지. 원천 단순 이름 변경은 점수/분석 영향이 없는지 실제 의존성을 확인.
- DSM 변경: 지형 경사/사면 방향 및 가림각/일조에 영향. 변경 타일 근처만으로 단정 금지. 기존 10km horizon/2° azimuth 등 실제 설정에서 영향을 받을 수 있는 픽셀 및 구간 buffer를 식별. 변경 DSM이 먼 가림 능선에 영향을 줄 수 있음. 범위 정확성을 증명 못하면 해당 산 전체 terrain cache 및 sunlight 재산출이 안전한 기본. DSM이 NDVI 자체를 계산하는지 의존성 확인; 일반적으로 geometry/asset 동일하면 NDVI 불필요 재계산, 임의 자동 전체 재산출 금지.
- 산 AOI 변경: 기존 STAC 후보 관계·NDVI clip 품질, DSM 범위, 경로 및 통계 커버리지 영향을 함께 분석. 새 버전에서 이전 AOI의 raster가 실제 커버리지를 충족하지 않으면 신규 자료 준비 필요.
- 영향 보고서: 산, old/new revision, 원천 checksum, added/removed/changed/unchanged/ambiguous 수와 ID, invalidated artifacts/windows/routes, 재사용 근거, 재분석 job request list. 동일 source+config 중복 job 방지. 대상 날짜/시즌은 현재 공개 슬롯·대표본과 승인된 운용 기간에서 산출, 무제한 과거 전체 계산 금지.
- staging job 결과 및 품질·coverage 검산 → 운영자 검수 → 활성 source pointer와 대응하는 공개 분석 pointer를 일관된 트랜잭션에서 전환(필요 시 기존 publication expectedRevision/lock 확장). 일부 결과 준비 안 된 경우 이전 공개 유지 또는 승인된 명시적 미산출 새 버전 전략 중 하나; 기본은 이전 유지. 새로운 source와 이전 분석 조합을 자동 노출 금지. 실패·동시 변경·restore 시 일관성. 파일은 참조되는 history/attempt에서 삭제 금지.
- 경로: 변경/삭제/ambiguous 구성원 포함 경로는 새 topology revision에 STALE/재검수, 이전 검수 경로 과거 참조 유지. 점검 계획/관측은 기존 ID를 보존, 명시적 이관/연결만. 스냅샷의 자료 refs로 과거 결과 재현.

## UI/API

기존 관리자 Sources/Jobs/Results 화면에 원천 비교·미리보기·영향 보고·재분석 요청·검수/활성화·복원 상태 연결. 사용자 입력 `expectedRevision`, 실제 source version refs 및 결과 준비 현황. 운영 데이터의 덮어쓰기/자동 활성화 금지. R13 scheduler는 이 안전한 준비/작업 계약만 호출.

## 검증 시나리오

- 격리 DB baseline 구간 3개에서 A unchanged, B geometry 변경, C removed, D added → 이전 활성 3개, staging 3개(A,B',D), B/C 과거 ID·점검 보존; 새 공개 후 3개만 조회, 5개 합산 금지. 이전 스냅샷/지도 복원 확인.
- 동일 파일/버전 재등록·version checksum 충돌, split/merge ambiguity, CRS/DSM datum/grid mismatch, DSM distant horizon 영향, 산 AOI 범위 변경. 변경 영향이 없는 산 불변.
- 재사용 결과 표본 대조(재계산 동일 입력), 서로 다른 source signature에 이전 통계 적용 거부, 실패/부분 준비/동시 expectedRevision 경쟁 후 기존 공개 유지, 승인 공개 및 원복(구간 집합·raster·sunlight·route 일관).
- 새 DB/기존 DB 업그레이드, 인덱스/실제 조회 SQL 및 Python/BE/FE 회귀. 관악산/북한산 실제 자료를 변경 테스트에 쓰려면 격리 복제본만 사용. 운영/공용 DB 데이터 삭제·변경 금지.

## 완료 기준

원천의 새 버전 준비→영향 보고→재분석→검수→일관된 활성화/복원 재현. 영향 추적 및 과거 ID/현장 기록/공개 데이터 보존. 실제 원천 변경 자료 없으면 합성 검증과 실자료 미검증 구분. R13에 idempotent request/상태/실패 경계 전달.

## Codex 프롬프트

```text
R12-source-refresh.md와 기존 22번 명세를 읽고 R12만 진행하세요. 현재 source_version·trail FK·publication/worker의 실제 계약을 확인하여 staging/활성 원천 집합·영향 구간 매핑·재분석·검수/공개를 구현합니다. 새 구간과 이전 구간이 함께 조회되지 않게 하고 과거 기록/스냅샷을 보존하세요. DSM 원거리 가림 영향이 불확실하면 산 전체 일조 재분석을 선택합니다. 실패/경합/복원·DB 업그레이드 테스트를 격리 환경에서 검증하고 종료하세요. 스케줄러는 R13에서만 진행합니다.
```

## 계절 대표본과 원천 버전

06의 target/source 계절연도 및 실제 asset refs를 보존한다. 새 원천 활성화 전 현재 사계절 대표 NDVI·공개 일조 모의일과 경로에 대한 영향 범위를 확인하며 과거 관측일 자체를 변경하지 않는다.
