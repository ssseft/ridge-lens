# R11 — 위성 후보 검색·수집·계절 NDVI 갱신 운영 API 및 UI

P1 / Terra High / R01,R02 / 기존 #21 잔여 또는 분리 이슈

## 목적

20~21에서 구현한 산별 STAC 검색, 후보 메타데이터, Python NDVI 후보 선정 및 등록/기존 job 요청을 관리자가 실제 화면에서 사용할 수 있도록 연결한다. 별도 자동 스케줄(23)은 R13, 원천 갱신(22)은 R12. 수동/자동 실행 모두 같은 처리 계약을 사용한다. `06-seasonal-source-policy.md`의 단계별 과거 탐색·사계절 대표본 연결을 이번 단계에서 구현한다. R03의 공개본 읽기 계약을 유지한다.

## 기존 코드의 정확한 차이

- `StacController` 기존 GET은 외부 STAC 호출·저장까지 수행. 새 관리 기능은 읽기(캐시)와 실행(변경)을 분리하고 기존 호출부 호환성 확인. 기존 GET이 관리자 보호 없이 쓰기 부작용을 갖는 점은 D02와 별개로 보안 검토 필요.
- `StacService` 기본 collection `sentinel-2-l2a`; 기존 계획은 `sentinel-2-c1-l2a`. 변경은 공급자 실제 메타·asset 계약과 실자료 비교 후 결정. 사용 중인 컬렉션 ID를 신규 ID로 하드코딩 변경 금지.
- `refresh_season.py`는 CLI 대화형 로그인 후 등록/job 요청. 서버/Worker에서 개인 관리자 비밀번호를 저장/입력하지 않도록 내부 실행 계약 마련. `analysis_jobs.kind`는 V12에서 INTAKE/NDVI/SUNLIGHT만 허용. 필요한 신규 kind 또는 collection run 상태를 기존 큐·attempt·publication 구조와 연결하여 변경 범위 결정.

## STAC 수집/조회

1. 산 AOI(정확한 analysis_area), 날짜 범위 inclusive local date → UTC offset timestamp half-open [start,end+1day). 실제 기존 UTC date 처리와 DB 시간대 불일치 수정/호환 문서. 유효한 산, AOI, 기간/limit/offset 상한, 권한. 저장 후보 목록 읽기 GET; 외부 수집은 admin POST 202/run/job ID. 기존 GET 사용자 호출이 있다면 단계적 전환, 외부 쓰기 가능 경로 보호.
2. `stac_items` provider+collection+item_id 유일키, mountain_stac_items 관계 재사용. 공급자 updated/내용 변경 fingerprint, 수집 실행/last seen 및 오류 기록. 중복·다중 산 연결, item geometry/날짜/band 유효성. 사용 중인 원천을 변경 시 추적; 필요 시 revision/hash 별도 보존. 무조건 metadata 덮어쓰기 시 기존 산출물 추적 문제 검토.
3. provider `/search` AOI intersects, interval, collection, bounded page size. next link method/body/relative URI를 실제 provider 계약에 맞춰 처리, 현재 URI 기준 해석, 허용 origin/https 검증(임의 외부 요청 방지), repeated cursor/loop 및 page cap 시 incomplete로 기록. 페이지 cap 도달을 성공으로 취급 금지. HTTP connect/read timeout, transient 429/5xx/네트워크에 bounded backoff+Retry-After, 401/403/invalid request 즉시 실패 분리. 외부 호출 중 DB transaction 유지 금지. 개별 item 오류·부분 성공과 전체 기간 완료 구분. 사용자 수동 수집 결과와 실패 사유.
4. 공급자 검색 결과의 scene cloud cover는 초기 후보 순서 정보만. 실제 산 AOI·등산로의 유효 픽셀/품질은 별도. 후보 조회에서 실제 scene footprint/관측/collection/band availability 및 품질 계산 상태 표시; 미계산 cloud 값과 AOI quality 혼동 금지.

## NDVI 생성/검수 연결

