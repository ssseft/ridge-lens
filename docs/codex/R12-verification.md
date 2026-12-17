# R12 일일 잠재 직사 일조 래스터 검증

기준 브랜치는 `feat/#30-daily-sunlight-analysis`, R11 커밋은 `be64cf0`이다. 이슈 #30 중 일일 래스터의 작성, 검수, 공개, 조회 및 기존 API 회귀를 검증했다.

## 구현 및 저장 계약

- `analysis/daily_sunlight_cog.py`는 기존 일일 `total.tif`에서 DEFLATE COG를 만들고 모든 밴드의 픽셀, CRS·affine·NoData·단위, 유효 시간 및 일조 분 범위를 대조한다. 내부 overview는 생성하지 않아 별도 재표본화가 없다. NaN과 유효한 0을 구분하고, 일조 계산과 구간 집계에는 기존 Python 엔진을 쓴다.
- `analysis/operations_worker.py`와 `AnalysisJobs.java`는 정확한 KST 하루의 새 작업에서 원본과 함께 `daily-raster/sunlight.tif`, `daily-raster/raster.json`을 생성해 Worker의 기존 체크섬 목록에 포함한다. 작업 키에 `dailyRasterVersion`을 포함해 R11 완료 작업과 구분하며 동일한 R12 작업은 기존 중복 제거 규칙을 사용한다.
- `DailySunlightPublication.java`와 `DailySunlightRasterFiles.java`는 검수·공개·복원에서 원본/COG SHA-256, 작업·산·날짜·분석 ID, 지형·DSM·등산로와 픽셀 격자 연결을 검증한다. 공개 파일은 기존 작업 시도별 `published/{job}/{token}` 디렉터리에 두고, 통계와 COG 메타데이터는 하나의 `analysis_publications.target.daily` 및 리비전에 기록한다. 검수되지 않은 작업, 깨진 파일 또는 이전 리비전의 URL로 공개 자산에 접근할 수 없다.
- `raster_assets`의 등록은 NDVI 관측일·계절 및 기존 공개 콘텐츠 계약을 사용한다. 일일 일조는 기존 운영 파일 등록·검수·공개 경로와 NDVI의 HTTP Range 전송 코드를 재사용해 산·날짜별 두 번째 활성 포인터를 만들 필요를 줄였다. 새 DB 마이그레이션·테이블·환경변수는 없다.
- `SunlightController`, `DailySunlightService/Repository/Response`는 기존 일일 상세와 동일한 활성 분석 및 원천 구간 서명에서 래스터를 선택한다. 래스터 체크섬은 공개본의 검수 작업 결과 목록과도 일치해야 한다. `RasterContent.java`의 기존 NDVI·일조 공통 전송 경로를 사용해 요청받은 구간의 바이트만 전송한다.

## HTTP 계약

| API | 응답과 선택 조건 |
| --- | --- |
| GET `/api/admin/mountains/{mountainId}/daily-sunlight?date=YYYY-MM-DD` | 기존 R11 통계와 `rasterStatus`, `raster` 제공. `raster`에는 같은 분석 ID·리비전으로 고정된 콘텐츠 URL과 COG 메타데이터가 있다. |
| GET `/api/admin/mountains/{mountainId}/daily-sunlight/raster?date=YYYY-MM-DD` | 래스터 전용 상태·메타데이터와 산, 실제 분석 날짜, 분석 ID, 공개 리비전, 원천 참조를 반환한다. |
| GET `/api/admin/mountains/{mountainId}/daily-sunlight/raster/content?date=YYYY-MM-DD&analysisId=…&revision=…` | 현재 공개 버전의 파일만 읽고 SHA-256을 대조한다. 전체 200, 단일 유효 Range 206, 잘못된 Range 416 및 `Content-Range: bytes */<size>`, 미공개·파일 누락 404, 현재 공개본과 다른 버전 또는 체크섬 불일치 409. 관리자 세션 401과 `Cache-Control: no-store`를 적용하고 SHA-256을 강한 ETag로 사용한다. |

공개 통계에 COG가 연결되어 있고 파일이 존재하며 크기가 같을 때 `READY`다. `NOT_REGISTERED`는 COG 없는 R11 검수본, `UNAVAILABLE`은 공식 공개 일조 없음, `FILE_UNAVAILABLE`은 COG 참조는 있으나 해당 작업 또는 파일이 유효하지 않은 상태다. `raster`와 콘텐츠 URL은 READY에서 제공한다. 콘텐츠를 받을 때는 각 요청에서 실제 파일의 SHA-256을 다시 확인한다. 파일이 정상일 때 픽셀 0은 수치로 유지된다.

