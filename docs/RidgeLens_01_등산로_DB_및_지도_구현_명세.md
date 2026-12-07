# RidgeLens 1차 구현 명세 — 산 및 등산로 DB 설계와 지도 표출

- 기준일: 2026-11-27
- 저장소: https://github.com/ssseft/ridge-lens
- 기준 브랜치: dev (51d98f3b3106fcae56b85eb9dc63e448e6c4bee5)
- 이슈: [#3 산 및 등산로 데이터베이스 설계 및 지도 표출](https://github.com/ssseft/ridge-lens/issues/3)
- 구현 브랜치: feat/#3-trail-data-integration

## 1. 목표 및 범위

RidgeLens는 전국 산을 대상으로 산행 날짜·시간대에 따른 등산로의 결빙 가능성과 열 노출을 비교하는 사계절 안내 서비스다. 이번 이슈에서는 산 선택, 실제 등산로 지도 표출, 구간 선택 및 기본정보 조회까지 완성한다. 관악산은 최초 적재 대상이다. 신규 산은 데이터 추가만으로 선택 및 표출 가능해야 한다.

이번에 구축하는 구간 ID는 이후 NDVI, 지형, 일조, 기상 및 분석 결과를 연결하는 기준이다. 식생지수 및 결빙·열 노출 계산, 경로 탐색, 관리자 등록 UI, 위성 수집 자동화는 후속 이슈로 계획한다.

## 2. 현재 코드 확인 결과

| 위치 | 현재 동작 | 변경 방향 |
|---|---|---|
| backend/src/main/resources/db/migration/V1__create_mountains.sql | 문자열 ID, 이름, 대표 경위도 | V3 이후 마이그레이션으로 확장 |
| V2__register_gwanaksan.sql | gwanaksan 1건 등록 | 기존 ID 유지 |
| mountain/MountainController.java | JdbcTemplate 기반 GET /api/mountains | 기존 API 계약 유지, 등산로 조회 추가 |
| backend/build.gradle | Java 17, Spring Boot 4.1.1, JDBC, Flyway, Spotless | 기존 의존성 재사용 |
| frontend/src/App.tsx | 산 목록 조회, OSM 지도, 선택 산의 중심 이동, 산행 일시 입력 | 등산로 벡터 레이어 및 선택 정보 |
| compose.yaml | PostGIS 17-3.5, BE, FE, DB 볼륨, 내부 네트워크 | 적재용 실행 경로 구성, DB 외부 공개 불필요 |
| .github/workflows/checks.yaml | frontend/backend PR 검사 | 기존 검사 유지, 신규 DB 통합 검증 추가 권장 |

dev와 main의 기준 커밋이 동일하며 #3이 열려 있다. 저장소의 코드는 확인했으나 사용자의 Windows DB 상태와 로컬 변경은 구현 시작 시 다시 확인한다.

## 3. 보유 원천 자료 실측

ZIP 내부의 PMNTN_ 선형 SHP와 PMNTN_SPOT_ 및 PMNTN_SAFE_SPOT_ 점 SHP를 구별한다. 이번 범위는 선형 SHP다.

| ZIP | 원천 MNTN_CODE | 선형 피처 수 | UTM 52N 길이 합계(약 m) | NDVI 범위에 완전히 포함되지 않는 피처 |
|---|---|---:|---:|---:|
| 116200201 (3).zip | 116200201 | 119 | 43,690.1 | 1 |
| 116200604.zip | 116200604 | 18 | 9,109.0 | 0 |
| 116200704.zip | 116200704 | 43 | 11,090.1 | 18 |
| 116200804.zip | 116200804 | 87 | 24,574.4 | 0 |
| 116200904.zip | 116200904 | 24 | 11,356.2 | 0 |
| 합계 | 5개 원천 코드 | 291 | 99,819.8 | 19 |

검사 방법: GDAL/OGR로 ZIP 내 선형 레이어를 읽고 각 도형을 EPSG:32652로 변환하여 면적 대신 선 길이 및 NDVI 사각 외곽 포함 여부를 검사했다. 291개 모두 LineString, 빈 도형 또는 OGR IsValid 실패 0개, (MNTN_CODE, PMNTN_SN) 복합 키 중복 0개, 변환 후 동일 WKB 중복 0개였다. 부분적으로 겹치는 경로 또는 반대 방향의 동일 경로는 별도 검사 대상이다. 길이 합계는 각 피처의 단순 합으로, 실제 고유 등산로 총연장과 다를 수 있다.

원천 .prj는 GRS80 TM (중앙경선 127°, 위도 원점 38°, false easting 200000m, false northing 600000m, scale 1)으로 확인됐다. EPSG:5186 계열 파라미터와 일치하지만 GDAL이 권위 코드로 자동 판별하지 않았으므로 .prj 원본을 보존하고 좌표 변환 결과를 검증한다. 모든 선형 DATA_STDR_ 값은 2016-12-31이다. 최신 개방/통제 현황은 확인되지 않았다.

### 3.1 원천 필드 매핑

| 원천 필드 | 의미/용도 | 대상 |
|---|---|---|
| PMNTN_SN | 원천 일련번호 | source_id (문자열) |
| MNTN_CODE | 원천 산/코스 코드 | source_mountain_code |
| MNTN_NM | 원천 명칭 | source_mountain_name |
| PMNTN_NM | 등산로 명칭, NULL 가능 | name |
| PMNTN_LT | 원천 길이 값 | source_attributes에 원문 보관 |
| PMNTN_DFFL | 난이도 | difficulty |
| PMNTN_UPPL, PMNTN_GODN | 상·하행 소요시간 원천값 | source_attributes, 단위 확인 후 활용 |
| PMNTN_MTRQ | 노면/재질 원천값 | surface |
| PMNTN_MAIN, PMNTN_CNRL, PMNTN_CLS_, PMNTN_RISK, PMNTN_RECO | 원천 속성 | source_attributes |
| DATA_STDR_ | 자료 기준일 | source_reference_date |
| MNTN_ID | 추가 원천 식별자 | source_attributes |

PMNTN_LT의 단위/필드 정의는 제공된 자료 설명과 대조한다. 서비스 길이는 PostGIS에서 미터로 새로 계산한다. 원천 코드 5개는 서비스 산 ID gwanaksan으로 명시적으로 매핑한다. ZIP 파일명 또는 산명 부분 일치만으로 다른 산까지 자동 분류하지 않는다. DBF 한글 디코딩 결과가 정상인지 확인하고 필요 시 CP949/EUC-KR을 설정한다. ZIP 내부 파일명 깨짐과 DBF 텍스트 인코딩은 별개로 처리한다.

## 4. DB 설계

### 4.1 관계

```mermaid
erDiagram
    mountains ||--o{ trail_segments : contains
    mountains {
        varchar id PK
        text name
        double longitude
        double latitude
        text region
        geometry analysis_area
    }
    trail_segments {
        bigint id PK
        varchar mountain_id FK
        text source_dataset
        text source_version
        text source_mountain_code
        text source_id
        integer part_no
        geometry geom
        double length_m
    }
```

기존 산 목록 API가 소비하는 id/name/longitude/latitude를 유지한다. id는 사용자에게 보이는 산명과 독립적인 안정적 키다. 산의 대표 좌표와 분석 대상 영역은 구분한다. 실제 경계가 없는 경우 분석 영역은 NULL로 유지하고, 지도 이동에는 등산로의 extent를 사용한다.

### 4.2 Flyway V3 — 산 정보 확장

제안 파일: backend/src/main/resources/db/migration/V3__extend_mountains.sql

```sql
CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE mountains
    ADD COLUMN region text,
    ADD COLUMN elevation_m double precision,
    ADD COLUMN analysis_area geometry(MultiPolygon, 4326);

ALTER TABLE mountains
    ADD CONSTRAINT mountains_analysis_area_valid CHECK (
        analysis_area IS NULL OR
        (NOT ST_IsEmpty(analysis_area) AND ST_IsValid(analysis_area))
    );

CREATE INDEX mountains_analysis_area_gix
    ON mountains USING GIST (analysis_area);
```

기존 V1/V2를 변경하면 기존 Flyway 체크섬 검증에서 실패할 수 있으므로 새 버전으로 추가한다. 이미 다른 브랜치에서 V3을 만들었다면 다음 빈 번호를 사용한다. 지역, 고도, 분석 영역은 확인된 자료만 기록한다.

### 4.3 Flyway V4 — 등산로 구간

제안 파일: V4__create_trail_segments.sql

```sql
CREATE TABLE trail_segments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    source_dataset text NOT NULL,
    source_version text NOT NULL,
    source_mountain_code text NOT NULL,
    source_id text NOT NULL,
    part_no integer NOT NULL DEFAULT 0 CHECK (part_no >= 0),
    source_mountain_name text,
    name text,
    difficulty text,
    surface text,
    source_reference_date date,
    source_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
    geom geometry(LineString, 4326) NOT NULL,
    length_m double precision GENERATED ALWAYS AS
        (ST_Length(geom::geography)) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT trail_segments_valid_geom CHECK (
        NOT ST_IsEmpty(geom) AND ST_IsValid(geom)
        AND ST_NPoints(geom) >= 2
        AND ST_Length(geom::geography) > 0
    ),
    CONSTRAINT trail_segments_source_uk UNIQUE (
        mountain_id, source_dataset, source_version,
        source_mountain_code, source_id, part_no
    )
);
CREATE INDEX trail_segments_mountain_idx ON trail_segments(mountain_id);
CREATE INDEX trail_segments_geom_gix ON trail_segments USING GIST(geom);
```

DDL은 제안이며 개발 환경에서 Flyway로 실제 실행해 확인한다. geometry는 EPSG:4326, 길이는 geography 계산으로 미터 단위다. 미래 MultiLineString은 각 구성 LineString을 분리하고 part_no를 부여한다. 현재 원본은 모두 LineString이므로 part_no=0. 이번에는 원천 피처 한 건을 서비스 구간 한 건으로 유지한다. 결빙·열 노출 분석에서 구간이 너무 길면 별도 하위 분석 구간을 도입한다.

source_dataset은 공급자/자료셋을 나타내는 고정 키(예: forest-trails), source_version은 검증된 자료 버전(예: 2016-12-31-gwanaksan-v1), source_id는 원천 일련번호의 문자열 표현이다. 파일 재압축 등으로 파일명이 달라져도 키가 달라지지 않아야 한다. 향후 원천 버전 교체 시 분석 결과가 참조한 과거 구간을 보존하고 공개 버전을 명시할 수 있게 별도의 산별 공개 버전 관리 기능을 추가한다. 이번에는 한 산에 한 원천 버전만 공개하며 다른 버전의 혼합 적재를 명시적으로 거부한다.

## 5. 등산로 적재 설계

### 5.1 경로 및 입력 계약

```text
data/                       # Git 제외
  trails/
    gwanaksan/
      116200201 (3).zip
      116200604.zip
      116200704.zip
      116200804.zip
      116200904.zip
scripts/
  import-trails/            # 입력 목록·변환·검증·적재 로직
```

적재기는 GDAL 환경을 이용한다. 기존 DB 컨테이너는 호스트에 포트를 열고 있지 않으므로 Compose 네트워크 내에서 실행하는 일회성 적재 컨테이너 또는 기존 db 컨테이너를 통한 staging 적재 방식을 사용한다. GDAL 도구 이미지 및 DB 접속 설정은 버전을 고정하고 README에 기록한다. 서비스의 FE/BE/DB 상시 실행과 분리해 필요할 때만 실행된다.

입력 파라미터: mountain-id, input-dir 또는 명시적인 ZIP 목록, source-dataset, source-version, 검증 모드(실제 적재 없는 dry-run). 관악산 매핑은 실행 설정으로 전달하고 스크립트의 공통 변환 로직에 고정하지 않는다.

### 5.2 처리 순서

1. 산 ID 존재 여부 검증. 원천 파일 SHA-256과 입력 목록 기록.
2. ZIP에 필요한 .shp/.shx/.dbf/.prj가 있는지 확인. 압축 해제 경로 이탈 방지 및 파일명 인코딩 처리.
3. PMNTN_ 선형 레이어와 점 레이어 구분. 선택한 선형 레이어/실제 필드/인코딩/CRS/도형 수를 출력.
4. 원천 복합키 유일성, 산 코드 매핑, NULL ID, 잘못된 좌표를 검사. 원천 CRS가 없거나 판별 불가하면 실패.
5. EPSG:4326으로 변환. 경도·위도 순서를 고정하고 관악산 대표 좌표 근처인지 검증.
6. LineString 단위로 정규화하여 staging에 로드. 비어 있거나 길이 0인 선, 잘못된 도형, 예상 범위 밖의 좌표를 검사.
7. 원천 데이터 수, 변환 후 선 수, 중복 및 제외 건수, 공간 범위, 길이 통계를 비교.
8. 산 단위 DB 트랜잭션에서 같은 원천 버전에 해당하는 행을 삽입. 동일 키의 동일 데이터 재적재는 변화 없이 성공. 동일 키에 좌표 또는 속성 변경이 있으면 새 자료 버전으로 분류하고 이번 적재를 실패 처리한다. ID를 재생성하는 삭제 후 삽입 방식은 피한다.
9. 실패하면 전체 롤백. 동일 산의 동시 적재는 산 행 잠금 등으로 직렬화한다. 적재 완료 후 결과 건수와 구간 ID 범위를 출력.

dry-run 산출물은 실제 DB를 변경하지 않는다. ZIP 5개 중 하나가 빠졌다면 관악산 초기 세트가 일부라는 것을 알리고 전체 목록 확인 후 진행한다. 기존 291개 기준은 동일 5개 파일의 검사 결과이며 다른 산/다른 자료 버전에 고정해서 사용하지 않는다.

## 6. 백엔드 API 설계

기존 JdbcTemplate 및 Jackson을 활용한다. 도메인이 커지는 만큼 산 목록과 등산로 조회의 SQL을 책임에 맞게 분리한다. JPA나 GeoTools 의존성은 이번 작업에 필수적이지 않다.

| 메서드 | 경로 | 동작 |
|---|---|---|
| GET | /api/mountains | 기존 산 목록 계약 유지 |
| GET | /api/mountains/{mountainId}/trails | 선택한 산의 등산로 FeatureCollection |

조회 정책: 산 존재하지 않으면 404, 등록된 산에 등산로가 0개면 200과 빈 features 배열, DB 오류는 적절한 5xx. mountainId는 SQL 파라미터 바인딩으로 전달한다. GeoJSON Feature ID는 DB BIGINT를 문자열로 반환해 JS 숫자 정밀도 문제를 피한다. 도형은 ST_AsGeoJSON으로 반환하고 문자열 이중 인코딩을 방지한다. 응답 MIME은 application/geo+json 권장. 산별 구간 수가 현실적으로 큰 경우 측정 후 bbox 필터/벡터타일을 검토한다.

응답 예시(좌표와 ID는 설명용):

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "id": "1",
      "geometry": {
        "type": "LineString",
        "coordinates": [[126.962, 37.445], [126.963, 37.446]]
      },
      "properties": {
        "mountainId": "gwanaksan",
        "name": null,
        "lengthM": 142.2,
        "difficulty": "쉬움",
        "surface": null,
        "sourceReferenceDate": "2016-12-31"
      }
    }
  ]
}
```

API에서는 내부 원본 파일 경로와 전체 JSONB를 반환할 필요가 없다. 클릭 시 보여주는 기본 정보가 이미 Feature properties에 있으므로 초기에는 단건 API 추가 없이 구현 가능하다. 분석 결과 API는 구간 ID를 사용해 후속 추가한다.

## 7. 프론트엔드 구현

기존 App.tsx의 산 선택과 지도 인스턴스 관리를 활용한다. 기능이 추가되는 부분을 지도 컴포넌트와 선택 패널로 나눈다.

1. 현재 선택된 mountainId 기반으로 /api/mountains/{id}/trails 호출.
2. OpenLayers VectorSource/VectorLayer를 최초 지도 생성 시 한 번 만들고 재사용.
3. GeoJSON.readFeatures에 dataProjection: EPSG:4326, featureProjection: 지도 View projection(EPSG:3857)를 지정.
4. 새 산 선택 시 기존 구간, 선택 강조, 상세정보를 정리. AbortController로 이전 요청을 취소하고 현재 요청의 산 ID가 일치하는지 검증.
5. 피처가 있다면 vector source의 extent에 fit(padding, maxZoom)하고, 없다면 산 대표 경위도로 이동. 요청 실패와 빈 결과의 안내 문구 구분.
6. 기본 등산로 스타일은 알아보기 쉬운 한 색상의 선으로 구성. 선택된 구간은 굵은 선 또는 다른 색상으로 강조.
7. 지도 클릭 시 등산로 레이어만 hit detection 대상으로 지정한다. 선택된 구간의 명칭(없으면 구간 ID), 길이(m), 원천 난이도/노면, 원천 기준일을 상세 영역에 표시.
8. 산행 일시 필드를 유지한다. 이번 데이터에는 실제 기상/분석 결과가 없으므로 입력값이 바뀌어도 등산로 좌표는 그대로 유지된다.
9. 초기 산은 기존 관악산 우선 선택 동작을 보존한다. 추가 산은 API 응답 순서 및 ID로 처리하며 FE에 산 목록을 추가 하드코딩하지 않는다.

## 8. NDVI와 후속 데이터 연계

확인했던 두 GeoTIFF는 EPSG:32652, 단일 Float32 밴드(1201×890), NoData=-9999이다. 여름 관측일은 2025-07-10, 겨울은 2026-01-08. 선형 경계 검사 결과 19개 구간은 전체가 영상에 포함되지 않는다. 등록 시 등산로는 291개 전체를 유지한다. 영상 밖 구간을 삭제하거나 NDVI 값 0으로 채우지 않는다. 두 영상의 품질 마스크 및 구름 상태는 별도 검증 대상이다.

향후 raster_assets와 mountain_raster_assets에 파일·관측일·좌표계·품질·범위를 기록하고 trail_ndvi_stats를 구간 ID 및 영상 ID로 연결한다. 파일은 GeoTIFF/COG로 관리한다. DSM을 이용한 잠재 일조, 기상 자료의 유효 시간, 식생 자료의 관측 시점은 각각 분리한다. 실제 노면 관측으로 검증하기 전까지 결빙 확률 %는 제공하지 않고 추정 상대 지표와 자료 부족 상태를 표시한다.

## 9. 검증 계획

### DB 및 적재

- 기존 DB에 Flyway V3/V4 적용, 기존 관악산과 V1/V2 이력 유지.
- 새 DB 기동 시 V1부터 모든 마이그레이션 성공.
- 동일 5개 ZIP으로 291개 등록. 코드별 119/18/43/87/24 확인.
- 빈 도형, 잘못된 SRID, 길이 0, 중복 원천 키 없음.
- 같은 파일 재적재 시 291개 및 기존 ID 유지. 오류 입력 주입 시 DB가 부분적으로 변경되지 않는지 확인.
- 두 번째 산을 임시 검증용 DB에 등록해 조회가 분리되는지 확인. 테스트용 산을 운영 seed에 넣지 않는다.

```sql
SELECT mountain_id, source_mountain_code, COUNT(*) AS cnt
FROM trail_segments
GROUP BY mountain_id, source_mountain_code
ORDER BY mountain_id, source_mountain_code;