- R01에서 검증한 `ndvi_refresh.py/refresh_season.py`의 prepare·quality report를 재사용. 원격 COG의 필요한 window read, B04/B08 grid alignment, reflectance scale+offset(metadata), NoData/분모 0·범위 검사, SCL nearest-neighbor, 기존 accepted classes 4/5/6 등 실제 구현 정책을 검증. AOI 전체 B04 격자 픽셀 중심이 기존 quality 분모; 실제 valid fraction과 coverage 별도. 등산로 buffer의 유효 통계는 기존 NDVI job 결과 사용. AOI 최소 유효 픽셀 비율 0.80은 06의 초기 제안 설정으로 실자료 검증 및 운영 승인 필요. 구간/경로 품질 threshold는 D10 별도. 임의 90% 기본 강제 금지.
- 산별 target season/year·anchor/asOf 및 후보 selection criteria. 최근 1개월 → 작년 ±1개월 → 2년 전 ±1개월 → 3년 이내 동일 계절 전체 → 기존 공개 유지/미확보. 모든 tier 동일 계절 clipping·KST 경계·중복 제거; 후보 없음/전부 품질 미달 시만 확대, 불완전 수집/평가 실패는 실패 상태. 06의 우선순위·기존 본 교체 제한과 검산을 적용. 후보 채택/제외 이유·band metadata·source ID/version·checksum·algorithm/config 저장. source refs와 actual raster ID 일치. target season/year와 실제 sourceSeasonYear를 분리하고 원천 asset의 실제 관측연도를 유지한다. publication 활성 대표 슬롯과 기존 공개/복원 참조를 연결하며 동일 후보/설정/산/season 재실행 시 중복 방지 또는 명시 새 revision. 동일 scene를 여러 산에서 공유하더라도 AOI 클립 산출물은 산별 identity를 구분.
- 출력 `quality.json`, `ndvi.tif` COG, `asset.json` 및 기존 등록/NDVI 분석 작업 생성. 운영 Worker가 내부 서비스/승인된 service actor로 호출할 경계 정의. `requested_by` FK 및 감사 유지; 비밀번호를 환경/로그/DB payload에 남기지 않는다. 임의 관리자 계정 생성 금지. service actor 승인 전 수동 경로까지만.
- 검수/공개: 기존 `review/publish/restore`, expectedRevision, 활성 계절 대표본 변경. 성공한 생성≠공개. 품질 미달/실패/경합 시 이전 공개 유지. 새 산·asset의 공개 snapshot 갱신은 R03 계약에 맞춤. 품질 결과가 없음/미검수인지 구분.

## 화면

Figma 06 Search/Collection/NDVI, 05 Jobs/Results, 07 Settings를 참고. 산 선택→자동 계절 탐색 정책 또는 수동 기간→수집 요청→상태 polling→탐색 tier별 후보·품질·제외 근거→NDVI 실행→기존 job/검수·공개 결과. 사계절 대표본과 실제 연도/관측일/경과일·대체 여부·실패 이유 표시. 후보 scene cloud와 AOI coverage 구분, 실패/부분수집/선정 없음/미검수/공개 상태. 스케줄 정책 아직 없으면 R13 미지원, 수동 실행 지원. 기존 프론트 `features/collection`, `features/operations`, `features/raster` 실제 필요 범위만. polling 정리/세션/중복 클릭 방지.

## 검증

- fixture STAC 2페이지/상대 next/중복/loop/HTTP429·500·403/timeout/날짜 경계/부분 실패, multi-mountain links. 실 공급자 응답으로 collection+assets 확인 가능한 경우 실제 요청. HTTP 호출·실제 위성영상 접근 실패는 구분.
- 합성 reflectance NDVI: red=0.2,nir=0.6 → 0.5; 원시 DN에서 scale/offset이 있으면 실제 reflectance 후 계산. NoData/분모0/invalid SCL 제외. AOI 100 pixels, valid 80 → 0.8 (합성). SCL grid와 NDVI grid 정렬/품질 실패 시 기존 공개 유지. 실제 품질 보고·COG Range 응답 및 표본 값 확인.
- 06 필수 검증: 최근 품질 미달→작년 채택, 2년 전 탐색, 동일 계절 전체 확대, 모든 tier 실패→기존 공개 유지/미확보, 부분 실패는 NO_ELIGIBLE_CANDIDATE 아님. target/source 연도 및 3년 상한·KST·윤일·0.80 경계.
- 동일 수집/NDVI 요청 중복, worker failure/취소/재시도, 공개 expectedRevision 충돌/복원, 다른 산 asset 방지. 로그인/CSRF, 화면 polling/상태 연계. DB 신규/업그레이드/BE/Python/FE 검증.

## 완료 기준

관리자 화면에서 실제 후보 조회→수동 수집/생성→분석 job→검수/공개를 재현하고 메인 화면 새 snapshot이 새 공개본을 반영. 외부 접근 또는 service actor 제약 시 구현 범위·차단 근거 명시. 정기 자동 수집은 아직 완료가 아님.

## Codex 프롬프트

```text
R11-satellite-operations.md와 06-seasonal-source-policy.md를 읽고 R11만 진행하세요. 최근→작년→2년 전→최대 3년 동일 계절 탐색을 구현하고 사계절 대표 슬롯에 실제 원천 연도를 보존합니다. #21의 STAC/NDVI CLI와 기존 작업 큐/공개 구조를 재사용해 캐시 조회와 관리자 수동 수집/갱신 실행을 분리하고 Figma 06 화면을 연결합니다. collection·날짜·next 링크·timeout/retry·품질/scale/offset·중복·공개 유지 검증을 진행하세요. 개인 관리자 비밀번호를 무인 작업에 사용하지 않습니다. 승인되지 않은 품질 설정/actor/정기 스케줄은 활성화하지 않습니다. 실제 테스트 및 progress.md 기록 후 종료하세요.
```
