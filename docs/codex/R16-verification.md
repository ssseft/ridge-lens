# R16 위성영상 관리 검증 결과

2026-12-16 · #34 · `feat/#34-satellite-management` · dev `7f0c877` (#39 병합, #33 화면 포함)

**구현 완료 · 격리 검증 PASS · 운영 연동 PARTIAL · R17 CONDITIONAL_READY**

## 구현 범위

- Figma 8:925의 계절별 보유 영상, 신규 위성영상 검색, 영상 상세, 분석 적용 과정과 공통 관리자 헤더를 연결했다. 산과 실제 계절 연도별로 보유본을 묶고 해당 계절의 공개본을 우선 표시한다. 복수 자료는 상세 선택에서 구분한다. 연도 초기값은 보유 목록의 첫 연도이며 보유본이 없으면 서버의 KST 기본 연도를 사용한다. 선택 후 다른 연도나 계절로 대체하지 않는다.
- 영상 후보의 관측일(KST), 플랫폼, 장면 구름량, 밴드, WGS84 경계 상자, 영상 식별자와 미리보기를 표시한다. AOI 품질은 검사 전 미확인으로 둔다. 후보 저장, NDVI 등록, 작업 성공, 검수, 공개를 분리했다. 실제 공개 NDVI는 OpenLayers GeoTIFF로 그린다. 미등록 후보에는 지도 이동을 제공하지 않는다.
- M18 승인에 따라 기존 GET은 캐시 조회만 한다. 외부 검색과 후보 저장은 관리자 POST로 이동했다. 양끝 포함 366일, 산의 등록 AOI, 100건씩 최대 10페이지, 연결 5초·요청 12초, 자동 재시도 없음. 페이지마다 동일 출처와 요청 방식, 반복 커서를 검사한다. 건별로 원천과 산 연결을 함께 저장한다. 중단 시 이미 저장된 항목은 유지한다. 브라우저에서 입력을 바꾸어도 진행 중인 서버의 쓰기가 취소되지는 않는다.
- 기존 V13, 관리자 세션과 CSRF, monitoring-sources, multipart 래스터 등록, NDVI 작업 요청 및 재시도, 기존 검수 화면과 공개 지도 계약을 재사용했다. 스키마, Worker, 계산·품질 기준, 공개 정책, 의존성과 환경변수 기본값 변경 없음. 상세 계약은 [04-data-api-contract.md](04-data-api-contract.md)의 R16 항목을 참조한다.
- Python `analysis.refresh_season`은 버전에 래스터 해시를, tile_key에 [provider, collection, item_id]의 공백 없는 JSON SHA-256을 기록한다. 버전 접두어만 비교하던 보유 조회로는 이 자료가 누락되어 해당 형식에 한해 원천 키를 대조했다. 기존 버전은 영상 ID 일치 또는 하이픈 접두어를 문자 그대로 확인한다. 같은 산에 연결된 후보만 사용하며 날짜로 추정하지 않는다. 확정 집계·스냅샷은 변경하지 않았다.

## 변경 파일

| 위치 | 내용 |
| --- | --- |
| frontend/src/pages/satellite/SatellitePage.tsx, satellite.css | 보유 카드, 상세, 분석 상태, 수동 등록과 작업·검수 연결 |
| 같은 폴더 SceneSearch.tsx, Preview.tsx | 검색·캐시, 취소, 페이지 이동, 썸네일·NDVI |
| frontend/src/pages/admin/AdminPage.tsx, frontend/src/app/App.tsx | 공통 메뉴, 산과 정확한 공개본 전달 |
| frontend/src/features/monitoring/sources.ts, EnvironmentMonitor.tsx | 공용 계약, 지정 영상 사용 및 공개 버전 변경 차단 |
| frontend/src/features/raster/NdviRegistration.tsx | 등록 중복 억제, 선택 산과 manifest 대조 |
| backend/src/main/java/org/ridgelens/stac/controller/StacController.java, stac/service/StacService.java | M18 읽기와 쓰기 분리, 공급자 페이지·오류 처리 |
| backend/src/main/java/org/ridgelens/raster/repository/RasterRepository.java | 기존 Python 원천 키 대조 |
| backend/src/test/java/org/ridgelens/stac/service/StacServiceTest.java | 로컬 HTTP와 격리 PostGIS 회귀 |
| docs/codex/01-decisions.md, 04-data-api-contract.md, R16-verification.md, progress.md | 승인·조회 계약과 근거 |