메타데이터는 `format`, `analysisId`, `simulationDate`, `daylightMinutes`, `originalSha256`, `sha256`, 크기, CRS, extent, affine, 픽셀 해상도와 순서가 있는 세 밴드를 제공한다. 단위는 min, NoData는 NaN이다. 지도 일일 일조는 1번 밴드 `sun_minutes`를 사용한다. 2번은 `confirmed_sun_minutes`, 3번은 `valid_minutes`다. 기존 시간창 일조 조회와 NDVI의 URL·권한을 유지했다.

## 실자료 검산

### 관악산 2026-01-08 기준 산출물

- 분석 ID `de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2`, 지형 버전 `dd9092e571fb2dcd0179c8eeb43e8bfac752ba7b074af611b8213ce8b9d35556`. 격리 HTTP의 291구간 전부가 동일 분석의 파일 통계와 일치했다. 유효 길이 99,819.6851m(100%), 낮 길이 575분, 길이 가중 평균 424.1774904172449분, 비율 0.737699983334339.
- EPSG:32652 / 30×30m / 243×206셀, extent `[315270, 4143150, 322560, 4149330]`. 원본 SHA-256 `0189ca23f15f86303cb6427a44fdd7f6904c00b8311939bd7339615a8b6b3315`, COG SHA-256 `1aa3314090426099297f39bfd4ae2401dbacbc403964d5660c7811f457d58b51`, 23,738바이트. 원본과 COG의 3개 밴드 전체가 일치했다.

| 표본 중심 좌표 (EPSG:32652) | 원본과 COG의 세 밴드 (분) |
| --- | --- |
| 320985, 4148445 | 0, 0, 1440 |
| 315285, 4149315 | NaN, NaN, 0 |
| 319905, 4146165 | 575, 575, 1440 |

별도의 Worker 연동 사례는 관악산 **2026-01-09**다. 원천 DSM 2개 업로드, INTAKE→등록, SUNLIGHT 큐·계산·COG, 검수·공개, 인증된 206까지 성공했다. EPSG:5179의 작업 결과 `7a7095a801d1872a460f53c02dac87ee2cb97b9d5da73dbda0012beb0e2163c6`에서 291구간과 길이 가중 425.7937722265926분을 확인했다. 날짜와 격자가 별개인 이 결과를 1월 8일의 기준값에 사용하지 않았다.

## 검증 상태 및 적용

| 상태 | 검증 결과 |
| --- | --- |
| PASS | 관악산 기준 원본–COG CRS·Extent·3밴드 전체 픽셀 및 NaN 보존, 유효 0과 모의 일조 분 범위 확인. 북한산 미확보 응답 확인 |
| PASS | 격리 HTTP에서 미인증·공개 전 차단, 200 전체 SHA, 206의 시작·끝·suffix 바이트, 416, ETag와 캐시 정책 확인. 검수·공개·복원 이후 통계와 래스터 리비전 일치, 이전 URL 거부, 파일 손상과 분석 날짜 불일치 차단 |
| PASS | 실제 DSM 사본을 통한 전체 운영 흐름. 기존 NDVI 실제 COG 등록·미공개 차단·공개 목록 및 206 바이트, 기존 시간대 일조 응답, 구간 통계 및 경로/스냅샷 회귀 확인 |
| PASS | 격리 Flyway V1~V20 신규 설치, 기존 업그레이드 회귀 포함. `gradlew.bat --offline spotlessCheck build` JUnit 23건(실패·건너뜀 0). COG/일조/구간/NDVI Python unittest 12건 통과. |
| NOT_RUN | 운영 DB·작업 공개 및 실제 지도 브라우저 표시. 래스터 토글·범례는 R15 범위다. |

검증 근거는 `data/verification/r12-isolated/http-audit.py`, `http-final.log`, `worker.log`, `fixture-cog-final/raster.json` 및 격리 작업 디렉터리 `data/ops-r12/`에 보관했다. 원본 검산 명령은 `python -B -m analysis.daily_sunlight_cog --sunlight-manifest <sunlight.json> --out <새 디렉터리>`다.

운영 적용에서는 백엔드와 Worker를 함께 갱신하고 기존 작업 볼륨을 유지한다. COG가 없던 R11 공개본은 구간 통계를 계속 제공한다. 동일 날짜의 래스터가 필요하면 R12 작업으로 다시 검수·공개한다. 배포 DB 변경은 M19 절차를 따른다. 콘텐츠 요청마다 파일 SHA-256을 확인하므로 파일이 커질 때는 실제 Range 호출 부하를 계측할 필요가 있다.

**판정** — R12 구현 및 격리 검증 완료. R13은 별도 요청 후 착수 가능하며 AOI 경계 및 포함 기준(M11), 정식 집계 모집단(M15)에 관한 명세 결정을 적용해야 한다.
