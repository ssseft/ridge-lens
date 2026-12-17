# R01 백업 격리 복원 및 V20 검증

2026-12-17 KST · `feat/#35-operations-admin-ui` · `d90fbf43fbdab5c43a52cee7364235818a524aba`

## Docker 사용 가능 후 재실행 · PASS

**격리 복원 PASS · V16→V20 및 Flyway validate PASS · 데이터 보존 PASS · 읽기 전용 API PASS.** `desktop-linux` 엔진에서 컨테이너·볼륨 목록이 비어 있고 프로젝트명, 전용 볼륨명 및 네트워크 이름에 충돌이 없음을 확인한 뒤 실행했다. 격리 전용 Compose 파일과 환경값으로 렌더한 설정에는 제품용 볼륨, 호스트 공개 포트, 외부 네트워크가 없다. 백업 경로는 읽기 전용으로 연결했다. 실행 전 `SHA256SUMS.txt`의 4개 해시가 모두 일치했고, 실행 뒤 최초 목록의 백업 파일 9개를 다시 읽어 크기·SHA-256이 모두 같음을 확인했다.

| 단계 | 실행 결과 |
| --- | --- |
| 복원 | PostgreSQL 17.5/PostGIS 3.5.2의 `template0`에서 만든 `ridgelens_r01_v16`에 `pg_restore --no-owner --no-acl --exit-on-error --single-transaction` 성공. 같은 세트의 raster·operations 아카이브를 각각 전용 볼륨에 복원 |
| V16 정합성 | Flyway 성공 이력 16건. raster 6개와 operations 7개의 경로·SHA-256이 각 DB 참조 및 두 manifest와 일치. 현재 공개 대상 6개에서 성공·검수 작업 및 시도 토큰 확인. 공개 이력 16건. 누락·불일치·고아 파일 0건 |
| 마이그레이션 | 정합성 통과 후 `CREATE DATABASE ridgelens_r01_v20 TEMPLATE ridgelens_r01_v16`로 별도 DB를 생성. 백엔드와 같은 Flyway 12.4.0으로 V17~V20 순서대로 적용. V17 `-1543525036`, V18 `-241898337`, V19 `-142241383`, V20 `1071326820`. `Flyway.validate()` 성공 20건, 현재 스키마 V20 |
| 데이터·파일 보존 | V16 복원본 재검사 및 V20에서 비교 항목 17개의 건수와 정렬한 행 SHA-256 일치. 산 2, 등산로 814, 스냅샷 26 및 구간 9,190, READY 집계 9 및 상세 3,315, 공개 대상 6 및 이력 16. 새 `segments_sealed` 컬럼을 기존 데이터 해시에서 제외하고 26건 전부 `true`임을 따로 확인. 경로 테이블 3개와 대표 보호 트리거 3개 확인. V20에서 파일 13개와 DB 참조 재대조 일치 |
| 읽기 전용 API | 격리 V20 백엔드에서 `/api/mountains` 200·2건. 관악산 등산로 291, 북한산 523, 미등록 산 404. 양 산의 래스터 공개 리비전과 TIFF 6개 전체 SHA-256 일치. 북한산 2026-01-08 09:00~10:00 KST 일조 200·523구간 및 기존 분석 ID 일치. 미인증 세션 401. GET 확인 전후 V20 행 해시 일치 |

초기 Compose 기동의 표준 오류 스트림에 출력된 일반 진행 메시지를 PowerShell 래퍼가 오류로 처리했다. Docker에서 DB가 healthy이고 마운트가 올바른 것을 직접 확인한 뒤 복원했다. 첫 파일 비교에서 Windows CRLF와 Linux LF 차이가 나와 비교 스트림에서만 CR을 제거했다. 첫 DB 해시 SQL의 시퀀스 행은 PostgreSQL 복합 타입 변환을 지원하지 않아 `last_value`와 `is_called`를 명시해 읽었다. 이 세 점검을 해결하고 정합성과 기준 해시를 확인한 뒤에만 V20을 적용했다. Java 런타임 이미지는 Docker Hub CDN의 DNS 오류로 공개 미러 `public.ecr.aws/docker/library/eclipse-temurin:17-jre`에서 확보했다. Java 테스트 클래스는 제품 JAR의 Flyway·JDBC 의존성과 로컬 Java 17을 사용했고, 제품 JAR의 SQL 20개와 작업 트리 SQL의 바이트 일치를 확인했다. 외부 GIS·기상·STAC 요청을 실행하지 않았다.

