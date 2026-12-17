# RidgeLens V2 — Codex 실행 패키지

RidgeLens V2의 개발 명세 패키지다. R00~R16을 관리하며 사용자가 요청한 단계만 실행한다. 기존 코드와 검증 결과를 기준으로 작업하고 단계 결과는 `progress.md`에 기록한다.

## 설치

1. 이 패키지는 `docs/codex/`에 위치한다. 별도 문서 복사 작업은 필요하지 않다.
2. 공통 정책 및 해당 단계 명세를 읽고 실제 코드·자료·검증 환경을 확인한다.
3. 디자인 원본이 저장소에 없으면 현재 구현 화면을 기준으로 검토한다. R02에서 원본 비교가 필요하면 사용자에게 자료 재제공을 요청한다.
4. 사용자가 요청한 단계만 수행하고 실제 결과를 `progress.md`에 기록한다. 다음 단계는 별도 요청 전까지 진행하지 않는다.

## 공통 Codex 프롬프트 (복사해서 단계 ID만 변경)

```text
현재 RidgeLens 작업 트리에서 docs/codex/README.md, 01-decisions.md,
05-execution-rules.md, 06-seasonal-source-policy.md, progress.md 및 지정된 R단계 명세를 읽어 주세요.
산 선택 기본 조회/계절 대표 자료/과거 탐색은 06을 우선하며 날짜·시간 필수 입력을 새로 만들지 않습니다.
해당 명세에 직접 필요한 02-baseline.md, 03-screen-map.md, 04-data-api-contract.md의
관련 절만 참조합니다.

이번에는 R00만 진행합니다. 지정 단계의 선행 조건과 실제 코드/데이터를 확인하고,
해당 단계의 조사·구현 및 검증만 수행한 뒤 docs/codex/progress.md에 실제 결과와 미수행 항목을 갱신하고 종료하세요.
선행 조건 미충족, 정책 미승인, 실제 자료 부족은 차단 사유를 명시하며 임의로 채우지 않습니다.
사용자 변경사항을 보존하고 기존 API/DB/Worker를 재사용하며 운영 DB를 변경하지 않습니다.
실제 수행한 검증과 미수행 항목을 구분하세요. 다음 단계 구현, 커밋, 푸시, PR 생성,
브랜치 삭제, 데이터 초기화는 별도 승인 없이 하지 마세요.
```

`R00`을 `R01` 등으로 변경해서 전달한다. 각 단계 파일 끝의 전용 프롬프트도 단독 복사할 수 있다.

## 파일 구성

- `00-roadmap.md`: 제품 요구, 4가지 결과 카드, 우선순위, 일정 및 기존 로드맵 대응
- `01-decisions.md`: 사용자 검토 및 승인 목록 (결정되지 않은 산식·임계값을 명확히 분리)
- `02-baseline.md`: 원격 브랜치, 기존 API/DB/Worker 계약 및 확인된 제약
- `03-screen-map.md`: 화면 구성 참고 및 단계별 연결 기능·미산출 상태
- `04-data-api-contract.md`: 제안하는 새 API/데이터 계약, 버전/시간/결측/보안 규칙
- `05-execution-rules.md`: 단계별 공통 작업·검증 규칙
- `06-seasonal-source-policy.md`: 계절별 대표 영상 탐색 단계, 시각·품질·버전·갱신 및 검산 규칙
- [평가 정책 초안](../../07-evaluation-policy.md)과 [선행연구 참고자료](../../08-research-references.md)
- `progress.md`: 단계별 결과 및 인계 기록(초기 템플릿)
- `R00`~`R16`: 각각 구현 범위, 구체 설계, 검산·완료 기준, 전용 프롬프트

## 단계 색인

| ID | 명세 |
|---|---|
| R00 | [기준선·요구 승인](../../R00-baseline-and-decisions.md) |
| R01 | [기존 브랜치 통합](../../R01-integration.md) |
| R02 | [현재 구현 화면 기준 UI 검토](../../R02-design-fidelity.md) |
| R03 | [산별 분석 스냅샷](../../R03-analysis-snapshot.md) |
| R04 | [구간 지표와 시간 범위](../../R04-segment-metrics.md) |
| R05 | [분석 정책·후보 순위](../../R05-ranking-policy.md) |
| R06 | [메인 지도·구간 상세 연동](../../R06-dashboard-detail.md) |
| R07 | [경로 네트워크 검수·등록](../../R07-route-network.md) |
| R08 | [경로 통계 및 비교](../../R08-route-analysis.md) |
| R09 | [경로 비교 화면](../../R09-route-ui.md) |
| R10 | [점검 계획·조치 연계](R10-inspection-workflow.md) |
| R11 | [위성 수집·NDVI 관리 연결](R11-satellite-operations.md) |
| R12 | [원천 변경 및 영향 범위](R12-source-refresh.md) |
| R13 | [정기 실행·복구](R13-scheduler.md) |
| R14 | [통합 검증·인수인계](R14-release-verification.md) |
| R15 | [적설 관측 보조 레이어](R15-snow-layer.md) |
| R16 | [잔설/결빙 검증·강설 후 관리](R16-winter-validation.md) |
