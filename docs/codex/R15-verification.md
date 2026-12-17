# R15 검증 결과 · 2026-12-16

## 범위 및 기준

- 요청된 R15 환경 모니터링 화면만 구현했다. 현재 작업 브랜치는 `feat/#32-season-weather-context`이며 제품 DB, Worker, 백엔드, 기존 migration은 수정하지 않았다.
- R10~R14 결과와 R11~R14 실제 API 계약을 사용했다. R15 브라우저 검증 시 Vite API 프록시가 `127.0.0.1:8080` 백엔드에 연결하지 못해(`ECONNREFUSED`) 실제 API·DB 자료는 조회되지 않았다.
- Figma `8:2`, `8:243`, `8:465`, `8:693` 프레임 정보를 앞서 한 번에 확인했다. 네 프레임은 동일한 3열 화면의 기본, 일조, 단일 구간, AOI 상태다. Figma 표본 수치·지도는 예시로 간주해 제품 값에 복사하지 않았다.

## 구현 내용 및 변경 파일

| 파일 | 변경 |
|---|---|
| `frontend/src/app/App.tsx` | 기본 진입을 모니터링으로 전환하고 기존 산 목록·등산로 GeoJSON·관리자 세션을 전달했다. 모니터링 화면에서 기존 순위 스냅샷·구형 NDVI 목록 요청을 중복 실행하지 않으며 기존 지도·상세·비교·관리 코드는 보존했다. |
| `frontend/src/app/layouts/AdminLayout.tsx` | Figma 공통 헤더와 환경 모니터링·위성영상 관리·운영 관리 3개 메뉴를 적용했다. 기존 관리자 로그인·로그아웃과 관리 화면 경로는 유지했다. |
| `frontend/src/features/monitoring/EnvironmentMonitor.tsx` | 산별 공개 자료 목록, 날짜별 일조 상세, 공간 환경 선택, 최신 저장 기상 조회를 연결했다. 산 전체·구간·AOI 선택, 독립 래스터 토글, 자료 품질·범위·버전·기상 상태를 표시한다. AOI 좌표는 EPSG:3857에서 EPSG:4326으로 변환한다. 서버가 반환한 `segmentIds`만 지도 강조에 사용한다. |
| `frontend/src/features/monitoring/environment-monitor.css` | Figma의 녹색·Noto Sans KR 기준과 2560×1600 460/1508/592 비율을 반영했다. 1440·1920 폭에서도 중앙 지도 공간을 확보하도록 열 폭을 조절한다. |

## API 및 데이터 계약

- `GET /api/mountains`, `GET /api/mountains/{mountainId}/trails`: 기존 공개 API와 `useTrails` 결과를 재사용한다. string 구간 ID를 그대로 사용한다.
- `GET /api/admin/mountains/{mountainId}/monitoring-sources`: 실제 공개 NDVI 원천·연도·계절·관측일·리비전·분석 ID·원천 해시·래스터 URL 및 공개 일조 날짜를 읽는다. 기본값은 R14의 KST 계절·연도와 일조 공개일 후보를 따른다. 선택한 NDVI 연도·계절에서만 원천을 선택하며 다른 시기로 대체하지 않는다.
- `POST /api/admin/mountains/{mountainId}/environment-selection`: `ALL`, `SEGMENT`, `AOI`, 정확한 NDVI 원천 ID/계절/연도, 정확한 일조 날짜를 보낸다. CSRF가 포함된 기존 `admin.api`를 재사용한다. 통계 응답의 `trailSourceVersion`이 현재 등산로 GeoJSON의 `sourceVersion`과 같을 때만 표시하고, AOI/단일 구간 지도 강조는 응답 `segmentIds`와 일치시킨다.
- `GET /api/admin/mountains/{mountainId}/daily-sunlight?date=YYYY-MM-DD`: 선택 날짜를 다시 조회한다. 환경 선택 응답과 날짜·`analysisId`·`publicationRevision`이 모두 일치하고 날짜가 공개 상태이며 래스터가 `READY`일 때에만 COG 콘텐츠를 연결한다.
- `GET /api/admin/mountains/{mountainId}/weather/latest`: 분석 날짜와 독립적으로 최신 저장 관측을 조회한다. 지원 항목만 표시하고 `0`과 `null`, 요소별 `observedAt`·경과시간·freshness, 강수 누적 기간, 관측소 및 최근 수집 상태를 구분한다. 습도·풍속 수치는 만들지 않는다.
- API/DTO/DB 계약 변경은 없다. 레이어 URL은 기존 same-origin 인증·콘텐츠 경로를 사용하고 OpenLayers GeoTIFF fetch loader가 Range 요청을 처리하도록 연결했다. 실제 206은 이번 환경에서 검증하지 못했다.

