# R16 — 위성영상 관리: 보유 현황·검색·상세 및 지도 연결

P0 / High / 선행: R14~15, M18 승인 및 R10 STAC 계약 조사

## 목표
Figma 05 (`8-925`)를 기준으로 산·연도별 공개/보유 영상과 신규 위성영상 후보를 확인하고 실제 NDVI 공개본을 환경 지도에서 조회한다. 기존 등록·수집·NDVI CLI/Worker를 활용하되 정기 자동 수집/자동 공개/정책 설정 신규 기능은 제외. 구 R11의 방대한 자동화 요구를 이 단계로 강제 승계하지 않는다.

## 보유 자료
- 기존 raster/publication/metadata 조회를 재사용. 산/연도 선택, 봄·여름·가을·겨울 카드, 실제 관측일·sourceSeasonYear/상태/품질, 없는 계절은 미확보. 대표본과 다수 보유본의 관계를 기존 공개 계약에 맞춰 표시. 공개/미검수/참고/실패를 구분. 썸네일은 기존 실제 raster preview가 있으면 재사용, 없으면 메타만. 가짜 위성영상·scene/NDVI 혼동 금지.
- 상세: provider/collection/itemId, 실제 observedAt, scene cloud vs AOI valid fraction, asset/algorithm/config/공개 revision 및 등록 여부. 공개된 사용 가능한 NDVI에만 `환경 지도에서 확인`을 활성화하고 산·연도·계절·정확한 asset ref를 전달. 다른 공개본으로 조용히 바뀌면 최신 안내 또는 정확한 조회 차단. 미등록 후보는 실제 데이터 없는 지도 연결 금지.

## 검색 및 기존 등록 경로
- 현재 STAC GET이 외부 요청/upsert를 하는지 실제 코드 확인. 검색 UI는 산 AOI·기간·limit/offset 제한, KST inclusive→UTC half-open, 기존 provider collection을 검증 후 유지. 캐시 읽기와 외부 수집/저장은 분리, 변경 경로 admin 인증·CSRF·입력 검증. 기존 공개 읽기 호환성/쓰기 부작용 보안 이슈는 승인된 범위에서 최소 변경, 보호 없이 외부 쓰기 추가 금지.
- 검색 결과는 실제 후보 ID·날짜·구름량·footprint/asset 가용성, 부분 실패/페이지 상한/외부 권한/timeout/429와 후보 없음 구분. next link origin/relative URI/method/body 확인, 제한된 retry/timeout, 반복 cursor 차단, DB transaction 장기 외부 호출 금지. upsert/idempotency 및 산 연결 유지. 기존 구현 충분하면 보완하지 않고 검증만.
- 보유되지 않은 후보는 기존 수동 자료 등록/NDVI 준비/작업 실행 흐름(운영 관리/CLI)으로 연결. 필요 시 기존 인증된 작업 요청을 재사용. 개인 관리자 비밀번호를 무인 작업에 저장하지 않음, 새로운 service actor/queue/scheduler 금지. 분석 생성≠검수≠공개; 기존 review/publish/restore, 실패 이전 공개 유지. 수동 생성/외부 서비스가 미지원이면 실제 안내 및 실행서 제공, 가짜 버튼 금지.

## 검증
- 실제 보유 영상 및 빈 계절, 실제 연도/겨울 규칙, 선택 상세/공개 ref와 지도에서 동일 asset/구간 값. 미등록 후보의 지도 연결 제한.
- STAC 합성 2페이지, duplicate/relative next/repeated cursor/partial/429/403/timeout/날짜 경계, 다른 산/권한/CSRF/기간 제한. 실제 제한된 provider 요청 및 메타 검증은 키/환경이 허용하는 경우 수행하고 실제/모의 구분. 기존 수동 등록 및 공개 보존 회귀.
- Figma 05 및 세 해상도 실제 브라우저, 느린 이전 검색/산 변경/빈 결과/오류, FE 검사 및 필요 시 BE/DB 검증. 기존 자료·공개본 수정 금지.

## 완료 기준
실제 보유 자료 확인→검색 결과 확인→상세→검수 공개 NDVI 지도 연결 재현. 외부 검색 차단 시 보유/캐시/운영 경로와 차단 상태를 분리 보고. 정기 자동 수집은 미구현/고도화로 남긴다.

## Codex 프롬프트
```text
R16-satellite-management.md와 R10/M18 및 R14~15 결과를 읽고 R16만 진행하세요. Figma 8-925의 보유 영상·검색·상세·지도 연결을 실제 자료 및 기존 STAC/NDVI 계약에 연결합니다. 캐시 읽기/외부 쓰기 분리, 권한·기간·pagination·부분 실패, 실제 관측/품질/공개 ref 검증 및 기존 등록·공개 경로 보존. 정기 수집/신규 scheduler/자동 공개/service actor 신설 금지. 실자료/모의 구분 및 브라우저/정적 검사 후 progress 기록, 종료하세요.
```