## 검증 근거

제품 DB와 분리한 PostGIS 17-3.5 tmpfs에 기존 Flyway V1~V20을 설치했다. 관리자 계정, 산 AOI, 테스트 등산로와 게시 상태는 격리용이다. 외부 STAC 요청 없이 로컬 응답을 사용했다.

| 상태 | 구분 | 결과 |
| --- | --- | --- |
| PASS | 보관 STAC 응답을 실제 Spring에 재생 | `data/verification/11-12-source/spring.json` 23건. 기본 sentinel-2-l2a에 다른 컬렉션을 반환하면 FAILED/INVALID 및 저장 0건. 격리 설정만 sentinel-2-c1-l2a로 맞추고 2025-03-01~05-31을 두 번 요청해 각각 COMPLETE 23건, 캐시 total 23, limit 10에서 10건 |
| PASS | 관리자 HTTP | 익명 POST 401, 정상 로그인 200, CSRF 누락 403, 인증·CSRF 포함 200, 공개 GET 200, 기간 초과 400 |
| PASS | 실제 파일과 격리 등록 정보 | 기존 `gwanaksan-S2B_T52SCG_20250426T021532_L2A-ndvi.tif`의 실제 SHA-256, EPSG:32652 및 경계로 테스트 manifest 구성. GeoTIFF 복사본 등록 2회와 NDVI 분석 요청 2회가 모두 200, 같은 작업 ID 한 건 QUEUED. 최종 monitoring-sources에서 봄 2025, S2B_T52SCG_20250426T021532_L2A, REGISTERED, 지도 URL 없음. 자동 공개 없음 |
| PASS | 합성 HTTP 및 SQL | KST 자정, 종료 다음 날 제외, 구름량 0, 기간 상한, 상대 next와 POST merge, 두 페이지 중복, 순환, 외부 출처, 403·429·부분 실패, timeout 1회, 10페이지 제한, 재저장·다른 산 제외, Python 형식 키와 산 연결 확인 |
| PASS | Chrome 격리 UI | 검색 12건 중 10+2 페이지, 캐시 다음 페이지 2건, 후보 상세와 미등록 지도 차단. 403 안내, 빈 결과 및 느린 이전 응답 차단. 연도 변경 후 미확보, 북한산 전환 시 과거 행 0개. 세션 401 재로그인 안내 |
| PASS | 합성 작업 상태 | 최초 동일 이벤트 연속 클릭에서 2건 전송을 재현했다. 즉시 잠금 수정 후 두 번 클릭에서 1건, 대기→실패 원인→재시도→성공·검수 대기까지 누계 2건. 산 불일치 manifest 차단, 올바른 산의 이중 제출은 1건 |
| PASS | 실파일 + 합성 공개 메타데이터 | 관악산 봄 2025-04-26과 가을 2025-10-28 NDVI 렌더링. 가을 선택 시 요청/응답 assetId `13882e0c-6437-3327-8bfc-e9ab5be942a0` 일치, 291개 구간과 화면 평균 0.72 확인. 공개 revision을 바꾼 모의 응답은 재선택 안내. 실제 운영 공개 이력은 검증 대상에서 제외 |
| PASS | FE | frontend에서 `npm.cmd run typecheck`, `lint`, `format:check`, `build` 순으로 기존 스크립트 실행. 빌드 시 메인 청크 약 1.15 MB 경고 |
| PASS | BE | backend에서 격리 RIDGELENS_TEST_PG_URL을 지정해 `.\gradlew.bat --offline spotlessJavaApply spotlessCheck build`. JUnit 36건, 신규 5건 포함. 기존 RasterService의 deprecated API 컴파일 알림이 있다. 실패·건너뜀 0건 |
| PASS | Git | `git diff --check`. 캡처 및 임시 서버는 Git 제외 data 하위 |
| PARTIAL | 실제 자료 범위 | 실제 등록 총량과 양 산의 운영 공개본을 확인하지 않았다. 북한산 미확보, 여름 등록본, 겨울 빈 카드, 계정, 공개 리비전과 작업 전이는 시나리오용이다. 실제 보유 여부로 해석하지 않는다 |
| NOT_RUN | 외부·운영 | 실시간 공급자 검색, 외부 썸네일 다운로드, 밴드 수집, Worker 신규 계산과 실검수·공개·복원, 제품 DB 변경은 하지 않았다 |