## 화면·상태 처리

- 기본 화면은 좌측 조회 조건·현재 기상, 중앙 OSM/OpenLayers 지도, 우측 결과로 구성한다. 행정 로그인 만료·자료 미확보·조회 실패·선택 구간 없음·요청 중 상태를 서로 구분한다.
- NDVI 연도/계절과 일조 날짜를 독립적으로 선택한다. 지표 선택은 구간 선 색상만 바꾸며 두 COG 토글은 각각 기본 OFF 상태다.
- 구간 평균 NDVI와 잠재 일조 색상에 별도 범위를 적용한다. 유효 0은 수치로 보이고 응답의 null/미검수 값은 회색으로 표시한다. 산별 NDVI·일조 유효 길이와 분모, 노출 비율, 공개 버전 및 관측/분석일은 별도로 표시한다.
- AOI의 원천 구간 전체 집계 안내를 표시한다. 완료 전에는 선택 영역을 집계 결과로 표현하지 않으며, 서버 응답 구간 ID를 받은 후 동일 집합을 강조한다.
- 산·자료·조회 기준 변경에서 이전 결과가 화면에 남지 않도록 요청 키와 AbortController를 사용한다. 동일 조회 기준의 409는 context 없는 재요청을 한 번만 하고, 지속 충돌에는 수동 재조회 버튼을 제공한다.
- 현재 기상은 산행/위성/일조 분석 날짜 선택과 별도로 표시한다. 자료의 산 정상 대표성이나 예보를 나타내지 않는다.

## Figma 및 미해결 정책

- 확보된 시안의 공통 상단 메뉴, 좌·중·우 패널, 제어 구성 및 선택 상태를 반영했다. 화면 폭 계산은 Figma 기준에서 1440×900일 때 좌/우 320/360px, 1920×1080에서 345/444px, 2560×1600에서 460/592px, 나머지를 지도에 배정한다.
- 세 해상도 캡처를 직접 열어 공통 헤더, 3열 배치, 지도 비율, 패널 잘림을 확인했다. 2560×1600의 실제 열 폭은 약 460/1510/590px로 Figma 기준 460/1508/592px와 사실상 일치한다. 1440×900 및 1920×1080도 지정한 반응형 열 비율로 표시된다. 원본 Figma 픽셀 이미지와의 자동 픽셀 차이 분석은 수행하지 않아 시각 비교는 **PARTIAL**이다.
- 캡처는 `data/verification/r15/r15-real-api-unavailable-1440-900.png`, `data/verification/r15/r15-real-api-unavailable-1920-1080.png`, `data/verification/r15/r15-real-api-unavailable-2560-1600.png`에 저장했다. 실제 API가 연결되지 않은 빈/인증 필요 화면이며 합성 자료를 사용하지 않았다.
- `01-decisions.md`에서 M17(동시 래스터 겹침/혼합)은 여전히 **제안**이다. 현재 지도 레이어 순서는 OSM → NDVI → 일조 → 등산로/AOI로 고정했지만 투명도 혼합값은 적용하지 않았다. 두 토글을 동시에 켤 수 있으나 겹치는 픽셀은 상위 일조 레이어가 가린다. 동시 가독성을 공식 동작으로 승인하려면 M17의 내부 혼합 정책 결정이 필요하다. 사용자 투명도 조절 UI는 추가하지 않았다.

## 검증 결과

