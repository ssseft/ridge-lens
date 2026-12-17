# R11 일일 누적 잠재 직사 일조 검증

기준은 `dev` `3cf10f3771f6df005832cc863deeadcb8984e1ec`, 이슈 #30의 R11 범위다. 기존 시간대·경로 분석, 봉인 스냅샷 및 확정 집계의 API와 저장 의미를 유지한다.

## 구현 및 계약

| 관리자 GET | 입력 | 응답 |
| --- | --- | --- |
| `/api/admin/mountains/{mountainId}/daily-sunlight/dates` | 산 ID | 현행 구간 집합의 정확한 하루 결과 이력과 날짜별 공개 상태. 최신 날짜순 |
| `/api/admin/mountains/{mountainId}/daily-sunlight?date=YYYY-MM-DD` | 산 ID, KST 날짜 필수 | `publicationStatus`, `qualityStatus`, `analysisId`, `publicationRevision`, `daylightMinutes`, `source`, `rasterStatus`, `summary`, 문자열 구간 ID로 묶은 `segments` |

미인증 401, 존재하지 않는 산 404, 날짜 오류 400. 자료가 없으면 200과 `UNAVAILABLE`이며 현재 구간/길이 및 null 지표를 반환한다. 기존 exact-window 통계는 `LEGACY` 상태에서 공식 수치를 비운다. 활성 포인터와 공개 메타데이터의 버전 또는 현재 등산로 서명이 다르면 `VERSION_MISMATCH`다. 공개된 날짜도 완전한 자료가 있는 구간의 범위에 따라 `READY`, `PARTIAL`, `UNAVAILABLE`을 반환한다. 지표는 날짜와 산을 바꾸지 않으며 상세 조회는 같은 읽기 트랜잭션에서 공개 버전과 통계를 확인한다.

기존 Python 엔진은 `Asia/Seoul` 자정부터 다음 자정까지 슬롯별 샘플 중점의 태양 위치를 구한다. 낮 길이는 동일 시각에서 실제 기하학적 태양 고도(`elevation`)가 0°보다 높은 샘플의 분 합계다. `analysis/sunlight.py`는 이미 계산한 각도를 사용해 `daylightMinutes`만 manifest에 추가한다. 분석 ID 입력, 슬롯 계산, 경사면·가림 알고리즘과 구간 집계는 기존 것을 사용한다. 실자료 검산의 설정은 EPSG:32652, 30m 격자 및 버퍼, 10km 가림, 2° 방위, 5분 간격이다. 현행 Worker의 새 작업은 기존 EPSG:5179 경로를 유지한다.

구간 일조는 완료된 하루 밴드의 버퍼 평균이다. 공간 커버리지 1인 구간만 공식 평균에 포함한다. 부분 버퍼에 대한 승인 기준이 없어 해당 구간은 커버리지와 `PARTIAL`을 제공하고 공식 평균을 null로 둔다. 유효 0은 그대로 유지한다. 산별 평균은 `Σ(유효 구간 일조 × 구간 길이) / Σ(유효 구간 길이)`, 노출 비율은 해당 일조 분을 낮 길이로 나눈다. 유효 길이 비율과 구간 수를 함께 반환한다. 낮 길이 또는 유효 길이가 0이면 해당 분모를 쓰는 지표는 null이다. 잠재 직사 일조는 지형 모의값이며 관측 일조나 실제 기상과는 별도 지표다.

`AnalysisJobs`는 정확한 하루 요청에 메타데이터 버전을 포함하고 동일한 성공 작업을 재사용한다. `AnalysisPublication`과 `DailySunlightPublication`은 기존 검수·리비전·파일 체크섬·복원 경로에 하루/24슬롯의 경계, 산·분석 ID, 지형·격자 DSM·원천 타일·등산로 체크섬, 산출 통계 및 DB 일치 검사를 추가한다. 기존 통계 PK와 `ON CONFLICT DO NOTHING`을 재사용하며 값이 다른 기존 행을 발견하면 게시를 중단한다. 운영 공개 정보는 기존 `analysis_publications.target.daily` 및 이력에 기록된다. V8/V12 테이블을 재사용하므로 신규 마이그레이션과 환경변수는 없다.

## R12 연동 조건

동일 산·SimulationDate의 `analysisId`, `publicationRevision`, 지형 버전 및 manifest SHA-256, DSM SHA-256·원천 버전, 구간 서명·파일 SHA-256, `source.totalSha256`을 파일 등록과 공개 검증의 기준으로 사용한다. 내부에서는 해당 리비전 target의 job과 시도 토큰이 검수된 파일 위치를 결정한다. 새 조회의 `rasterStatus`는 검수된 통계의 경우 `NOT_REGISTERED`다. R12에서 검증할 원본은 `total.tif`이며 단위 min, NaN NoData, 밴드 1 `sun_minutes`, 밴드 2 `confirmed_sun_minutes`, 밴드 3 `valid_minutes`다. 기존 GTiff를 COG로 변환할 때 변환본 SHA-256과 원본 SHA-256을 구분하고, 지도와 통계가 같은 공개 리비전을 가리키는지 확인해야 한다.