프로젝트 `ridgelens-r01-restore-20261217`에서 DB는 healthy, 백엔드는 실행 중이다. 검증용 Flyway·API 컨테이너는 각각 종료 코드 0으로 종료했다. 보존한 전용 볼륨은 `ridgelens-r01-restore-20261217_postgis-data`, `ridgelens-r01-restore-20261217_raster-data`, `ridgelens-r01-restore-20261217_operations-data`다. V16과 V20 DB를 모두 보관했다. 이후 실행이 필요 없으면 격리 컨테이너만 `stop`하여 볼륨을 유지할 수 있다.

실행 근거는 `data/verification/r01-backup-v20-20261217/compose-run/`의 격리 `compose.yaml`, 단계별 `01`~`09` 로그, `v16-baseline.tsv`, `v20-baseline.tsv`에 있다. `restore.env`는 격리 전용 자격정보를 포함하며 공개 증거에 포함하지 않는다. 제품 Compose·DB·볼륨과 `ops-r12/r13`은 연결하거나 변경하지 않았다. 제품 코드와 Git 변경도 없다.

## 최초 오프라인 점검 기록

**종합 PARTIAL · 백업 오프라인 대조 PASS · 격리 복원 NOT_RUN · V16→V20 NOT_RUN · API NOT_RUN.** 현재 호스트의 일반 셸과 권한을 높인 셸에서 Docker CLI가 발견되지 않았고 Docker/Podman 엔진 파이프도 확인되지 않았다. 권한을 높인 `wsl.exe --list --verbose`는 설치된 배포판이 없다고 반환했다. 이 상태에서는 Docker 컨텍스트, 실행·중지 컨테이너, 볼륨 목록과 실제 Compose 해석 결과를 확인할 수 없다. 호스트에 런타임을 설치하거나 기존 환경을 기동하지 않았다.

## 사전 점검 및 격리 대상

`AGENTS.md`, 명세 색인과 R01 명세, `progress.md`의 V14 복구 및 `ridge-lens-migration-check` 기록을 확인했다. 작업 시작 시 `AdminPage.tsx`, `admin.css`에 기존 사용자 수정이 있고 `docs/codex`에 추적 전 문서가 있었다.

루트 `compose.yaml`의 기본 프로젝트는 `ridge-lens`, DB 이미지는 `postgis/postgis:17-3.5`, 기본 DB와 프런트엔드 포트는 각각 `127.0.0.1:5433`, `127.0.0.1:5173`이다. 래스터와 작업 파일은 내부 `/var/lib/ridgelens/rasters`, `/var/lib/ridgelens/operations`를 사용한다. 루트에 표준 이름의 자동 로드 override와 `COMPOSE_FILE`·`COMPOSE_PROJECT_NAME` 셸 설정은 발견되지 않았다. `compose.override.yaml.disabled`는 명시적으로 로드하면 `ridge-lens-migration-check_*` 외부 볼륨 3개를 연결한다. 과거 `compose.staging.yaml`도 검토했다. 이 과거 설정의 서비스·볼륨 연결은 이번 실행에 사용하지 않았다. 실제로 동작 중인 프로젝트 구성은 엔진 접근 복구 후 확인해야 한다.

| Compose 리소스 | 후보 이름 | 상태 |
| --- | --- | --- |
| 프로젝트 | `ridgelens-r01-restore-20261217` | 미생성 |
| DB 볼륨 | `ridgelens-r01-restore-20261217_postgis-data` | 미생성 |
| 래스터 볼륨 | `ridgelens-r01-restore-20261217_raster-data` | 미생성 |
| operations 볼륨 | `ridgelens-r01-restore-20261217_operations-data` | 미생성 |

후보 이름은 로컬 설정과 기록에서 확인한 `ridge-lens`, `ridgelens-r01-live`, `ridge-lens-migration-check`와 다르다. 실제 충돌 검사는 엔진 접근 후 수행한다. 중지한 컨테이너와 삭제한 볼륨은 각각 0개다.

## 백업 파일과 체크섬