| 검증 | 상태 | 근거 |
|---|---|---|
| TypeScript | **PASS** | `frontend`: `npm.cmd run typecheck` 성공. 현재 환경에서 `pnpm`은 PATH에 없고 `corepack pnpm`은 npm registry 네트워크 접근 실패로 실행할 수 없어 설치된 프로젝트 스크립트로 대체했다. |
| ESLint | **PASS** | `frontend`: `npm.cmd run lint` 성공. |
| Prettier | **PASS** | 변경 파일 포맷 후 `frontend`: `npm.cmd run format:check` 성공. |
| Vite build | **PASS** | `frontend`: `npm.cmd run build` 성공. 기존 번들 크기 경고(약 1.14MB)가 출력됐다. |
| `git diff --check` | **PASS** | whitespace 오류 없음. |
| 개발 서버 기동 | **PASS** | Vite `127.0.0.1:5175` 시작 로그 확인. 검증 종료 후 서버를 종료했다. |
| Chrome DevTools CLI 화면 열기 | **PASS** | R09 검증 기록의 IDE 번들 CLI 경로(`C:\Program Files\JetBrains\IntelliJ IDEA 2026.2.1\plugins\chromeConnect\bin\chrome-devtools.cmd`)를 확인했다. `Get-Command`/`where.exe`에서 전역 Chrome·Playwright 명령은 발견하지 못했으나, 해당 IDE CLI를 승인된 권한으로 실행해 `127.0.0.1:5175` 화면을 열었다. CLI 권한 상승 실행으로 해결되어 Playwright 설치나 대체 브라우저는 사용하지 않았다. |
| 1440×900·1920×1080·2560×1600 캡처 및 직접 확인 | **PASS** | 캡처를 직접 열어 세 해상도의 공통 레이아웃과 가로 잘림이 없음을 확인했다. 1440×900 및 1920×1080에서는 화면 높이에 따라 좌우 패널 내부에서 세로 스크롤이 필요하고, 2560×1600에서는 주요 조건 패널 내용이 화면 안에 표시된다. 원본 Figma 픽셀 대조는 수행하지 않아 디자인 비교는 PARTIAL이다. 파일 경로는 위에 기록했다. |
| 식생/일조 지표 전환 | **PASS** | 화면 버튼 전환 시 NDVI 연도·계절 컨트롤이 일조 분석 날짜 컨트롤로 바뀌고 지도 범례 및 분석 대상 요약도 해당 지표 상태로 갱신됨을 접근성 트리로 확인했다. 공개 일조 날짜가 없다는 상태를 표시했다. |
| 산 전체·개별 구간·AOI 모드 및 AOI 안내 | **PASS** | 개별 구간 모드의 지도 선택 안내와 초기화, AOI 모드의 다시 그리기·선택 초기화 버튼 및 지도 그리기 안내 상태를 확인했다. 실제 구간 선택 및 AOI 집계는 API 자료 부재로 확인하지 못했다. |
| 관리자 로그인 진입 및 복귀 | **PASS** | 분석 결과의 로그인 유도 버튼에서 기존 관리자 로그인 화면으로 이동하고 모니터링으로 돌아오는 흐름을 확인했다. 백엔드 세션 API의 500으로 화면에는 세션 확인 오류가 표시됐다. |
| 산 전환, 계절·날짜 선택, 레이어 4조합, 구간 클릭/AOI 집계·강조, 기상 표본·409 경합 | **NOT_RUN** | `/api/mountains`와 `/api/admin/session`이 Vite 프록시에서 500을 반환했고 Vite 로그에서 백엔드 `127.0.0.1:8080` 연결 실패(`ECONNREFUSED`)를 확인했다. 산·공개 자료가 로드되지 않아 연도·계절·날짜 및 래스터 입력은 비활성화됐고, 구간/AOI 지도 집계, 실자료 기상, 409 경합은 검증할 수 없었다. 합성 fixture는 사용하지 않았다. |
| 실제 관악산/북한산 NDVI·일조·기상·AOI 및 COG Range | **NOT_RUN** | API 백엔드가 실행되지 않아 실제 결과와 206 Range 요청을 조회하지 못했다. Docker 엔진에도 연결하지 않았으며 제품 DB와 격리 DB를 변경하지 않았다. |
| 지도 타일 렌더링 | **PASS** | OpenLayers 지도와 OSM 배경 타일 및 출처 표기가 브라우저 화면에 표시됐다. API 오류로 서비스 등산로 GeoJSON과 분석 레이어는 표시되지 않았다. |
| 브라우저 오류 | **PARTIAL** | 모니터링 화면은 렌더링됐고 콘솔에 프록시 API 요청 500이 기록됐다. 지도/분석 API 응답 오류 외 리소스 404 1건도 관측했으나 화면 핵심 렌더링을 막지는 않았다. |
| R09 경로·관리자 세션 회귀 | **PARTIAL** | 기존 관리자 로그인 화면 진입·복귀 UI는 브라우저에서 확인했다. 기존 경로의 실제 API/인증 성공 회귀는 백엔드 연결 거부로 미검증이다. |
| DB·migration·백엔드 | **NOT_APPLICABLE** | R15 프론트엔드 범위에서 변경하지 않았다. |
| 합성자료 사용 | **NOT_APPLICABLE** | API 응답을 합성하거나 제품처럼 표시하지 않았다. |

