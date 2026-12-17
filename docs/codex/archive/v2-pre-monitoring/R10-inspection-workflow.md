# R10 — 분석 후보에서 현장점검 계획·관측·조치까지 연계

P0 / Terra High / R06 (경로 대상 R09) / 신규 점검 연계 이슈

## 목적

관리자가 산별 분석 결과를 근거로 점검 대상을 선택한 후 실제 현장 결과와 조치 이력까지 추적한다. 기존 `trail_inspections`, `inspection_revisions`, `InspectionController`, FE `InspectionEditor/Inspections`를 재사용한다. 분석 결과를 자동으로 실제 관측으로 등록하거나 기존 관측을 수정하지 않는다.

## 업무 흐름

1. 후보 카드/구간 상세에서 `점검 대상 추가` 클릭. snapshotId, segmentId, card, rankBasis, 지표/정책/자료 시각 및 근거를 저장. 클라이언트가 제출한 score/rank를 신뢰하지 않고 서버 snapshot에서 재확인. 실제 구간 ID/산/버전 검증.
2. 점검 계획: 예정일, 담당자 또는 미지정, 사유/메모, 상태, 생성자/시각. 등록 후 현재 공개 분석이 바뀌더라도 계획의 최초 판단 근거는 보존. 최신 snapshot 조회는 별도. 같은 산/대상 중복 계획 규칙 D23 승인. 권장: 동일 대상·활성 계획 중복 시 기존 계획 안내, 필요 시 명시적으로 별도 계획. 동시 등록 unique/트랜잭션으로 방지.
3. 작업 상태 제안 `PLANNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`. `PLANNED→IN_PROGRESS/CANCELLED`, `IN_PROGRESS→COMPLETED/CANCELLED`, 완료 후 변경은 정정/새 계획으로 관리. 취소 이유 기록. 실제 점검 기록이 연결되지 않으면 COMPLETED 금지(승인 정책에 따라 검수 필요 여부 정의). 필드 상태와 조치 상태는 독립.
4. 현장 관측: 기존 검사 등록/정정/검수 API를 사용. `inspection_id`와 plan reference를 연결; 실제 관측시각, 위치, 잔설/결빙 PRESENT/ABSENT/UNKNOWN, 시설/비공개 메모, 조치 요약. 기존 revision 행 덮어쓰지 않고 변경 이력 유지. 관측시각과 계획일/분석일 구분. 사용자 입력 없는 `ABSENT` 자동 생성 금지.
5. 조치: 기존 `action_status` NONE/OPEN/DONE과 기록 시각/요약 사용. 계획 완료와 조치 완료는 다르며 OPEN 상태를 따로 조회. 검수되지 않은 관측이 확정 사실로 표시되지 않도록 현재 업무 정책을 명시. 기존 '검수된 기록만 외부 조회' 규칙과 관리자 조회 권한 유지.
6. 경로 점검: MVP는 검수 경로의 선택 구성 구간을 계획에 추가. 경로 전체 계획을 지원하려면 ordered segment 목록 및 각 점검 상태를 별도 모델링하고 사용자가 승인. 경로 전체를 하나의 실제 구간처럼 등록하지 않는다.

## 스키마 및 API (제안)

- `inspection_plans`: UUID, mountain_id, segment_id FK, analysis_snapshot_id nullable(수동 계획 가능), candidate_kind/rank_basis, basis jsonb(불변 근거), planned_date, assignee nullable(admin account 또는 현재 권한 모델), status, created_by/created_at, updated_at, revision, cancel_reason. 기존 FK/ID 및 원천 버전 보존. 수동 계획의 이유 필수, analysis score를 위조하지 않음.
- `inspection_plan_events` (plan_id, event_id/revision, status_before/after, actor, time, reason) 또는 기존 이력 구조 활용. `inspection_plan_records` (plan_id, inspection_id) 연결. 실제 중복/관측 연결 cardinality 승인, 다른 산/구간 거부.
- GET/POST `/api/admin/inspection-plans`, GET/PATCH `.../{id}`, POST `.../{id}/records` 등 실제 구현에 맞춤. `expectedRevision` 낙관적 경쟁 제어; 목록 산/기간/상태/담당 필터, pagination; 계획과 현장/조치 상태 및 snapshot basis 반환. 권한/CSRF와 private note 접근 범위 확인.

## UI

Figma 04 Planning, Records & Actions 및 Inspection 세부 PNG. 메인·구간 상세의 후보 추가 → Planning의 후보/근거/예정일/계획 상태 → 실제 점검 기록/검수/조치. 기존 API 및 editor 재사용. 상태 카드 수치는 실제 aggregate, 같은 모집단 필터. 점검 필요 후보 vs 현장 확인 결빙/잔설 vs 미조치 건수 분리. 원천 변경으로 과거 구간이 활성 아님일 경우 현재 지도/과거 근거를 명시하고 새 점검 대상 매핑을 자동 강제하지 않는다(R12).

## 검증

- 실제 snapshot의 유효 후보 추가, 동일 동시 요청, 다른 산/구간 거부, 미인증/CSRF, stale expectedRevision.
- 등록→예정→진행→실제 관측→검수→완료 및 조치 OPEN→DONE 이력. 계획 상태 전이 실패, 취소 이유, 수동 계획, 데이터 부족 후보를 참고 상태로 명시.
- 분석 재공개/정책 변경 후 최초 근거 불변. 기존 점검 기록 및 수정/검수 API 회귀. 분석 후보가 실제 결빙 상태를 변경하지 않는지 확인.
- Figma 04 캡처 비교, 실제 화면 입력 및 DB 이력 대조, BE/FE 검사 및 신규/업그레이드 DB 검증.

## 완료 기준

실제 분석 후보→계획→관측/검수→조치까지 한 건 이상 재현 가능. 후보 근거와 관측 이력 분리, 권한·동시성·버전 보존 확인. 경로 전체 계획/현장 데이터 미확보 등 미지원 상태 명시.

## Codex 프롬프트

```text
R10-inspection-workflow.md만 수행하세요. 기존 점검/조치 revision 구조를 보존하며 실제 분석 snapshot 후보를 점검 계획에 추가하고 계획·관측·검수·조치 이력을 연결합니다. Figma 04 PNG를 기준으로 UI를 적용하고 서버에서 대상/근거/상태/권한/중복을 검증하세요. 자동으로 관측 결빙/잔설 값을 생성하지 않으며 과거 분석 근거를 보존합니다. 실제 격리 DB와 브라우저 검증, progress.md 기록 후 종료하세요.
```

## 자료 시각 보존

점검 선정 당시 snapshot의 실제 NDVI 관측일/과거 대체 여부, 대표 일조 모의일·시간창, 실제 기상 시각과 정책 버전을 근거로 보존한다. 계절 대표 결과를 점검 당일 실측으로 기록하지 않는다.