SELECT COUNT(*) AS total,
       COUNT(*) FILTER (WHERE ST_SRID(geom) <> 4326
           OR ST_IsEmpty(geom) OR NOT ST_IsValid(geom) OR length_m <= 0) AS invalid,
       ST_Extent(geom) AS bounds,
       SUM(length_m) AS summed_length_m
FROM trail_segments
WHERE mountain_id = 'gwanaksan';

SELECT mountain_id, source_dataset, source_version, source_mountain_code,
       source_id, part_no, COUNT(*)
FROM trail_segments
GROUP BY mountain_id, source_dataset, source_version, source_mountain_code,
         source_id, part_no
HAVING COUNT(*) > 1;
```

### API·화면

- 산 목록 API 기존 응답 필드 유지.
- 관악산 API features 291개, 고유 문자열 ID, 올바른 좌표 순서.
- 존재하지 않는 산 404, 빈 산은 빈 FeatureCollection.
- 실제 지도에서 선 위치와 원천 SHP를 비교한다. 확대, 이동, 구간 클릭과 미선택 상태 검증.
- 산 연속 변경 시 이전 등산로 응답이 늦게 도착해도 현재 산 지도와 상세정보가 바뀌지 않는다.
- 산행 일시 입력, OSM 저작권 표기, API 실패 UI 확인.

### 실행 및 코드 품질

Windows PowerShell, 저장소 루트 기준:

```powershell
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl.exe -fsS http://localhost:5173/api/mountains
curl.exe -fsS http://localhost:5173/api/mountains/gwanaksan/trails
Push-Location frontend
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
Pop-Location
Push-Location backend
.\gradlew.bat spotlessCheck build
Pop-Location
```

실제 적재 명령은 구현한 스크립트에 맞춰 README에 추가한다. DB 통합 검증을 CI에서도 실행할 수 있도록 독립 테스트 DB와 최소 합성 피처를 이용하는 테스트를 고려한다. 기존 GitHub Actions frontend/backend 검사 성공 여부를 PR에서 확인한다. 원본 GIS 데이터와 실제 .env는 공개 GitHub에 커밋하지 않는다.

## 10. 개발 순서 및 완료 기준

| 순서 | 작업 | 확인 기준 |
|---|---|---|
| 1 | dev 동기화, 작업 브랜치 생성 | #3 기준 브랜치 |
| 2 | 원천 자료 검수, DDL 확정 | 열/좌표계/키 검증 |
| 3 | Flyway 적용 | 기존/신규 DB 모두 정상 |
| 4 | 적재기 구현 및 실행 | 291개, 재적재 및 실패 검증 |
| 5 | 산별 GeoJSON API | 200/404/빈 결과 |
| 6 | 지도 및 구간 상세 연동 | 실제 관악산 등산로 표출 |
| 7 | 검증 및 README 업데이트 | 실행 명령, 데이터 경로, 검증 결과 |
| 8 | PR 생성 | target dev, CI 성공 |

커밋 단위 예시:
- feat: 산 및 등산로 데이터베이스 스키마 구성
- feat: 등산로 원천 데이터 적재 스크립트 구현
- feat: 산별 등산로 조회 API 구현
- feat: 등산로 지도 표출 및 구간 선택 구현

## 11. 전체 후속 로드맵

| 단계 | 항목 | 산출물 |
|---|---|---|
| 1 | 산·등산로 DB 및 지도 (이번) | 안정적 구간 식별자, 지도 |
| 2 | NDVI 등록·표출·통계 | 수치 COG, 관측일별 구간 통계 |
| 3 | 지형·일조 분석 | DSM, 경사/사면 방향, 시간별 잠재 일조 |
| 4 | 기상정보 연동 | 시간별 기온/강수/적설 등 |
| 5 | 계절별 구간 안내 | 결빙 가능성 및 열 노출 상대 비교, 근거와 품질 |
| 6 | 신규 산 등록 공통화 | 산별 자료 검증·적재·분석 |
| 7 | Sentinel-2 L2A 자동 수집 | 후보 검색, 품질 평가, NDVI 갱신 |
| 8 | 실제 현장 검증 | 관측 자료 기반 모델 검증 및 고도화 |

## 12. Codex 전달 요청

이 문서를 기준으로 RidgeLens #3의 구현을 진행한다. 로컬 dev 브랜치 및 기존 수정 상태를 확인한 뒤 작업 브랜치에서 구현한다. 현재 코드의 JDBC, Flyway, OpenLayers 구조를 재사용한다. 기존 적용된 마이그레이션과 DB 볼륨을 보존한다. ZIP의 실제 위치와 원천 구조를 먼저 확인하고, 관악산 자료를 모두 검증·적재한다. 산 ID와 데이터 버전을 기준으로 중복 방지하고 API를 지도와 연결한다. 명세 중 실제 코드나 자료와 맞지 않는 부분은 검증 결과를 근거로 조정하며 변경 이유를 보고한다. 최종적으로 실제 DB 건수, 실행/재적재 검증, API 응답, 지도 표출, 빌드 검사 및 미검증 항목을 구분해서 보고한다.

## 13. 구현 후 검증 결과

- 새 PostGIS DB에 Flyway V1~V4를 적용했다. V1/V2가 적용된 임시 DB도 V4까지 업그레이드했으며, 기존 관악산 등록이 유지됐다.
- GDAL 3.13.3으로 원천 ZIP 5개의 선형 SHP를 변환해 119/18/43/87/24개, 총 291개 구간을 적재했다. 임시 DB에서 동일 자료 재적재 시 신규 삽입은 0건이었고 구간 ID 291개가 유지됐다. 누락 ZIP과 동일 버전에서 속성이 변경된 원천 키는 거부됐다.
- 관악산 GeoJSON 291개, 등록된 빈 산의 빈 FeatureCollection, 미등록 산의 404를 확인했다. 임시로 두 번째 산을 등록해 산별 조회가 분리되는 것도 확인했다. 공간 범위 조회에는 GiST 인덱스가 사용됐다.
- Chrome에서 관악산 등산로 렌더링, 구간 상세 표시와 선택 해제를 확인했다. 별도의 브라우저 응답 제어로 산 전환 시 이전 요청이 취소되고 빈 결과와 오류 안내가 구분되는 것도 확인했다.
- 프론트엔드 lint·포맷·타입 검사와 빌드, 백엔드 Spotless 검사와 빌드, Compose 구성 검사가 통과했다.
- 적재기는 호스트 GDAL과 Compose DB 서비스의 `psql`을 사용한다. Compose는 호스트 DB 도구 접속용으로 `127.0.0.1:5433`을 바인딩한다.
- 원본 SHP를 브라우저 지도에 직접 중첩하는 검증과 전체 Compose 이미지 재빌드는 이번 검증에서 수행하지 않았다. PR의 CI 결과는 PR에서 확인한다.