## 잔여 위험 및 판정

- 브라우저 캡처에서 세 해상도의 레이아웃과 비데이터 의존 UI 상호작용을 확인했다. 작은 세로 해상도에서는 패널별 세로 스크롤이 발생한다. 지도 배경은 렌더링됐으나 백엔드 연결 거부로 서비스 등산로, 실제 래스터·분석 레이어, COG Range 요청은 확인되지 않았다.
- 실제 개발 API/DB가 연결된 브라우저 세션에서 산 전환, 빈/부분 자료, COG Range 및 세션 만료를 확인해야 한다. 테스트를 위해 제품 DB에 자료를 등록하거나 공개하지 않았다.
- M17 혼합 정책은 미승인 상태로 유지했다. 겹침 동시 표출을 실제 운영에 적용하기 전에 투명도/고정 혼합을 결정해야 한다.
- **R15 PARTIAL.** 화면/API 연결의 정적 검증과 브라우저 레이아웃·비데이터 의존 상호작용은 PASS다. 실 API·실자료 통합 검증은 백엔드 미기동으로 NOT_RUN이며, Figma 픽셀 비교와 M17 혼합 승인 기준은 미결이다.
- **R16 CONDITIONAL_READY.** 위성 관리 페이지는 별도 기존 관리자 경로에서 구현을 진행할 수 있다. 다만 공통 헤더의 브라우저 회귀와 M17은 R15/R18 통합 검증 전 보완해야 한다.

## 잔여 환경·자료 연동 검증 및 최종 재판정 · 2026-12-16

앞 절은 백엔드에 연결되지 않았던 최초 확인 결과다. 아래 내용은 이후 격리 환경과 로컬 검증 산출물로 보완한 결과이며, 실제 운영 DB 검증을 뜻하지 않는다.

### 실행 환경 및 실제 자료와 fixture 구분

- Docker 엔진 읽기 전용 확인은 성공했다. `ridge-lens-r15-db` 격리 PostGIS 컨테이너만 실행 중이었고 `docker compose ps --all`에는 Compose 서비스가 없었다. 격리 DB는 tmpfs 전용 포트 `55439`이며 backend는 `local-admin` 프로필로 `8080`, Vite는 `5175`, fixture API는 `8081`에서 실행했다. 새 서비스들은 검증 후 종료했다.
- 격리 DB 신규 설치에서 Flyway V1~V20까지 기동을 확인했다. 격리 backend `GET /api/mountains`는 **200**, 비인증 `GET /api/admin/session`은 예상대로 **401**이었다. 제품 로컬 PostgreSQL 인증은 기존 설정으로 실패해 실제 DB 버전·공개 포인터·실제 관리자 세션은 **NOT_RUN**이다. 제품 DB, 볼륨, 공개자료는 변경하지 않았다.
- 브라우저/fixture API의 publication·revision·세션·기상 메타데이터는 격리용 합성 응답이다. GeoJSON, NDVI·일조 GeoTIFF/COG, 구간 통계는 기존 R11~R14 로컬 검증 파일을 읽었다. 제품 DB에 합성 데이터를 등록하지 않았다.
- 관악산 GeoJSON 291구간(`2016-12-31-gwanaksan-v1`)과 북한산 GeoJSON 523구간은 기존 원천 검증 파일을 사용했다. 북한산 fixture의 `sourceVersion` 표시는 검증용 합성 값이며 현재 공개 DB 버전으로 취급하지 않는다.

### 격리 API 및 표본 결과

