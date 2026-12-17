# R14 — 명시 연도·계절 자료 조회 및 산 대표 최신 기상

P0 / High / 선행: R10 M13/M14/M16 결정, R11~13 읽기 계약

## 목표
관리자가 선택한 연도·계절의 NDVI와 정확한 모의일의 일일 일조, 현재 기상정보를 독립적으로 조회하도록 기존 API를 재사용/보완한다. 조회 요청에서 외부 수집이나 분석 실행을 강제하지 않는다.

## NDVI 및 일조 조회
- 기존 raster/publication/snapshot API의 실제 연도·계절 조회와 대표 공개본 슬롯의 의미 확인. M13 권장 명시 선택은 실제 sourceSeasonYear/season 기준, 다른 연도 조용히 대체 금지. 기존 fallback 자동 선택 계약은 별개로 보존. `06-seasonal-source-policy.md`의 겨울 귀속·KST 경계·실제 observedAt·publication revision 및 fallback 표시.
- 보유 연도/계절 및 일조 공개 날짜 목록 반환. 등록/미검수/공개/미확보/참고 상태 구분. 기본 선택 M14 적용, 사용자가 날짜 선택하면 exact date. 일조 없음은 null 및 필요한 자료/운영 연결. 다른 날짜의 일조가 존재하면 안내만. 산/조건 변경 시 새 context를 준비하고 실제 map source/version과 동일한 batch 구간 결과/선택/레이어 계약. 재공개 이전 context 보호.
- NDVI와 일조 보조 지표가 서로 다른 기준일일 수 있음을 실제 기준 필드로 반환; NDVI 날짜를 일조/기상에 강제하지 않는다. 조회 성능 및 불필요한 snapshot 생성 검토.

## 최신 기상
- `docs/weather-hike-context.md`, WeatherRepository/WeatherResponse/기존 import runner·DB mapping 확인. 현재 날씨는 산 대표 station의 최신 유효 관측 자료, 예보는 별도 상태/시각. 관측소와 산 정상 미세기후를 동일시 금지. 관측 지원 요소(기온/습도/풍속/강수/신적설/적설 등) 및 단위를 실제 코드/API로 확인. 누락은 null/미확보, 0 및 미량/범위와 구분.
- latest stored endpoint가 있으면 재사용; 없으면 단일 산 대표 read-only endpoint. 각 요소 관측시각 및 누적 구간, sourceCode·provider·fetchedAt, status/freshness. 최신 시점의 다른 발표본 데이터를 섞지 않는다. 요소마다 관측시각 다르면 표시. M16 승인된 stale 기준으로 오래된 값에 최신 저장 시각+stale 안내. 최신 수집 실패/매핑 없음/API 권한 제한 표시.
- 기존 수동 갱신 절차를 재사용하고 인증된 수동 갱신 UI가 이미 있으면 계약 유지. 새로운 정기 scheduler/공급자 도입 금지. 사용자의 현재 날씨 요구를 충족하려면 실제 최신 저장 관측 확보를 운영 실행서에 명시한다. 키는 환경변수, 실제 외부 호출은 승인된 테스트 환경 및 제한된 범위에서만. 실패해도 식생/일조는 유지.

## 검증
- 2026-12-01/2027-02-28 winter 2027, 2027-03-01 spring 2027, 윤일/월말/미래 관측 제외 및 KST half-open 경계. exact 연도 자료 없음, fallback 표시, QA UNKNOWN, 유효 0, 다른 산/재공개 revision. 실제 보유 관악산/북한산 자료 조회.
- 실제 저장 관측/미매핑/오래된 값/누락 풍속·습도/신적설·강수 0/누적 구간, API 오류·권한·타임아웃, 관측/예보 분리. 과거 날짜 바꿔도 최신 기상 기준 불변. 외부 호출이 가능한 경우 실제 제한 요청 결과 기록; 모의 응답은 실제 현재 날씨 검증 아님.
- auth/CSRF/기존 context API 및 시간대별/경로 조회 회귀, GET 부작용 여부. API 계약과 실제 DTO 예시를 R15에 전달.

## 완료 기준
산별 명시 연도/계절 및 정확한 일조 날짜 조회, 동일 version 구간/레이어, 독립 최신 기상 조회를 실제 자료와 결측으로 검증. 현재 기상의 신선도가 보장되지 않으면 화면 계약 및 차단 사유를 기록.

## Codex 프롬프트
```text
R14-season-weather-context.md와 06, M13/M14/M16 결정 및 R11~13 결과를 읽고 R14만 수행하세요. 기존 연도·계절·공개 조회, 일일 날짜, 산 대표 최신 저장 기상 API를 재사용하거나 최소 보완합니다. 실제 관측일/모의일/기상 시각 독립, 겨울 귀속, 명시 선택과 과거 fallback 분리, null/0/stale/권한을 검증하세요. 자동 수집·스케줄·UI 개편/실제 DB 변경/Git 작업 금지. progress 및 R15용 실제 DTO 계약 기록 후 종료하세요.
```