원본 `data/verification/ridge-lens-integration/backup-20261211-171157/`을 읽기 전용으로 검사했다. 두 덤프 모두 PostgreSQL 17.5의 `pg_dump`가 작성한 gzip 압축 CUSTOM 1.16-0이고 TOC는 각각 179개다. PostgreSQL 18의 `pg_restore -l`, `--data-only`, `--file=NUL --no-owner --no-acl`로 읽었고 덤프 두 개의 전체 SQL 직렬화가 종료 코드 0이었다. 복원 세트의 DB는 `r01-ridgelens.dump`다. `base-ridgelens.dump`는 별도 기본 환경 백업이다. 두 덤프의 Flyway 이력에서 V1~V16 성공 16건을 확인했다.

| 파일 | 바이트 | 실측 SHA-256 | 비교 결과 |
| --- | ---: | --- | --- |
| `base-ridgelens.dump` | 88,128 | `5d535f620989011dba657728d22bff920072a026dc2a753bfbd2bce0b36751a5` | 외부 목록 일치 |
| `r01-ridgelens.dump` | 1,359,467 | `4ac71eb9179c1b80b804beffef459332b72c09e9345fdf3f9ad92cb2280946f1` | 외부 목록 일치 |
| `r01-raster-data.tar.gz` | 15,125,566 | `43a828d1f548736b1d6e66d3b169af3a8df8497837d984a23d8053523e5d74b9` | 외부 목록 일치 |
| `r01-operations-data.tar.gz` | 83,106 | `08e0321e9f36f3bd42b69169f02b648ac05896df25fa4c46951a68f4615d80c7` | 외부 목록 일치 |
| `SHA256SUMS.txt` | 353 | `cbbe80315073b10fa4ca3788764b8054c80d06460fdeda30bd099e10f25af102` | 실측 기록. 자체 기대 해시 없음 |
| `r01-raster-files.sha256` | 876 | `e351d56b1388c61c2547b34e882ac6821f2e31aca68c3cd6f5aaa07c5533067f` | staged 목록과 바이트 일치 |
| `staged-raster-files.sha256` | 876 | `e351d56b1388c61c2547b34e882ac6821f2e31aca68c3cd6f5aaa07c5533067f` | raster 6개 경로·해시 일치 |
| `r01-operations-files.sha256` | 1,104 | `715da91a199c8abb42364871752bc3f8c457b852781286b9364d2509347cd7dc` | staged 목록과 바이트 일치 |
| `staged-operations-files.sha256` | 1,104 | `715da91a199c8abb42364871752bc3f8c457b852781286b9364d2509347cd7dc` | operations 7개 경로·해시 일치 |

## 덤프와 파일의 정합성

Python `tarfile`로 아카이브 내부 파일을 직접 읽어 기존 원본·staged manifest와 비교했다. 래스터 6개는 `raster_assets.storage_key`와 SHA-256에 각각 일치했다. Operations 7개는 아래 검수 작업 결과 6개와 업로드 원천 1개다. 공개 대상 6건과 공개 이력 16건의 작업 참조에서 성공 및 검수 기록, 성공한 시도 토큰, 작업 결과의 경로·해시, 자산·알고리즘·설정·등산로 서명 및 저장된 NDVI 구간 ID 일치를 확인했다. 스냅샷에 기록된 NDVI 공개 리비전 참조도 공개 이력과 대조했다.

| 산 | NDVI 자산 ID | 현재 공개 리비전 | 결과 작업 ID | 구간 |
| --- | --- | ---: | --- | ---: |
| 북한산 | `7b90d107-fc94-3319-9d03-8d1422267d7a` | 1 | `2332628f-748f-4a7d-929c-0819d055fcda` | 523 |
| 북한산 | `1f7e8b66-b21f-3920-8f22-a57389181d3e` | 1 | `f39b8cbf-5aeb-4f48-a516-5f38f79b17ae` | 523 |
| 관악산 | `a2c9ae56-1c8e-3c14-bfb5-724b43898079` | 1 | `b87e93a0-bbd8-41ed-989b-139e144a2ae4` | 291 |
| 관악산 | `e1508048-9265-3646-9e02-3bd0d202a064` | 1 | `b0f3b124-5f73-4fb7-8488-11a53b24fab4` | 291 |
| 관악산 | `c7789a00-8524-351f-a93a-015a341ae470` | 3 | `62a71c99-e87c-4e85-878e-23ae82b51e8a` | 291 |
| 관악산 | `42b5f248-7977-309e-8e4d-4e2ae15eb84a` | 3 | `2f7d1d49-15a4-4acd-9442-ce27aecc229c` | 291 |