| 검증 | 결과 | 근거 및 데이터 성격 |
|---|---|---|
| 공개 자료 목록 shape | **PASS (fixture)** | 관악산 2025 봄 NDVI(관측일 2025-04-26, revision 1)와 2025 가을 NDVI(2025-10-28, revision 2)가 반환됐다. 두 자료의 등산로 버전은 GeoJSON과 일치한다. asset ID·리비전·publication 상태는 fixture 메타데이터다. |
| 명시적 날짜 및 무대체 | **PASS (fixture)** | 2026-01-08 및 2026-01-09만 조회됐고 2026-01-07은 404였다. 01-08 평균 424.1774904173분, 01-09 평균 425.7937722266분, 두 날짜 모두 575분 낮 길이와 291/291 유효 구간이다. |
| 원천 COG·구간 통계 대조 | **PASS (기존 산출물 + fixture API)** | 01-08 분석 ID `de31576c…e8231e2`, 01-09 `7a7095a8…e2163c6`. 01-08 길이 가중 노출 비율은 0.7376999833이다. 값은 로컬 R12 공개 작업 디렉터리의 COG와 R11 구간 통계 파일에서 읽었고, API의 공개 리비전 1은 fixture 값이다. 기존 검증 문서의 424.1774904172분과 반올림 오차 범위에서 일치한다. |
| 산 전체 분석 요청 | **PASS (fixture)** | `scope=ALL`: 관악산 291구간 ID, `trailSourceVersion=2016-12-31-gwanaksan-v1`, NDVI 0.6692015326, 일조 424.1774904173분, 노출 0.7376999833. 응답의 분석 ID는 위 선택 원천과 일치한다. |
| 단일 구간 분석 요청 | **PASS (fixture)** | `scope=SEGMENT`, 구간 ID `1`: 선택 1개, NDVI 0.6901652582, 일조 431.7241379310분을 반환했다. |
| AOI 분석 요청 | **PASS (fixture API)** | WGS84 사각형의 응답 ID는 `1, 9, 34, 58`로 중복 없이 4개, 합산 길이는 2,222.5003m였다. NDVI 0.7131067733, 일조 409.0489003048분. 프론트 코드는 응답 `segmentIds`를 강조 집합으로 사용하지만, 이 선택을 지도에서 직접 그려 보이는 브라우저 검증은 미완료다. |
| 북한산 자료 미확보 | **PASS (fixture 응답)** | 등산로 523구간은 반환됐고 NDVI 원천 0건, 일조 날짜 0건을 반환했다. 실제 DB의 공개 여부를 입증하지 않는다. |
| NDVI·일조 Range | **PASS (fixture 콘텐츠)** | `curl.exe` Range `bytes=0-1023` 요청이 NDVI, 01-08/01-09 일조에서 모두 206과 `Content-Range`를 반환했다. 전송된 파일은 로컬 검증 산출물이다. 실제 backend 인증 콘텐츠 endpoint나 브라우저 OpenLayers 요청은 검증하지 않았다. |
| 기상 표시 | **PASS (합성 fixture 상태만)** | 화면과 API에서 기온 4.2°C(관측 08:30, 30분), 강수 0mm(08:00, 60분 누적), 신적설 미확보/최신성 미판정을 확인했다. 관측소 및 기상 표본 모두 합성이다. 운영 관측소 매핑과 저장 표본은 **NOT_RUN**이다. |

### 브라우저·레이어 재검증

