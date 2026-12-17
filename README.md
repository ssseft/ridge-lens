# RidgeLens · 리지렌즈

RidgeLens V2는 관리자가 산별 공간 자료와 분석 작업을 관리하고, 검증된 자료에 근거해 등산로 구간의 계절별 환경 정보를 제공하는 WebGIS다. 겨울에는 결빙 관련 지표, 여름에는 열 노출 관련 지표를 안내하며 봄·가을에도 해당 시점의 기상과 지형 조건을 반영한다. 분석 결과는 자료의 품질과 검증 수준을 함께 표시하며, 검증되지 않은 수치로 위험 확률이나 안전을 보장하지 않는다.

개발 기준과 순서는 [V2 R00~R16 명세](docs/codex/README.md)를 따른다. 각 요청에서 지정한 단계만 수행하고, 실제 코드·자료·검증 결과를 기준으로 작업한다. 계절별 대표 위성영상은 목표 계절과 실제 관측 계절·연도를 구분하며, 과거 자료 탐색은 V2 정책에 따라 단계적으로 확장한다. 단계별 실제 결과와 미수행 항목은 [진행 기록](docs/codex/progress.md)에 남긴다.

## 로컬 실행 · Windows PowerShell

Docker Desktop을 Linux 컨테이너 모드로 시작한 뒤 저장소 루트에서 실행한다. `.env`가 이미 있으면 기존 값을 사용한다.

```powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
```

