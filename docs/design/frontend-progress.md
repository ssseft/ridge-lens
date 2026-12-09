# 프론트엔드 개편 진행 기록

## FE01 — 2026-12-09

- 완료: AGENTS.md, README, 프론트 소스 및 백엔드 컨트롤러 조사; GitHub #22 조회; Figma 전체 캔버스 확인; 기능 대응과 FE02~06 계획 및 서버 요구 후보 기록.
- 변경: `frontend-redesign.md` 공통 명세, `frontend-implementation-plan.md` 구조·화면·단계 계획, `backend-requirements.md` 후속 요구, 이 진행 기록. 제품 소스 변경 없음.
- 결정: 기존 API·세션과 OpenLayers 유지. 디자인의 예시 수치·순위는 사용하지 않는다. 목표 폴더는 실제 필요한 경우에만 생성한다.
- 검증: `git status --short --branch`, 파일 목록과 `rg` 호출부·컨트롤러 검색, GitHub 이슈 및 Figma MCP 스크린샷 확인. 문서만 변경하므로 빌드·브라우저·API 실호출은 수행하지 않았다.
- 미해결: Figma 전체 화면만 확인해 개별 프레임의 세부 스타일과 상호작용은 미확인. 위성 검색·수집 기능은 조사한 FE 및 컨트롤러에서 찾지 못했으며 추가 확인 필요. 데이터 집계 및 경로·점수 계약은 후속 서버 검토 필요.
- FE02 인계: [구현 계획](frontend-implementation-plan.md)을 읽고 디자인 시스템의 개별 노드를 먼저 확인한다. 기존 선택·요청 취소·세션·지도 생명주기를 유지하고 import와 테스트를 함께 이동한다. FE02 요청 전 구현하지 않는다.
- 시작 시 브랜치 `feat/#22-frontend-redesign`; 기존 미추적 `analysis/ndvi-refresh-verification.md`, `docs/codex/` 보존.

## FE02 — 구현 완료, 검사 제한

- `App.tsx`, 지도, trail, raster, sunlight, NDVI, comparison, inspection, operations 코드를 책임별 `app/`·`features/`로 이동하고 import 경로를 갱신했다. 기존 구현 원문을 Git HEAD와 대조해 복원한 뒤 경로만 변경했다.
- `main.tsx`에서 앱 진입점, OpenLayers 스타일, 디자인 토큰, 전역 스타일을 연결했다. Figma의 forest green·밝은 중성 배경을 기준으로 CSS 변수를 정의했다.
- `AdminLayout`을 산별 분석 화면에 연결했다. 헤더 내 관리자 기능 버튼은 기존 관리자 콘솔 열기/닫기 동작을 호출하며, 구현되지 않은 메뉴 경로는 추가하지 않았다. 기존 산 선택·지도·분석·점검·세션 API 호출 코드는 보존했다.
- 남은 스타일 분리를 완료했다. 앱의 설정·상세 패널 스타일은 `app/dashboard.css`, 지도·범례 스타일은 `features/map/map.css`, 공통 reset·레이아웃·헤더는 `styles/global.css`에 둔다. 토큰은 `styles/tokens.css`에서 제공한다.
- 재검사: `corepack pnpm exec prettier --write src`, `corepack pnpm format:check`, `git diff --check`, `corepack pnpm typecheck`, `corepack pnpm lint`, `corepack pnpm build` 통과. Sandbox의 Node 패키지 읽기 제한으로 세 검사(typecheck/lint/build)를 기본 권한에서는 실행할 수 없어 승인된 제한 외 실행으로 완료했다. Vite 빌드는 완료됐고 기존 대형 chunk(약 979 kB) 경고가 남았다.
- 브라우저 회귀 검증은 이번 확인에서 실행하지 않았다.
- 다음 FE03: `AdminLayout`의 산별 분석 화면에서 산 변경 및 지도·레이어 연결을 구체화한다. 종합 점수·순위는 실제 데이터/API 없이는 표시하지 않는다.