## 화면 검토

Chrome DevTools CLI로 세 크기를 캡처해 직접 확인했다. 파일은 `data/verification/r15-isolated/`에 있다. R15의 기존 격리 서버를 별도 파일로 확장했고 브라우저에는 기존 NDVI와 합성 게시·작업 정보를 함께 표시했다.

| 화면 | 좌 / 우 패널 너비(px) | 헤더 높이(px) | 파일 |
| --- | --- | --- | --- |
| 1440×900 | 986 / 355 | 84 | r16-1440.png |
| 1920×1080 | 1316 / 473 | 90 | r16-1920.png |
| 2560×1600 | 1755 / 631 | 120 | r16-2560.png |
| 가을 지도 | 환경 모니터링 | 120 | r16-map.png |

2560 시안의 1756 / 632px와 각 1px 차이다. 보유 패널은 673px로 시안보다 약 17px 낮다. 초기 로고 세로 확대를 수정했다. 세 화면에서 문서 너비와 뷰포트가 일치했고, 아래쪽 검색 결과와 등록은 세로 스크롤로 접근한다. 시안 예시 위성영상은 실제 NDVI 또는 미제공 안내로 대체했다. 캐시 조회·상태·검수 경로를 추가하고 내부 식별 정보는 접었다. 픽셀 단위 자동 비교는 하지 않았다.

## 운영자 실행 순서와 인계

1. 배포 시 백엔드와 화면을 함께 갱신한다. 기존 GET으로 외부 동기화를 기대한 클라이언트는 세션과 CSRF를 갖춘 POST로 이전한다. 실제 카탈로그와 기존 자료의 컬렉션이 일치하는지 먼저 확인한다. 검색 기간을 줄이면 상한·부분 오류 후 재수집 범위를 좁힐 수 있다.
2. 화면에서 산·기간·선택 구름량으로 후보를 저장하고 상세에서 red/nir/scl 및 영상 범위를 확인한다. **밴드 수집과 NDVI 파일 생성은 기존 수동 CLI 단계**다. 브라우저용 원격 실행 API가 없으므로 화면에서 완료로 표시하지 않는다. CLI는 선택한 단일 장면을 강제하지 않고 같은 산의 저장된 기간·계절 후보를 품질 평가한다. 여러 컬렉션이 섞이면 실행 전 대상과 밴드 메타데이터를 확인한다.
3. 외부 사용과 대상 환경 쓰기 승인 후 기존 Python 환경에서 psycopg 접속 환경, 승인 품질 하한, 새 출력 경로를 준비한다. 아래 예시의 환경변수는 실행자 입력값이다. 끝 시각은 미포함이다. 비밀번호는 기존 로그인 프롬프트로 입력한다.

```powershell
python -m analysis.refresh_season --mountain-id $mountain --season spring --season-year 2025 --start 2025-03-01T00:00:00+09:00 --end 2025-06-01T00:00:00+09:00 --minimum-quality $approvedQuality --out $newOutput --api http://localhost:5173/api/ --admin $admin
```

4. 품질 통과 시 기존 CLI는 등록과 구간 분석 요청까지 수행한다. 별도로 준비한 자료만 화면의 manifest·GeoTIFF 등록과 분석 요청을 쓴다. 대기·실행은 새로고침으로 확인하고 실패·취소는 사유 확인 후 재시도한다. 최근 작업 조회는 전체 100건이며 장기 이력은 누락될 수 있다. 작업 성공 후 검수 및 공개는 기존 운영 관리에서 별도로 수행한다.
5. R17의 기존 운영 관리 연동은 착수할 수 있다. 실제 공급자 접근, 원천별 품질과 수집, Worker 완료 및 검수·공개 후 지도 대조는 운영 전 확인한다. 동일 산 검색 잠금은 서버 인스턴스 단위이고 여러 인스턴스의 중복 외부 호출까지 막지 않는다. 이번 범위에서 서비스 계정·정기 실행·자동 공개는 추가하지 않았다.