- 화면은 [http://localhost:5173](http://localhost:5173)에서 열 수 있다. 기본 배경지도는 OpenStreetMap이며, 브라우저에서 타일 서버에 연결할 수 있어야 한다.
- 산 목록은 Vite 프록시를 거쳐 [http://localhost:5173/api/mountains](http://localhost:5173/api/mountains)에서 조회한다. 처음 생성한 DB에는 Flyway가 관악산을 등록한다. 산이 없는 DB에서 API는 `[]`를 반환하며 화면에는 ‘등록된 산이 없습니다.’가 표시된다.
- 산을 추가하려면 `mountains` 테이블에 고유 ID, 표시 이름, WGS84 경도·위도를 등록한다. 등산로가 등록되면 화면은 선택한 산의 전체 구간을 지도에 맞춘다. 등산로가 비어 있으면 산 대표 좌표를 표시한다.
- 화면과 API 포트를 변경하려면 `.env`의 `FRONTEND_PORT`를 수정한다. Compose 네트워크의 백엔드와 DB는 내부에서 통신한다.
- Windows에서 `docker` 명령을 찾을 수 없으면 Docker Desktop 설치 경로의 `resources\bin`을 PowerShell의 `$env:Path`에 추가한다.

```powershell
curl.exe -fsS http://localhost:5173/api/mountains
'SELECT PostGIS_Full_Version();' | docker compose exec -T db sh -c 'exec psql -U $POSTGRES_USER -d $POSTGRES_DB -v ON_ERROR_STOP=1'
docker compose down
```

`docker compose down`은 컨테이너와 네트워크를 정리하고 DB 볼륨은 유지한다. 원본 GIS 자료는 Git에서 제외되는 루트 `data/`에 둔다.

### 실제 분석 데이터와 개발 환경 복원

공통 Compose는 새 named volume에서 Flyway V1~V22를 적용한다. 초기 산 정보가 등록되며 등산로·래스터·분석 이력은 자료 적재 또는 백업 복원을 통해 준비한다.

복원한 볼륨을 쓰는 PC에서는 Git에서 제외되는 `compose.override.yaml`에서 `postgis-data`, `raster-data`, `operations-data`를 각각 `external: true`와 해당 볼륨의 `name`에 매핑한다. 이 파일이 있으면 일반 `docker compose up -d --build --wait`가 로컬 볼륨을 사용한다. 공통 설정만 확인할 때는 `docker compose -f compose.yaml config --quiet`를 실행한다.

### 환경 모니터링 시연

1. `docker compose up -d --wait` 후 첫 화면 우측 **시연 안내** 순서대로 진행한다. 관리 기능을 쓰려면 **관리자 로그인 후 시연 시작**을 선택한다. 시연용 복사본에서는 `/api/mountains`에 관악산과 북한산이 모두 나타난다. 산이 하나만 보이고 등산로가 0건이면 DB를 초기화하지 말고 위의 볼륨 연결을 확인한다.
2. **식생환경 → 공개 영상 선택**에서 실제 보유 시기를 누른다. 12월은 이듬해 겨울에 속하며 해당 영상이 없으면 자동으로 다른 시기를 선택하지 않는다. 관악산은 2025년 봄 → 여름 → 가을과 2026년 겨울, 북한산은 2025년 봄 → 여름 → 가을과 2026년 겨울을 선택할 수 있다. 관악산 여름·겨울은 마스크 미확인 참고 영상이다. 북한산의 길이 가중 평균 NDVI는 봄 0.629, 여름 0.774, 가을 0.727, 겨울 0.339다. 겨울은 523개 구간 중 522개에 값이 있으며, 자료가 없는 한 구간은 결과에서 별도로 표시한다.
3. 지도 선을 클릭하면 개별 구간을 조회한다. **관심 영역**에서는 세 지점 이상을 클릭하고 첫 점을 다시 누른다. 교차하는 구간 전체를 집계한다. **분석 대상 초기화**로 전체 결과로 돌아간다. **NDVI 식생 래스터**를 켜면 관측 영상이 겹쳐진다.
4. **일조환경 → 일조 분석 날짜**를 선택하고 **일조시간 래스터**를 켠다. 북한산은 NDVI 촬영일에 맞춘 2025-04-26, 2025-06-22, 2025-10-28, 2026-02-20 일조를 조회할 수 있다. 날짜별 길이 가중 평균은 다음과 같다.

| 산 | 날짜 | 평균 잠재 일조 | 유효 구간 |
| --- | --- | ---: | ---: |
| 관악산 | 2025-04-26 | 704분 | 291/291 |
| 관악산 | 2025-07-10 | 759.6분 | 291/291 |
| 관악산 | 2025-10-28 | 508.4분 | 291/291 |
| 관악산 | 2026-01-08 | 424.2분 | 291/291 |
| 북한산 | 2025-04-26 | 681.1분 | 523/523 |
| 북한산 | 2025-06-22 | 735.9분 | 523/523 |
| 북한산 | 2025-10-28 | 498.2분 | 523/523 |
| 북한산 | 2026-02-20 | 516.2분 | 523/523 |

지도를 확대하면 등산로 주변의 30m 격자가 보인다. 일조는 한국시간 하루 동안 지형과 태양 위치로 계산한 잠재 직사 일조로, 구름과 실제 날씨는 반영하지 않는다.
5. 식생과 일조는 날짜를 따로 선택한다. 결과 패널에서 NDVI 관측일과 일조 모의일을 확인한다. 북한산은 네 계절 NDVI와 일조의 날짜가 일치한다.
6. **위성영상 관리**에서 산과 관측 연도를 선택해 영상 상세와 **환경 지도에서 확인**을 보여준다. **운영 관리 → 분석 작업 및 결과**에서는 기존 작업과 공개 이력을 조회한다.

### 위성영상 후보에서 NDVI 구간 분석까지

1. 분석 Worker를 실행한다: `docker compose --profile operations up --build -d --wait`.
2. 관리자 로그인 후 **위성영상 관리 → 신규 위성영상 검색**에서 산·기간·구름량을 지정해 검색하고, 후보의 **상세**를 연다.
3. 적색·근적외선·품질 밴드가 있는 후보에서 **이 후보로 NDVI 생성·등록·구간 분석**을 선택한다. 기존 `analysis.refresh_season` 처리 로직을 백그라운드 Worker에서 사용하며, 진행 중·실패·재시도 상태를 화면에 표시한다. 대기 상태가 오래 지속되면 Worker가 실행 중인지 확인한다.
4. 처리 결과에는 산 AOI의 유효 픽셀 비율과 SCL 마스크 상태를 표시한다. 운영 품질 하한은 미확정으로 남기며 결과 자료도 `UNKNOWN` 품질로 등록한다. 품질 하한 통과나 안전성을 자동 판정하지 않는다.
5. 생성 결과는 자동 공개하지 않는다. 구간 분석이 끝나면 **운영 관리 → 분석 작업 및 결과**에서 산출물을 확인하고, 검수·공개는 관리자가 별도로 진행한다. 검수·공개 전 자료는 환경 지도 활성본으로 바뀌지 않는다.

### 겨울철 점검·제설 시연

1. **운영 관리 → 겨울철 점검·조치**를 연다. 산과 등산로 구간을 선택해 점검 예정일, 점검 초점, 담당자 및 계획 메모를 입력한다.
2. 계획 카드에서 날짜·담당자·메모를 수정하거나 취소한다. 계획에는 생성·수정 이력이 남는다.
3. 계획의 **조치 항목 추가**에서 제설, 결빙 완화·처리, 임시 통제·안내 항목을 예정으로 등록한다. 작업 진행 상태를 예정·진행 중·완료·취소로 변경할 수 있으며, 완료로 저장하려면 실제 완료 시각을 직접 입력해야 한다.
4. 계획과 조치 현황은 실제 현장점검 기록과 분리된다. 새 DB에는 점검·조치 예시를 미리 넣지 않으므로 목록이 비어 있으면 시연할 계획을 직접 입력한다. 적설·결빙 관측 기록은 **실제 점검 기록** 탭에서 담당자가 입력한 내용만 저장한다. 이 기능은 위험 확률이나 등산로 안전을 자동 판정하지 않는다.

기상 카드의 새로고침은 저장된 관측을 다시 조회한다. Docker에서 기상청 연결이 시간 초과되면 Windows에서 Python 3과 Java 17로 아래 명령을 실행한다. 실행 중인 백엔드와 동일한 JAR, Compose에 설정한 기상청 키, 로컬 DB 포트를 이용해 한국시간 현재 정시와 6시간 전 사이의 관측을 수집한다. 두 산 모두 서울 ASOS 108로 연결된 이 복원본에서는 한 번만 수집하면 된다. 이후 기상 카드의 관측 시각과 누락 항목을 확인한다.

```powershell
python scripts/refresh-weather.py gwanaksan
```

### 백업과 원상 복귀

PostgreSQL 백업은 `pg_dump -Fc`를 사용한다. 래스터와 작업 파일은 해당 볼륨을 읽기 전용으로 마운트해 백업한다. 별도 볼륨에서 복원하고 Flyway 이력, 파일 체크섬, 산별 구간 수 및 API를 확인한 후 개발 환경을 전환한다. `docker compose down`은 named volume을 보존한다.

시연용 override가 있는 PC에서 기본 볼륨으로 일시 복귀하려면 `docker compose -f compose.yaml up -d --wait`를 사용한다. 이후 `docker compose up -d --wait`를 실행하면 시연용 override가 다시 적용된다.

### 관리자 점검과 분석 운영

```powershell
docker compose --profile operations up --build -d --wait
python scripts/provision-admin.py <username>
```

로컬 개발에서만 간단한 테스트 계정이 필요하면 `.env`에 `SPRING_PROFILES_ACTIVE=local-admin`을 설정하고 백엔드를 재시작한다. Flyway가 `admin` / `1234` 계정을 생성하며 이미 존재하는 `admin` 계정은 변경하지 않는다. 이 계정은 공개된 약한 비밀번호를 사용하므로 운영 환경에서는 프로필을 활성화하지 말고 개별 관리자 계정을 생성한다. 프로필을 끄더라도 이미 생성된 계정은 DB에 남는다.

운영자마다 개인 계정을 생성하고 지도 왼쪽의 **관리자 메뉴**로 로그인한다. 세션은 서버에 저장되며 30분 동안 사용하지 않거나 백엔드가 재시작되면 다시 로그인한다. HTTPS를 사용하는 환경에서는 `RIDGELENS_SESSION_SECURE=true`를 설정한다. 구간을 선택하면 현장 점검을 등록·정정·검수할 수 있다. 공개 화면에는 검수된 관찰 시각, 잔설, 결빙, 조치 요약만 표시한다.

**자료·분석 관리**에서 SHP ZIP과 DSM을 업로드하고 반환된 파일 ID로 `INTAKE` 미리보기를 요청한다. `draft.trails`는 `{fileId, sourceCode}` 목록, `draft.dsm`은 `{fileId, source, version, verticalDatum}` 목록이다. `draft.bounds`에는 `[서, 남, 동, 북]` 순서의 WGS84 범위를 넣는다. 미리보기에서 구간 개수, DSM 1도 격자와 실제 픽셀의 서비스·지평 범위, NDVI 외곽 포함률을 확인한 뒤 등록한다. 새 산에 NDVI를 직접 등록하려면 먼저 산을 등록한다. 등록된 영상은 `assetId`로 미리보기에 연결할 수 있다.

NDVI 분석은 `kind=NDVI`와 `mountainId`, `assetId`를 사용한다. 일조는 `kind=SUNLIGHT`와 `mountainId`, 같은 한국 날짜 안의 `from`, `to`를 사용한다. 작업이 성공하면 시도 이력에서 결과를 검수하고 현재 공개 개정을 기준으로 공개하거나 이전 개정을 복원한다. `operations-data` 볼륨에는 원천 파일, 시도별 결과와 확정본이 저장된다. 공개 이력에서 참조하는 확정본과 재시도 가능한 작업 파일을 보존한다. worker 의존성과 GDAL 버전 계열은 `analysis/Dockerfile`에서 관리한다.

### 관악산 등산로 적재

Flyway 적용이 끝난 뒤 저장소 루트에서 실행한다. 호스트에 Python 3.11 이상과 GDAL 3.9.2의 `ogrinfo`, `ogr2ogr`를 준비해 PATH에 추가한다. PostgreSQL 접속은 기존 Compose의 `db` 서비스에 포함된 `psql`을 사용한다. 별도 적재 컨테이너나 공개 DB 포트는 필요 없다.

1. `data/trails/gwanaksan/`에 `116200201 (3).zip`, `116200604.zip`, `116200704.zip`, `116200804.zip`, `116200904.zip`을 둔다. ZIP마다 선형 SHP와 같은 이름의 SHX, DBF, PRJ가 필요하다.
2. 아래 첫 명령으로 SHA-256, 원천 필드·CRS·인코딩, 코드별 건수와 길이·좌표 범위를 확인한다. 이 명령은 DB 트랜잭션을 롤백한다.
3. 확인 뒤 두 번째 명령을 실행한다. 최초 적재는 코드 순서대로 119, 18, 43, 87, 24개이며 합계는 291개다. 동일 자료 재실행 시 삽입 건수는 0이고 기존 구간 ID가 유지된다.

```powershell
python -X utf8 scripts/import-trails/import_trails.py --manifest scripts/import-trails/gwanaksan.json --input-dir data/trails/gwanaksan --dry-run
python -X utf8 scripts/import-trails/import_trails.py --manifest scripts/import-trails/gwanaksan.json --input-dir data/trails/gwanaksan
curl.exe -fsS http://localhost:5173/api/mountains/gwanaksan/trails
```

이미 별도로 Flyway를 실행한 로컬 DB에는 `--native-psql`을 사용한다. PATH의 `psql`은 표준 libpq 연결 설정(`PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, 필요 시 `PGPASSFILE`)을 따른다.

추가 산은 `mountains` 등록 후 별도 JSON 설정을 작성한다. 설정에는 서비스 산 ID, 원천 자료셋 키와 버전, DBF 인코딩, 예상 WGS84 범위([서, 남, 동, 북]), 필수 원천 코드별 ZIP 파일명을 넣는다. 적재기는 원천 코드와 파일 목록을 확인하고 PRJ 정의로 좌표를 변환한다. 산별 한 자료셋·버전을 적재하며 같은 키의 도형이나 속성이 바뀌거나 다른 버전이 들어오면 전체 실행을 실패 처리한다. 구간 ID는 후속 NDVI 관측, 일조 모의 및 기상 유효 시각별 분석 결과를 연결할 때 사용한다.

`GET /api/mountains/{mountainId}/trails`는 `application/geo+json`으로 WGS84 선형 도형과 구간 정보를 반환한다. 구간 ID는 문자열이고 길이는 미터다. 존재하는 산에 등산로가 없으면 빈 FeatureCollection을 반환하며 산 ID 자체가 없으면 404를 반환한다. 관악산 원천 자료 기준일은 2016-12-31이다.

### 관악산 NDVI 원천자료 검수

### 래스터 자료 등록 및 조회 (03)

Flyway V5 적용 후 백엔드에 multipart로 manifest와 TIFF를 등록한다. manifest는 01번 검수 산출물의 `asset.json`이다. 두 영상은 아래처럼 등록하며, 같은 자료를 다시 등록하면 기존 ID를 반환한다. 동일한 자료 키에 다른 체크섬을 등록하면 409 충돌이다. 파일은 체크섬 기반 경로로 보관하고 DB에는 내부 상대 키만 저장한다.

```powershell
$auditPython = 'data/verification/ndvi-venv/Scripts/python.exe'
& $auditPython -m analysis.register_raster --admin <username> --manifest data/verification/01-ndvi-audit/ndvi-2025-07-10-ca83fe3d8f7582a8/asset.json --raster data/ndvi/gwanaksan/summer_NDVI_2025-07-10.tif
& $auditPython -m analysis.register_raster --admin <username> --manifest data/verification/01-ndvi-audit/ndvi-2026-01-08-84919b2acfce2494/asset.json --raster data/ndvi/gwanaksan/winter_NDVI_2026-01-08.tif
curl.exe -fsS "http://localhost:5173/api/mountains/gwanaksan/raster-assets?type=NDVI"
curl.exe -i -H "Range: bytes=0-1023" http://localhost:5173/api/raster-assets/<asset-uuid>/content
```

관리자 등록은 초안으로 저장한다. 분석 작업의 검수와 공개까지 마친 영상은 산별 목록에 나타나고 콘텐츠 Range 조회를 지원한다. 목록의 개정 값으로 상세 통계를 같은 버전에 고정한다. 기존 NDVI 지도용 정적 COG 경로는 별도로 유지된다.

두 TIFF를 `data/ndvi/gwanaksan/`에 두고 저장소 루트에서 실행한다. Python 검수 환경은 3.13에서 확인했다. 별도 시스템 GIS 설치의 `PROJ_LIB`, `PROJ_DATA`, `GDAL_DATA`가 Python 환경으로 상속되면 wheel에 포함된 데이터와 충돌할 수 있다.

```powershell
New-Item -ItemType Directory -Force data/verification/00-base | Out-Null
curl.exe -fsS http://localhost:5173/api/mountains/gwanaksan/trails -o data/verification/00-base/gwanaksan-trails.geojson
python -m venv data/verification/ndvi-venv
$auditPython = 'data/verification/ndvi-venv/Scripts/python.exe'
& $auditPython -m pip install -r analysis/requirements-ndvi-audit.txt
Remove-Item Env:PROJ_LIB,Env:PROJ_DATA,Env:GDAL_DATA -ErrorAction SilentlyContinue
& $auditPython -m analysis.ndvi_audit `
  --mountain-id gwanaksan --source-version 2016-12-31-gwanaksan-v1 `
  --raster data/ndvi/gwanaksan/summer_NDVI_2025-07-10.tif --observed-on 2025-07-10 `
  --raster data/ndvi/gwanaksan/winter_NDVI_2026-01-08.tif --observed-on 2026-01-08 `
  --quality-mask-status unknown `
  --quality-mask-evidence "gwanaksan_NDVI_zones_QGIS_bundle.zip#README_QGIS_guide.txt; SHA-256 2bbf9962752fc0c131e708a1f2b5baf22ba0bccd379c31bd59bc9e8a792f7479; both dates are named and the note says cloud/shadow masks were not applied, but the guide does not link its output to these TIFF checksums" `
  --trails data/verification/00-base/gwanaksan-trails.geojson --out data/verification/01-ndvi-audit
```

영상별 `asset.json`에 원본 체크섬·격자·표본을, `segment-coverage.csv`에 구간별 포함 여부를 기록한다. `coverage-summary.json`에는 영상별 ID 집합과 공통 완전 포함 집합의 여집합을 기록한다. 포함 여부는 영상 외곽과의 기하 관계이며 구름·그림자 품질은 제작 증빙 확인 전까지 `unknown`이다.

00번 Compose 검증 기록과 구간 기준 목록은 `data/verification/00-base/`에 저장했다. 커밋 `1572ece`와 PostGIS `17-3.5`로 빈 DB에서 291개를 적재했고 길이 합계는 99,819.69m였다. 재적재의 신규·중복 행은 각각 0건이었고 DB 및 API의 구간 ID가 유지됐다.

01번에서 두 영상 모두 완전 포함 272개, 부분 포함 7개, 비포함 12개였으며 분류별 구간 ID도 일치했다. 기존 19개는 두 영상의 공통 완전 포함 집합에서 빠진 구간으로 ID는 15, 138, 143, 145, 147, 148, 149, 153, 163, 164, 165, 166, 167, 168, 169, 171, 178, 179, 180이다. 여름 영상에는 NoData 픽셀이 없고 겨울 영상에는 1개가 있다. 원본 수치가 0인 픽셀은 여름 86개, 겨울 190개다.

QGIS 검수 묶음의 `README_QGIS_guide.txt`에는 해당 두 관측일의 NDVI에 구름·그림자 마스크를 적용하지 않았다고 기록되어 있다. 묶음 파일 SHA-256은 검수 출력 manifest의 품질 증빙에 저장한다. 안내 문서에는 원본 TIFF 파일명이나 체크섬이 없어 정확히 이 두 TIFF에 연결되는지는 확인되지 않았다. 따라서 manifest의 `quality_mask_status`는 `unknown`으로 유지한다.

### 구간별 NDVI 통계 산출 및 적재 (05)

Compose와 앞 단계의 영상 등록을 완료한 뒤, 저장소 루트에서 기존 검수용 Python 환경으로 실행한다. CLI는 PostGIS의 현재 구간을 읽고, 산에 연결된 영상 UUID와 로컬 TIFF의 SHA-256을 대조한다. 영상별 배치를 한 트랜잭션으로 저장하며 같은 분석 키를 재실행하면 기존 행을 재사용한다.

```powershell
$auditPython = 'data/verification/ndvi-venv/Scripts/python.exe'
Remove-Item Env:PROJ_LIB,Env:PROJ_DATA,Env:GDAL_DATA -ErrorAction SilentlyContinue
& $auditPython -m unittest analysis.test_segment_stats
& $auditPython -m analysis.segment_stats `
  --mountain-id gwanaksan --asset-id c7789a00-8524-351f-a93a-015a341ae470 `
  --raster data/ndvi/gwanaksan/summer_NDVI_2025-07-10.tif --out data/verification/05-ndvi-stats/v2
& $auditPython -m analysis.segment_stats `
  --mountain-id gwanaksan --asset-id 42b5f248-7977-309e-8e4d-4e2ae15eb84a `
  --raster data/ndvi/gwanaksan/winter_NDVI_2026-01-08.tif --out data/verification/05-ndvi-stats/v2
```

영상 UUID는 03번의 산별 목록 API에서 확인한다. 기본 버퍼는 30m이며 CSV는 `segment-stats-<assetId>.csv`로 생성된다. CSV에는 영상 버전과 체크섬, 구간 원천 버전, 버퍼, 알고리즘 버전, 설정 해시가 기록된다. `--trails <GeoJSON>`을 사용하면 등록 조회와 DB 적재 없이 CSV를 계산할 수 있다.

수치 존재 비율과 검증 유효 비율의 분모는 모두 버퍼 전체 대상 픽셀 수다. 구름·그림자 마스크가 미확인된 관악산 영상은 QA 통과 수와 검증 유효 비율을 NULL로 저장하며, 수치가 있는 평균은 `provisional`로 표시한다. 결측 사유는 CSV의 `missingReason`에 기록되고 DB에서는 대상·내부·수치·QA 통과 픽셀 수로 판별할 수 있다.

### 구간 NDVI 상세 조회 (06)

`--activate`는 관리자 공개 이력이 생기기 전에 이미 공개되었던 영상의 기존 배치에서 사용할 수 있다. 계산 키가 같으면 저장된 결과를 재사용한다. 신규 영상과 관리자 공개 이력이 있는 영상은 위 16–19번 관리자 절차로 계산·검수·공개한다.

```powershell
curl.exe -fsS 'http://localhost:5173/api/mountains/gwanaksan/trails/1/ndvi?assetId=c7789a00-8524-351f-a93a-015a341ae470'
```

응답의 `numericRatio`·`validRatio` 범위는 0~1이며, 미확인 값은 `null`이다. 구간·영상이 산에 없으면 404, 조합이 유효하고 활성 통계가 아직 없으면 200과 `NOT_COMPUTED`를 반환한다.

11–12번의 북한산 적재, 사계절 NDVI 데이터 준비와 검산 절차는 [북한산과 사계절 NDVI 검증](docs/mountain-season-verification.md)에 있다.

13–15번의 기상청 API 설정, 수집 명령, 구간 환경 응답과 비교 화면은 [산별 기상과 구간 비교](docs/weather-hike-context.md)에 있다.

### 로컬 검사

호스트에서 직접 검사할 경우 Node.js 22.12 이상인 22.x, `frontend/package.json`에 명시된 pnpm, JDK 17을 사용한다.

```powershell
Push-Location frontend
pnpm install --frozen-lockfile
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
Pop-Location

Push-Location backend
.\gradlew.bat spotlessCheck build
Pop-Location
```

포맷을 적용하려면 프런트엔드에서 `pnpm format`, 백엔드에서 `.\gradlew.bat spotlessApply`를 실행한다.

위 실행 절차와 API 예시는 현재 저장소에서 확인된 기능의 사용 방법이다. 구현 범위와 다음 개발 단계의 기준은 아래 V2 명세 링크를 따른다.

## 이용 흐름

관리자는 산별 자료와 분석 작업을 검토·관리하고, 이용자는 실제 공개된 자료와 그 품질·적용 시각을 확인한다. 화면과 분석 기능은 V2 단계 명세의 완료 범위에 따라 제공하며, 구현되거나 검증되지 않은 기능을 현재 제공 기능으로 간주하지 않는다.

## 기존 계절별 식생 자료 예시

관악산의 후속 식생 표출에는 아래 두 Sentinel-2 L2A 기반 NDVI GeoTIFF를 사용할 예정이다. 파일의 날짜는 위성 관측일이며, 사용자가 선택하는 산행 일시와 구분한다.

| 관측일 | 파일 |
| --- | --- |
| 2025-07-10 | `summer_NDVI_2025-07-10.tif` |
| 2026-01-08 | `winter_NDVI_2026-01-08.tif` |

두 영상은 EPSG:32652의 단일 밴드 Float32 자료다. 후속 표출 시 공통 NDVI 범례를 적용하고 결측값(-9999)은 투명하게 표시할 예정이다.

## V2 개발 기준

개발 범위와 순서는 [R00~R16 V2 명세](docs/codex/README.md)를 따른다. 사용자가 요청한 단계만 수행하며, 단계별 실제 구현·검증 결과와 미수행 항목은 [진행 기록](docs/codex/progress.md)에 남긴다. 사계절 대표 위성영상은 목표 계절과 실제 관측 계절·연도를 구분하고, 과거 영상은 최근 자료부터 동일 시기의 전년도, 2년 전, 최대 3년 이내 동일 계절 자료 순으로 단계적으로 탐색한다. 품질 검증과 공개가 완료되기 전에는 기존 공개 자료를 유지한다.


## 잠재 직사 일조 분석 (07–10)

기존 Python 분석 가상환경에서 `python -m pip install -r analysis/requirements-sunlight.txt`를 실행한다.
산별 등산로 API의 EPSG:4326 GeoJSON을 파일로 저장하고, 07과 10에 같은 파일을 사용한다.
DSM 목록은 아래와 같은 JSON 배열이며 경로는 목록 파일 기준이다. 타일별 출처·배포 버전·높이 단위·수직 기준을 적는다.

```json
[
  {"path":"tile-west.tif","source":"Copernicus GLO-30","version":"배포 버전","heightUnit":"m","verticalDatum":"EGM2008"},
  {"path":"tile-east.tif","source":"Copernicus GLO-30","version":"배포 버전","heightUnit":"m","verticalDatum":"EGM2008"}
]
```

```powershell
python -m analysis.terrain_input --mountain-id gwanaksan --trails data/trails.geojson --tiles data/tiles.json --crs EPSG:32652 --out data/grid
python -m analysis.terrain --grid-manifest data/grid/grid.json --out data/terrain-cache
python -m analysis.sunlight --terrain-manifest data/terrain-cache/<terrain-version>/terrain.json --start 2026-01-08T00:00:00+09:00 --end 2026-01-09T00:00:00+09:00 --out data/simulation
python -m analysis.segment_sunlight --sunlight-manifest data/simulation/<analysis-id>/sunlight.json --trails data/trails.geojson --out data/segment-sunlight --store
```

07은 `aoi.geojson`, `dsm.tif`, `grid.json`을 생성한다. 외곽 AOI 픽셀의 커버리지가
완전해야 08 캐시를 생성할 수 있다. 08은 가림각을 2° 간격으로 최대 10 km까지 계산한다.
09는 한국시간 정시 경계의 버킷과 요청 구간 합계 GeoTIFF를 생성한다. 밴드는 순서대로 전체
유효 조건의 일조 분, 확인된 일조 분, 유효 분이다. 전체 유효 일조는 시간 중 일부가 미확인일
때 NoData이며, 지형 데이터가 있는 야간 셀은 0분이다. 구름과 실제 노면 상태는 별도 자료다.

10은 시간대 전체가 유효한 셀의 공간 평균과 전체 버퍼 중심 픽셀 대비 유효 셀 비율을 저장한다.
`--store`는 Compose PostGIS 적재를 수행한다. 오프라인 검산은 이 옵션을 생략한다.
API는 `/api/mountains/{mountainId}/trails/sunlight` 및
`/api/mountains/{mountainId}/trails/{segmentId}/sunlight`이며
`from`, `to`에 시간대 오프셋이 있는 ISO 8601 값을 전달한다.
저장된 시작과 끝 시각이 정확히 일치하는 결과를 조회한다. 지도에서 선택한 산행 시각부터
한 시간의 결과를 표시하며 NDVI 관측일은 독립적으로 선택할 수 있다.

### Sentinel-2 계절 후보 준비

등록된 산 AOI와 등산로 및 20번 STAC 검색으로 수집한 후보가 필요하다.
`analysis/requirements-sunlight.txt`와 `psycopg[binary]>=3.2,<4`를 설치하고
PostgreSQL 접속에 `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`를 설정한다.
관리자 계정과 실행 중인 분석 Worker도 필요하다. 예를 들어:

```powershell
python -m analysis.refresh_season --mountain-id gwanaksan --season spring --season-year 2025 --start 2025-03-01T00:00:00+09:00 --end 2025-06-01T00:00:00+09:00 --minimum-quality 0.8 --out data/refresh/gwanaksan-spring-2025 --admin 관리자계정
```

`--end`는 제외 경계이고 `--minimum-quality`는 산 AOI 전체 픽셀 대비 통과 비율이다.
0.8은 예시 값이며 운영 품질 기준으로 검증된 값이 아니다. 유효 후보가 있으면 `ndvi.tif`,
`quality.json`, `asset.json`을 만들고 기존 등록 API와 NDVI 통계 Worker 작업을 요청한다.
반환된 작업 ID로 관리자 화면에서 결과를 검수한 뒤 기존 공개 기능을 사용한다. 품질 미달
또는 생성 실패는 기존 공개 자료를 바꾸지 않는다. 관리자가 새 결과를 검수하고 공개하면
같은 산·계절·연도의 기존 공개 영상은 숨겨지며, 각 영상의 공개 이력에서 복원할 수 있다.
