# R11 — 날짜별 일일 누적 잠재 직사 일조시간 및 구간 지표

P0 / High / 선행: R10 일일 산출물 조사·M12/M15 적용 가능성 확인

## 목표와 재사용 원칙
시간대별 산행 노출이 아니라 하루 동안 지형 조건상 잠재 직사 일조를 받은 시간의 구간 평균을 제공한다. 실제 날씨/수관 미세환경/결빙 안전과 다르다. `docs/sunlight-verification.md`의 기존 일일 결과 우선, 동일 Python 엔진 유지. 기존 24슬롯/하루 GeoTIFF와 구간 통계가 있을 수 있으므로 신규 알고리즘이나 별도 엔진을 무조건 만들지 않는다. R12와 동일 산출물 identity를 사용한다.

## 처리 계약
- 입력: 산/활성 구간 집합, DSM/terrain version, 정확한 KST simulationDate, algorithm/config, 공간 sampling/NoData 기준. 시각은 [00:00, 다음날 00:00). 일광 분모는 기존 검증의 5분 중점에서 태양 고도>0인 샘플 시간 합계를 우선 재사용; 실제 사용 코드 확인. 기존 설정(30m, 버퍼30m, 10km, 2°, 5분)은 과거 검증 조건이며 임의 기본값 확정 금지.
- 우선순위: (a) 검수 가능한 동일 일일 GeoTIFF 및 구간 통계 재사용 (b) 기존 Python 일일 생성/집계 경로 재실행 (c) 일일 결과 생성 경로가 없고 24슬롯이 모두 존재할 때만 정확한 합산. 모든 슬롯의 시간 겹침/누락, version/config, geometry/공간 지지집합 및 coverage를 확인. 슬롯 평균을 무조건 합산하거나 낮 길이를 1440분으로 계산하지 않는다. 야간 0은 유효; 미계산 밤을 임의 0으로 보충 금지. 승인된 정확한 일광 계산으로 슬롯 불필요성을 입증할 수 있을 때만 별도 완전성 정책.
- 구간 `dailySunMinutes`, `daylightMinutes`, `exposureFraction=dailySunMinutes/daylightMinutes`, coverage/QA/status, 원천 ref. 0≤sun≤daylight; daylight 0은 비율 null. 분모/정밀도와 기존 공간 coverage 의미를 문서화. 결측 시간/공간 지지집합 문제는 PARTIAL/UNAVAILABLE, knownMinutes는 전체 결과 아님. 부동소수점 허용오차는 기존 검증값 근거로 결정.
- 구간별 전체 set을 고정하고 누락 구간도 반환. 산 평균은 승인된 유효 구간의 길이 가중 평균과 유효 길이/전체 길이, 전체/유효 구간 수. QA 참고와 정식 결과 구분. 길이 평균은 래스터 전체 AOI 셀 평균과 다름.

## 저장·공개 및 API
R10에서 기존 exact day window(24h) 행 및 `active_segment_sunlight`·publication의 범위 지원을 확인. 호환되면 기존 테이블/Worker/등록을 사용; 시간창 의미 충돌 시 별도 daily identity/자료 연결을 위한 최소 migration. 공개 전에 completeness/품질/terrain/trail 검증, 이전 공개 결과 보존, expectedRevision 및 새 version. 봉인 snapshot/READY metric 불변성 유지. 동일 요청 중복 방지. Python 분석은 Worker/기존 CLI; 조회에서 계산하지 않는다. 정확한 날짜/산/버전 읽기 계약 및 날짜 목록을 R14에 제공. 구간 일괄 조회로 N+1 방지. R12 raster가 연결되지 않았으면 별도 상태 반환. 기존 1시간 및 경로 계산을 변경하지 않는다.

## 검증
- 합성: 낮 600분, 유효 일조 240분→40%; 모두 0→0%; 일부 daylight 슬롯 누락→전체 null; 60분 일조가 해당 30분 슬롯에 들어가면 오류; 중복/다른 terrain/config/지지집합 거부; daylight 0 비율 null.
- 길이 가중: 100m 120분+300m 360분+100m 결측→300분, 유효 길이 400/500=80%; QA 참고와 정식 분리.
- 과거 검증 관악산 2026-01-08 낮 575분, 서비스 영역 셀 평균 423.7분 및 25개 래스터/7,275행은 재현 근거. 실제 파일/버전 확인 및 구간 일일 통계 대조. 이를 산 전체 등산로 평균으로 사용 금지. 북한산 자료는 확인 후 정상 또는 미확보 상태.
- 격리 신규/업그레이드 DB, validate, 이전 확정 행/공개/경로 지문 보존, idempotency, 미인증/잘못된 산·날짜/다른 버전/결측. 실제 HTTP와 Python 검산, 기존 시간대별 API 회귀.

## 완료 기준
적어도 한 실제 산·정확한 날짜에서 일일 구간 결과를 원천과 검산하고 API/DB의 identity 일치를 확인. 자료 부재라면 계산 검증과 실제 자료 미확보를 분리하고 R12 의존성을 명시. 하루 합계를 가짜 시간대별 값으로 대체하지 않는다.

## Codex 프롬프트
```text
R11-daily-sunlight-metrics.md와 R10 결과를 읽고 R11만 진행하세요. 기존 하루 일조 래스터/구간 결과 및 Python 엔진을 우선 재사용하고 정확한 날짜의 일일 구간 지표·낮 길이·coverage·품질·버전·공개 조회를 구현 또는 보완합니다. 슬롯 완전성 및 공간 지지집합을 입증하지 못하면 전체 합계는 null. 기존 시간대별/경로 계약·불변성 보존, 격리 DB와 실자료 검산 및 progress 기록 후 종료하세요. R12 UI/래스터 제공, 이후 단계, 실제 DB 변경, Git 작업 금지.
```