- `127.0.0.1:5175` 화면을 Chrome 시크릿 세션에서 열어 좌·중·우 레이아웃, 관악산 291구간, 01-08 일조 요약 424.2분/73.8%, 합성 기상 배지를 직접 확인했다. 실제 관리자 로그인이나 제품 API 세션은 사용하지 않았다.
- 직접 확인한 캡처는 `data/verification/r15/r15-isolated-source-ndvi-1440-900.png`와 `data/verification/r15/r15-isolated-source-both-1440-900.png`다. 첫 캡처는 실제 로컬 NDVI raster 단독, 둘째는 NDVI와 일조 raster 동시 표출로 OSM이 비치고 등산로가 위에 남는 것을 확인했다. 두 래스터의 전체 동시 opacity는 승인된 M17에 따라 각 0.5다. 2560×1600 기본 레이아웃 캡처와 세 해상도 미확보 상태 캡처는 앞 절의 파일을 유지한다.
- 1440×900 및 1920×1080에서 좌우 패널 내부 세로 스크롤이 필요하고, 가로 잘림은 캡처에서 보이지 않았다. 2560×1600은 Figma 열 비율에 가깝다. Figma 원본 픽셀 대조는 **PARTIAL**이다.
- M17은 사용자 승인(2026-12-16)으로 확정했다. 구현은 두 raster가 모두 켜져 있고 로드 완료됐을 때만 각각 0.5, 나머지 단독·상대 오류 상태에서는 정상 레이어 1.0을 적용한다. OSM → NDVI → 일조 → 등산로/AOI 순서는 유지한다.
- R15 뒤늦은 raster 효과 재시작 결함을 수정했다. 부모가 render마다 새 객체를 전달해도 raster effect가 불필요하게 재생성되지 않도록 key/URL primitive를 의존성으로 사용한다. 새 탭에서 NDVI enable은 Range 206 두 건, 일조 enable은 추가 206 한 건으로 안정화됐으며 이전 반복 요청 증상은 재현되지 않았다.
- fixture를 날짜 확장 과정에서 잠시 정지한 동안 이미 열려 있던 탭이 NDVI Range를 반복 요청해 Vite에 `ECONNREFUSED`가 기록됐다. fixture를 복구한 새 세션에서는 정상 Range 요청 수가 제한됐지만, backend 중단 시 재시도 동작을 별도 계측하지 않아 장애 시 요청 억제는 **PARTIAL**로 남긴다.
- IDE Chrome DevTools CLI는 `uv_os_get_passwd returned ENOMEM`으로 다시 시작되지 않았다. `Get-Command`/`where.exe`에서 Playwright 설치도 없고 프로젝트 의존성에도 없다. 승인된 Computer Use로 시크릿 탭의 최초 render와 화면을 확인했지만, 이후 창 최소화 및 사용자 입력 감지로 추가 클릭을 중단했다. 선택 구간/AOI 직접 그리기·강조 캡처, 산 전환, 4개 raster 토글 조합, 409 복구, 실제 세션 인증은 **NOT_RUN** 또는 위 fixture API 한정 **PARTIAL**이다. Playwright나 제품 의존성을 설치하지 않았다.

### 최종 검증 상태 및 판정

| 검증 | 상태 | 결과 |
|---|---|---|
| TypeScript, ESLint, Prettier, Vite build | **PASS** | M17 및 raster effect 안정화 적용 뒤 `npm.cmd run typecheck`, `lint`, `format:check`, `build` 성공. 기존 약 1.14MB 번들 경고는 남았다. |
| `git diff --check` | **PASS** | 코드/문서 변경에서 whitespace 오류 없음. |
| 격리 backend 기동 및 기본 mountain/session API | **PASS** | 격리 V20 DB, mountains 200, 비인증 admin session 401. |
| 원천 파일 기반 NDVI·일조 통계와 fixture API | **PASS (격리 검증)** | 위 표의 표본. 공개 리비전·기상은 합성 메타데이터다. |
| Range 요청 206 | **PASS (fixture 콘텐츠)** | 로컬 실제 TIFF를 fixture가 Range로 제공. 운영 backend 경로와 브라우저 통합은 미확인. |
| 레이아웃·NDVI 단독·동시 래스터 | **PASS / PARTIAL** | 저장 캡처 및 직접 검토. 작은 높이의 내부 스크롤 및 Figma 픽셀 비교는 PARTIAL. |
| 구간/AOI 실제 지도 강조·산/날짜 UI 전환·409·운영 기상/인증 | **NOT_RUN** | fixture endpoint 계산만 확인. Chrome 상호작용 창 복구 제한과 실제 DB 연결 부재. |
| 실제 제품 DB 및 공개 자료 변경 | **NOT_RUN** | 로컬 DB 인증 실패. 격리 테스트만 실행했고 제품 DB·볼륨·마이그레이션은 변경하지 않았다. |

- **R15 PARTIAL.** 정적 검사, 격리 backend/API, 실제 로컬 원천 산출물 기반 fixture 계산/Range, NDVI-only 및 동시 표출 캡처는 PASS다. 운영 DB·인증·기상과 구간/AOI 실제 브라우저 조작은 확인되지 않았다.
- **R16 CONDITIONAL_READY.** 기존 위성영상 관리 화면/관리자 인증 경로를 재사용해 별도 구현에 착수할 수 있다. 운영 DB publication 및 관리자 인증 검증과 구간/AOI 지도 조작은 R18 또는 운영 적용 전 남은 통합 조건이다. R16 구현은 이번에 시작하지 않았다.
- 테스트용 Vite, fixture, isolated backend 및 tmpfs PostGIS는 검증 후 종료한다. Compose 서비스는 구동하지 않았고 Docker volume을 삭제하지 않았다.
