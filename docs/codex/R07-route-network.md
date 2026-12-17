# R07 — 등산로 연결성 검수 및 실제 경로 등록

P0 / Terra High / R03,R04 / 신규 경로 분석 이슈

## 목적 및 범위

기존 등산로 SHP의 한 LineString은 구간이지 완전한 산행 경로가 아니다. 경로 비교의 신뢰성을 위해 먼저 연결 관계를 검수하고 실제 연속 구간으로 구성된 경로를 등록한다. 첫 버전은 관리자가 검수한 경로 및 동일 출발·도착 비교 그룹을 사용한다. 전국 자동 길찾기, 임의의 임계 거리 snap, 최적 경로 알고리즘, 통제되지 않은 교차 연결은 범위 밖.

## 입력·분석

- 현재 활성 산별 구간 집합과 `trail_segments.id/source_dataset/source_version/source_mountain_code/source_id/part_no/geom/length_m`, 산 AOI, 원천 SHP .prj/정확도·속성, 사용 가능한 공식 출입구/정상/경로 정보. 자료에 없는 명칭·출발 지점을 임의 사실로 생성하지 않는다.
- EPSG:4326 저장/응답 유지. 거리/끝점 비교는 해당 산의 적절한 미터 CRS 또는 geography. `ST_StartPoint`, `ST_EndPoint`, `ST_DWithin` 등을 활용해 endpoint 거리 분포·근접 후보·연결 성분을 진단. 후보 연결과 승인된 연결을 분리.
- 진단: 잘못된/빈 도형, 중복/역방향 중복, 동일 원천 분할, 작은 gap, 선 중간 교차, 단절 component, 미연결 끝점, 순환, 산 경계 밖, 통제/접근 정보 미확인. XY 교차만으로 통행 연결 확정 금지(입체 교차/공간 오류). 선 중간 연결이 실제 확인되면 원천 구간 ID를 보존한 별도 논리 edge/부분 거리 계약을 설계; MVP에서 임의 분할 금지.
- 연결 허용오차는 D15 승인 필요. 실제 원천 정확도와 endpoint 분포, 검수 표본에 따라 결정. 미승인 시 동일 endpoint 또는 관리자가 원천 근거를 확인한 명시적 연결만. 임의 연결이 경로를 생성하게 하지 않는다. gap을 연결한다면 실제 거리를 누락하지 말고 검수한 연결 구간을 데이터에 명시; 지도에서 빈 공간을 선으로 보간해 사실인 것처럼 표시하지 않는다.

## 데이터 모델 제안

- `trail_route_groups`: id, mountain_id, topology_version, start/end node refs, label, is_default, approved_at/by. 기본 비교 그룹은 관리자가 명시 지정; 한 산의 여러 그룹 중 임의 선택 금지. 동일 방향 출발/도착, 동일 버전/접근 조건.
- `trail_routes`: id, group_id, route_version, name, status(DRAFT/VERIFIED/STALE/RETIRED), created/reviewed_by, created/reviewed_at, source_refs. 이름/스키마 실제 기존 구현과 충돌 확인.
- `trail_route_segments`: route_id, seq (연속 0 또는 1 시작 통일), segment_id FK, direction(FORWARD/REVERSE), 검수된 입·출 노드, 사용 길이/구간 geometry 참조. 단순 MVP는 전체 구간만 사용. 동일 구간을 여러 번 지나는 loop는 실제 경로 근거/명시 방향이 없으면 거부; 허용 시 길이/시간 반복 합산 규칙. 동일 route seq 중복 금지. `bigint` ID 문자열 API.
- 활성 원천 버전 및 topology signature를 보존. 기존 구간 PK를 갱신/삭제하지 않는다. 신규 원천 공개 전 경로 재검수 필요(R12). 경로 변경은 새 버전; 과거 snapshot·점검 참조 유지.

## 구현 및 API

1. 산별 topology diagnostic CLI 또는 repository 읽기 쿼리와 보고서(필요 시 GeoJSON 검수 자료). 실제 관악산/북한산에서 연결·단절 수치와 대표 표본을 검토한다. 근거가 없는 연결은 미검수 상태.
2. 경로 그룹/경로/ordered members를 등록·조회할 관리자 endpoint (`GET/POST /api/admin/mountains/{id}/routes` 등). 최소 검수/활성화 흐름. 입력 산/그룹/버전/구간 존재, 방향, start/end, 모든 인접 구간의 연결과 길이 일치, 다른 산 금지. 서버가 검증한다. 검수되지 않은 경로는 결과 카드 모집단 제외.
3. 검수된 경로 geometry는 순서/방향을 유지한 LineString/MultiLineString 또는 GeoJSON FeatureCollection. 단절을 숨기는 단순 `ST_LineMerge`/`ST_Union`으로 경로 표현 금지. 지도/계산에 동일 구성 목록 반환. 거리 합은 실제 구성 구간 length_m 합(부분 구간이면 검증한 길이), 투영 단위/방향 일치.
4. 동일 출발·도착 비교 그룹에 실제 근거를 확인한 최소 2개 경로가 확보되면 비교 가능. 1개이면 단독 조회 가능·비교 후보 부족 표시. 확인된 경로가 없으면 미산출을 정상으로 처리. 예시 경로 A/B/C를 운영 DB에 seed하지 않는다.

## 검증

- 합성 A→B 100m, B→C 200m는 연결/300m. C→D 50m를 방향 오류로 넣거나 gap이 있으면 거부. B→A 역방향은 endpoint가 일치할 때만 사용.
- 서로 다른 산, 순서 건너뜀/중복, topology version 변경, 경로의 시작/종점 그룹 불일치, DRAFT/STALE 제외, 실데이터 topology report.
- 291/523 기준은 과거 원격 문서의 참고값. 실제 데이터에서 endpoint 지도 표본, 선택 경로 구간 수/거리/geometry와 DB 원천 대조. 승인 없는 스냅 거리/공식 경로 명칭 사용 금지.
- DB migration 및 권한/CSRF, 빈 목록/invalid path/버전 충돌 테스트.

## 완료 기준

실제 또는 명시적 합성 테스트 경로가 올바른 연속 구간으로 검증되고, 실제 검수 경로 확보 여부 및 비교 가능 그룹을 확인. R08에 routeId/version, ordered members, 길이, 방향, 출·도착 그룹, topology refs를 전달. 실경로 부족은 차단으로 기록하되 구현 자체와 구분.

## Codex 프롬프트

```text
R07-route-network.md만 수행하세요. 기존 등산로 구간의 연결성을 PostGIS/원천 CRS 기준으로 검수하고, 승인되지 않은 snap·교차 연결은 하지 않습니다. 관리자가 검수한 연속 구간 경로와 동일 출발/도착 비교 그룹 등록·조회 계약을 구현합니다. 실제 경로/명칭이 없다면 임의 생성하지 말고 진단·합성 검산과 차단 사유를 기록하세요. 경로 지표 산출 및 UI는 진행하지 않습니다. progress.md 갱신 후 종료하세요.
```
