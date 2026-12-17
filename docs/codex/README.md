# RidgeLens — 1차 서비스 완성 Codex 실행 패키지

개정일: 2026-12-14 · 기준: 사용자 제공 docs.zip, #27 머지 완료 사용자 보고, 확정 Figma 화면. 이 문서의 작성은 제품 구현·DB 적용·GitHub 상태 검증을 의미하지 않는다.

## 사용법

1. 현재 저장소의 `docs` 폴더를 별도 위치에 백업한 뒤 이 ZIP의 `docs`로 교체한다. 덮어쓰기만 하면 폐기한 구 R10~R16 파일이 남을 수 있으므로 기존 폴더를 먼저 다른 경로로 이동한다. ZIP 이후 추가한 사용자 문서는 비교 후 보존한다. `data`, `.env`, Docker 볼륨은 건드리지 않는다.
2. `AGENTS.md`, 저장소 `README.md`, 현재 `git status`, `origin/dev`와 DB 버전을 확인한다. 최초 실행은 R10이다. 이전 #27의 사용자 보고 머지 SHA/CI/이슈 상태는 R10에서 실제 확인한다.
3. 현재 실행 기준: `00-roadmap.md`, `01-decisions.md`, `02-baseline.md`, `03-screen-map.md`, `04-data-api-contract.md`, `05-execution-rules.md`, `06-seasonal-source-policy.md`, `progress.md`의 최신 기록, 지정된 신규 R단계. 이전 R00~R09와 `07-evaluation-policy.md`, `08-research-references.md`, `09-review-prompt.md`, `archive/v2-pre-monitoring/`은 기존 구현·검증·고도화 참조용이지 새 실행 지시가 아니다.
4. 한 번에 지정한 R단계만 실행한다. 각 파일 끝에 전용 프롬프트가 있다. R10 결과로 실제 계약/필요 파일/결정 상태를 확정하고, R11 이후는 그 결과를 반영해 진행한다.

## 단계 색인

| ID | 명세 | 성격 |
|---|---|---|
| R00~R06 | 기존 산별·구간별 분석 명세와 기록 | 역사 보존 |
| R07~R09 | 기존 경로 등록·분석·비교 및 최종 검증 | 역사 보존, #27 머지 사용자 보고 |
| R10 | [기준선·요구사항·재사용 범위](R10-monitoring-baseline.md) | 조사·결정, 코드 수정 금지 |
| R11 | [일일 잠재 일조 집계](R11-daily-sunlight-metrics.md) | Python/DB/BE |
| R12 | [일일 일조 래스터 공개 및 조회](R12-daily-sunlight-raster.md) | Python/DB/BE |
| R13 | [단일 구간·AOI 환경 집계](R13-spatial-selection-analysis.md) | BE/PostGIS |
| R14 | [연도·계절 조회와 최신 기상](R14-season-weather-context.md) | BE |
| R15 | [Figma 환경 모니터링 화면](R15-monitoring-ui.md) | FE |
| R16 | [위성영상 관리](R16-satellite-management.md) | BE/FE |
| R17 | [운영 관리 및 로그인](R17-operations-auth-ui.md) | FE 및 최소 BE |
| R18 | [통합 검증·인수인계](R18-release-verification.md) | QA/문서 |
| 이후 | [고도화 백로그](19-enhancement-backlog.md) | 별도 승인 |

## 공통 복사용 프롬프트 (최초 R10)

```text
현재 RidgeLens 저장소에서 AGENTS.md, README.md와 docs/codex/README.md, 00-roadmap.md, 01-decisions.md, 02-baseline.md, 03-screen-map.md, 04-data-api-contract.md, 05-execution-rules.md, 06-seasonal-source-policy.md, progress.md의 최신 기록 및 R10-monitoring-baseline.md를 읽어 주세요.
이번에는 R10만 수행합니다. #27 머지 이후 기준 SHA·실제 DB/Flyway·API·Python/Worker·공개 자료 및 Figma를 확인하고 재사용/수정/신규/제외 항목과 결정 필요 사항을 정리하세요. 특히 docs/sunlight-verification.md의 기존 일일 래스터/24슬롯 검증 기록을 확인하고 제품에서 재사용 가능한지 판정합니다. 사용자 제공 ZIP의 이전 R10~R16은 보관소에 있으며 실행하지 않습니다.
R10은 조사·설계만 수행하며 제품 코드·DB·GitHub를 변경하지 않습니다. 선행조건과 미승인 정책을 임의 확정하지 말고 progress.md와 R10 결과 문서를 작성한 후 종료하세요. 다음 단계, 커밋·푸시·PR·머지 금지.
```

## 설계 원본

Figma: https://www.figma.com/design/AUFIwZUlKIm2FCq8PhIf2q/Untitled?node-id=0-1

7개 프레임은 3개 메뉴+로그인과 모니터링의 4개 상태다. 7개 독립 메뉴를 만들지 않는다. 모든 수치와 지도는 설계 예시일 수 있다. Figma 원본 시각 캡처 검증은 별도로 필요하다. 실제 API·데이터와 일치하지 않는 예시 컨트롤은 제품 계약과 합의한 범위를 우선하고 차이를 기록한다.