## 검증 결과

| 상태 | 검증 | 결과 |
| --- | --- | --- |
| PASS | 기존 사계절 계산 재현 | 기존 terrain으로 `python -B -m analysis.sunlight`를 실행했다. 날짜/낮 길이는 2026-01-08 **575분**, 03-20 **720분**, 06-21 **875분**, 09-23 **720분**. 분석 ID 4/4와 기존 24슬롯 및 합계 래스터(격자·밴드·값·NoData) **100/100** 일치. Windows의 PostgreSQL용 PROJ 환경변수 충돌을 Python 재현 프로세스에서 해제한 뒤 통과 |
| PASS | 실제 관악산 자료 복제 검산 | 기존 DB 사본의 legacy 창 291구간을 검증 JSON과 대조했다. 기존 DB ID `6e4c0f7727263affec904f1128641046063d6c1a7360d80f425e2d144df15b10`과 현행 파일 ID `de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2`는 별도다. 과거 구간 파일을 그대로 사용했고 새 분석 ID로 검수 공개한 복제 DB와 HTTP의 291개 평균이 일치했다. 총/유효 99,819.6851m, 100%, 산별 길이 가중 424.1774904172449분, 노출비 0.737699983334339. 독립적으로 PostGIS 길이와 파일 평균의 곱을 합산해 대조 |
| PASS | 날짜·산·인증·자료 누락 | 실제 HTTP 401, CSRF 403, 없는 산 404, 잘못된 날짜 400, 관악산 미보유 날짜 200/UNAVAILABLE, 북한산 523 구간·일일 목록 빈 값 확인. 공개 전 LEGACY에는 공식 수치가 없고 기존 API는 계속 반환 |
| PASS | 공개·무결성 | 미검수 publish 409, 슬롯 파일 변조 검수 409, 잘못된 리비전 409, 검수→공개→legacy 복원→재공개. 통계 291행 중복 없음. 구간 원천 서명을 격리 DB에서 바꾸었을 때 VERSION_MISMATCH와 공식 수치 차단. 동일 조건 QUEUED 및 SUCCEEDED 작업 ID 재사용도 HTTP에서 확인 |
| PASS | 0·NoData·부분·가중 | JUnit 100m×120분과 300m×360분 및 부분 100m → 300분·유효 길이 80%·노출비 50%(낮 600분). 유효 0은 숫자, 낮 0의 비율 및 NoData와 빈 모집단은 null. 분석 프레임 검증은 파일 일부 손상 검수와 기존 Python 시간·NoData 단위 테스트를 포함 |
| PASS | Flyway·회귀 | 격리 PostgreSQL 18.6/PostGIS에서 V1~V20 신규 설치(기존 통합 테스트), 별도 HTTP DB에 V1~V19 설치 후 V19→V20 및 Flyway validate. 업그레이드 전후 등산로 814·일조 7,798행 지문 동일. 기존 확정 집계/봉인·검수 경로 회귀 JUnit 통과. 공개·복원 과정의 기존 09:00–10:00 산별 응답 일치, 기존 개별 구간 환경 컨텍스트 HTTP 일조 분석 ID 확인 |
| PASS | 빌드·테스트 | `gradlew.bat --offline spotlessApply spotlessCheck build`, `RIDGELENS_TEST_PG_URL` 격리 DB로 JUnit 22건(실패·건너뜀 0). `python -B -m unittest analysis.test_sunlight analysis.test_segment_sunlight` 3건 통과. `git diff --check` 통과 |
| PARTIAL | Worker 실제 실행 범위 | 실제 과거 산출물의 사본과 새 manifest를 격리 작업의 결과 형태로 적재하여 검수/공개를 HTTP로 검증했다. 새 원천 업로드→Worker 큐 소비→일일 계산 전체 연결은 별도로 실행하지 않았다 |
| NOT_RUN | 운영·R12 | 운영 DB에 적용·검수·공개하지 않았다. 해당 DB의 마지막 기준은 R10 읽기 전용 V19 관측이다. 북한산 전체 일조 원천 검산은 하루 결과가 없으므로 미수행. COG 등록/Range 및 지도 연결은 R12 이후 범위 |

격리 자료·실행 증거는 `data/verification/r11-isolated/`의 `http-audit.py`, `v19-fingerprint.txt`, `flyway19.log`, `http-app.log`, `computed/<analysisId>/sunlight.json`에 있다. 소스의 행 단위 해시와 검수 결과는 운영 DB와 분리된 자료다.

**판정** — R11 구현 및 실자료 복제 검증 완료. R12는 별도 요청 시 격리 환경에서 착수 가능하다. 공개 대상은 실제 적용 시 현재 산·원천 버전과 작업 파일을 대조한 뒤 검수해야 하며 실제 DB 적용은 M19 별도 승인 대상이다.