검사 범위에서 파일 누락 `[]`, 체크섬 불일치 `[]`, DB 파일 참조 누락 `[]`, DB 행 없는 아카이브 파일 `[]`다. `sources/da20576e-d682-4785-be06-a048765a80fd`는 `source_files`에 등록되어 있고 크기·해시가 일치하지만 산별 DSM·등산로 원천 연결은 없다. 덤프의 시간창 일조 분석은 관악산 `6e4c0f7727263affec904f1128641046063d6c1a7360d80f425e2d144df15b10` 7,275행과 북한산 `c8302dc392d5de941f6572468f8afb51ac95e9df40e03d287df19b20eebe7ac3` 523행이다. 일조 활성 포인터와 일조 공개 대상은 각 0건이다. 새 복원 볼륨에서 다시 계산한 파일 해시는 Docker 의존으로 미확인이다.

## V16→V20과 읽기 전용 API

덤프에 기록된 V1~V16 스크립트명과 체크섬은 현재 SQL에서 줄 단위로 계산한 Flyway CRC32와 모두 일치했다. V14 `-1666822519`, V15 `383969818`, V16 `-13168950`이다. V17의 사전 데이터 검사를 덤프에서 별도로 대조했다. 스냅샷 26건의 선언된 구간 수·산 소속 불일치 0건, READY 집계 9건의 스냅샷 구간 집합과 집계 상세 구간 집합의 차이 0건이다. V17~V20 SQL 적용, 실제 Flyway `validate`, 스키마 버전 20 확인과 전후 비교는 모두 **NOT_RUN**이다.

| 보존 비교 대상 | 덤프 기준 건수 |
| --- | ---: |
| 산 | 2 |
| 등산로 구간 | 814 (관악산 291, 북한산 523) |
| 분석 스냅샷 / 구간 | 26 / 9,190 |
| READY 확정 집계 / 상세 | 9 / 3,315 |
| 현재 공개 대상 / 공개 이력 | 6 / 16 |

각 테이블의 정렬한 COPY 행 SHA-256을 `audit.json`에 기록했다. 실제 복제본 비교에서는 전후 동일한 SQL과 정렬을 사용하고 V17에서 추가하는 `segments_sealed`를 기존 컬럼 보존 해시에서 빼고 별도로 26건이 모두 `true`인지 확인한다. V18~V20의 경로 테이블·제약도 적용 후 확인한다.

앱과 API는 **NOT_RUN**이다. 격리 기동 후 GET `/api/mountains` 2건, 양 산 `/api/mountains/{mountainId}/trails` 291·523 features, 미등록 산 trails 404, `/api/mountains/{mountainId}/raster-assets`의 자산 및 공개 리비전, `/api/raster-assets/{assetId}/content` 바이트와 백업 SHA-256, 기존 시간창 `/api/mountains/{mountainId}/trails/sunlight`, 미인증 `/api/admin/session` 401을 확인한다.

## 별도 작업 자료 R12·R13

아래 시점은 로컬 파일 생성·수정 시각(KST) 또는 manifest의 모의일이다. 정확한 공개 시점과 리비전은 격리 작업 DB의 `analysis_publications` 및 `analysis_publication_history`가 있어야 판별할 수 있다. 파일과 확보한 로그에서도 해당 작업 UUID에 매핑된 숫자 리비전을 확인하지 못했다. R01 덤프에는 두 디렉터리의 작업 UUID나 일조 분석 ID가 없다. 두 자료의 전체 389개 파일 목록, 크기, SHA-256, 파일 생성·수정 시각을 TSV로 기록했다. 읽기 권한으로 일반 셸에서 막힌 TIFF 1개는 권한을 높인 읽기 전용 SHA-256 재검사로 확인했다.

