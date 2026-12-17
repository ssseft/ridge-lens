# R01 — 위성영상 자동수집 및 프론트 리디자인 통합 검증

P0 / Terra High / 선행 R00 / 기존 #21·#22

## 목적 및 전략

기존 dev 기반과 서로 다른 두 작업 브랜치를 안전하게 통합할 수 있는 기준선을 만든다. 두 브랜치가 공통 `4357936c`에서 분기했고 #22에 #21의 STAC/NDVI 코드가 없는 원격 상태를 확인했다. 최신 로컬이 다르면 그 차이를 먼저 해결한다. 권장 순서: #21의 완료된 20~21을 검증하여 dev 병합 대상으로 만들고, 그 위에 #22의 프론트 변경을 병합/검증. 실제 merge/PR은 사용자 승인 시만. 임시 worktree/로컬 통합 후보는 기존 트리와 분리하고 원격 이력 재작성 금지.

## 작업 내용

- 각 브랜치 diff를 확인하고 공통 파일(README, API/DTO, publication, raster revision, Compose 설정 등)의 변경 의도를 대조한다. 충돌을 통째로 ours/theirs 선택하지 않는다. #22의 revision refresh 및 기존 #21의 계절 공개 교체를 모두 보존.
- `AGENTS.md` 정책 유지, `.env`/실제 GIS 파일 및 임시 관리자 계정 자격정보 Git 포함 여부 확인. 새 테스트 계정은 격리 환경만 사용. 비밀번호 보고 금지.
- V13 STAC migration이 적용 가능한지 신규 DB와 기존 V12 DB 업그레이드에서 검증. 신규 DB seed와 기존 산·구간·검수 이력이 보존되는지 확인.
- 실제 #21 `StacService` 검색 API의 입력/페이지네이션/중복/오류를 mock fixture로 검증하고 실제 공급자 산 AOI/기간 요청을 가능하면 수행. 기본 `sentinel-2-l2a` 및 과거 목표 collection 차이/asset key/scale/offset를 확인해 R11에 전달. 공급자 실패는 별도로 기록.
- `analysis/ndvi_refresh.py`, `refresh_season.py`와 test를 실행하여 B04/B08/SCL 적용, 품질 분모, 계절연도, 품질 미달/재실행/실패 시 기존 공개 유지 확인. 등록→기존 NDVI 분석 job→review→publish→restore 흐름 및 기대 revision 충돌 확인. 후보 선택된 것과 실제 공개 완료 구분.
- #22 frontend lint/format/typecheck/build 및 기존 테스트 실행. 실제 브라우저에서 산 선택/지도/NDVI·일조·기상, 구간 상세/비교, 로그인·세션, 기존 관리자 등록/작업/검수/공개 기능 확인. 위성 검색 UI가 없는 경우 R11로 넘김.
- API 호환성: NDVI `assetId/revision`, 일조 `from/to`, context `asOf/season`, 세션/CSRF, Vite `/api` proxy. 신규 #21 결과 공개 후 #22 화면 갱신 및 이전 요청 취소 검증.

## 검증 시나리오

1. 신규 DB 설치 + 기존 V12 사본 업그레이드: 기존 데이터 건수와 PK/FK 및 활성 pointer 유지.
2. 동일 STAC 후보 재검색, 동일 산/여러 산 링크, 빈 검색, 실패. 외부 호출 성공/미검증 구분.
3. 실험 후보 NDVI quality 보고 및 job, failed candidate/worker 오류/미승인 시 기존 활성 본 유지. 승인을 가정한 fixture가 아닌 실제 격리 admin action 확인.
4. #21 결과와 #22 UI를 실제 같은 API 환경에서 조회. 구간별 NDVI와 map raster의 revision 일치.
5. 로그인/로그아웃, 미인증/CSRF 거부, 산 전환 및 빠른 날짜 전환. 데이터 미등록/기상 API timeout 표시.
6. `git diff --check`, BE Gradle, FE 검사, Python 테스트, Compose 격리 실행. 실제 통합 검증 안 된 기능을 완료로 표시하지 않는다.

## 완료 기준

- 충돌/누락 목록과 실제 통합 후보의 검증 결과, 사용자 승인용 병합 절차 및 예상 PR 범위.
- `dev` 대비 20~21만 완료라면 #21 전체 자동화 완료로 닫지 않음. R12~13과 R11 운영 API 잔여를 이슈에 분리 제안.
- 기존 데이터 보존과 #21/#22 API 호환 확인 또는 명시적인 blocker. 신규 분석 개발 금지.

## Codex 프롬프트

```text
R01-integration.md를 기준으로 R01만 수행하세요. R00 결과와 현재 브랜치/작업 트리를 확인하고 #21 자동수집 20~21과 #22 프론트 개편의 안전한 통합 후보를 검증합니다. 충돌 시 기존 API revision/공개·지도 기능을 모두 보존하고 V13 신규/업그레이드 DB, NDVI 검산, 실제 브라우저를 검증하세요. 로컬 사용자 변경을 덮어쓰지 말고 실제 merge/commit/push/PR은 별도 승인 전 수행하지 않습니다. 통합 절차, 차단 사항, progress.md를 기록하고 종료하세요.
```

## 개정 정책 확인

기존 #21 CLI의 관측연도와 등록/공개 계약을 보존한다. 06의 과거 탐색 및 target/source 계절연도 분리는 R11 범위이며 이번 통합에서 새 기능을 구현하지 않는다.