- **R12** `published` 244, `runs` 138, `sources` 2, 총 384개. 로컬 생성 시각 2026-12-16 09:36:29~09:40:04, 수정 시각 범위 2026-12-07~12-16이다. 작업 결과 10개에서 분석 ID 두 개가 나왔다. 관악산 2026-01-08 `de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2`는 같은 결과 SHA-256이 9개 경로에 있다. 해당 일자 COG 세 사본은 `1aa3314090426099297f39bfd4ae2401dbacbc403964d5660c7811f457d58b51`로 일치한다. 관악산 2026-01-09 `7a7095a801d1872a460f53c02dac87ee2cb97b9d5da73dbda0012beb0e2163c6`의 COG는 `80bae25acf6bbd10bc6d62ddca73a3e7730aece5ec51e671b1443b5679832dcb`로 manifest와 일치한다. Raster manifest 8개 중 COG 파일·해시 일치 7개다. `runs/cf68cb80-6d6f-457f-922b-d0a58354125e/bfbec960-a801-4d2b-8ea8-e36986d7459b/daily-raster/`에는 `raster.json`만 있다. `runs/4dee8f06…`, `runs/6dc76dc2…`, `runs/7811bb97…`의 manifest 모의일은 `2026-02-01`이나 같은 작업의 결과 시간창은 `2026-01-08` 한국시간 하루이며 COG도 1월 8일과 동일하다. 이 네 작업 디렉터리는 등록 후보에서 제외한다.
- **R13** `published` 4, `runs` 1, 총 5개. 로컬 생성 시각 2026-12-16 10:10:36~10:41:23이다. NDVI 결과 3개는 R01의 관악산 `e1508048-9265-3646-9e02-3bd0d202a064`와 북한산 `7b90d107-fc94-3319-9d03-8d1422267d7a`를 재사용했다. R01의 두 자산은 각각 공개 리비전 1이다. R13의 새 작업 UUID와 JSON SHA-256은 R01과 다르지만 자산 SHA-256, 분석 설정, 등산로 서명, 구간별 결과 291·523개가 일치했다. 남은 TIFF 두 파일은 R12와 같은 경로·바이트의 COG 사본이다. R01 파일과 동일 바이트 또는 동일 상대 경로의 추가 파일은 R12·R13 모두 0개로 확인했다.

R12 일조를 추가해야 한다면 정상 후보의 산·일자·DSM·등산로·알고리즘·COG 체크섬을 확인한 뒤 현재 등록 경로로 새 작업을 실행한다. 작업 결과 및 파일을 함께 검수하고 해당 대상의 현재 리비전을 읽은 뒤 `expectedRevision`으로 공개한다. R13 NDVI는 기존 자산과 구간 통계를 재사용할 수 있다. 원천 또는 설정 변경이 필요한 경우에만 기존 자산 정책에 맞춰 재분석·검수·공개한다. R13의 TIFF 사본은 대응하는 R12 작업의 근거로만 사용한다.

## 재개 조건과 증거

1. Linux Docker 컨텍스트에서 `docker context ls`, `docker compose ls -a`, `docker ps -a`, `docker volume ls`로 기존 리소스를 확인한다. 새 후보 이름과 호스트 포트의 충돌이 없으면 별도 Compose 파일과 검증 전용 환경값으로 `docker compose -p ridgelens-r01-restore-20261217 -f <격리 설정> --env-file <격리 환경값> config`를 확인한다. DB 포트는 공개하지 않고 프런트엔드는 별도 루프백 포트를 사용한다. 렌더된 설정에서 외부 제품 볼륨과 제품 bind mount가 없는지 확인한다.
2. PostGIS 17 DB와 새 전용 볼륨만 시작한다. 덤프는 `template0` DB에 `pg_restore --exit-on-error --single-transaction --no-owner --no-acl`로 복원하고, 읽기 전용 백업에서 두 아카이브를 해당 새 볼륨에 푼다. 앱 시작 전에 V16 이력과 DB·파일 해시의 정합성을 검증한다.
3. 복원 정합성 통과 후 현재 소스로 빌드한 backend의 Flyway로 V17~V20을 적용하고 `validate` 및 버전 20을 확인한다. 지정한 테이블과 파일의 전후 비교 후 격리 앱에서 GET을 확인한다. 검증 후에는 재현을 위해 격리 볼륨을 보존하고, 앱을 계속 실행할 필요가 없으면 확인을 받은 뒤 격리 컨테이너만 `stop` 하는 방안을 제안한다. 볼륨 삭제는 별도 결정이다.

실행 증거는 `data/verification/r01-backup-v20-20261217/`의 `offline-audit.log`, `audit.json`, `ops-r12-files.tsv`, `ops-r13-files.tsv`, `audit.py`에 있다. `audit.py`는 백업과 추가 자료를 읽고 이 증거 디렉터리에만 결과를 쓴다. 백업 원본, 제품 코드·설정, 운영 DB와 볼륨, Git 이력 및 GitHub 데이터에는 변경이 없다.
