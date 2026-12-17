# R13 — 정기 수집·분석 실행 및 장애 복구 (기존 23)

P1 / Terra High / R11,R12 / 기존 로드맵 23-ops.md 후속

## 목적

수동 수집/갱신과 원천 재분석이 안정적으로 검증된 후 주기 실행을 추가한다. 기존 PostgreSQL DB queue·Python Worker/attempt/lease·publication을 재사용하고 Redis Queue/Kafka/Airflow를 새로 도입하지 않는다. 자동 데이터 준비와 관리자 검수·공개는 분리한다.

## 실행 정책

- 산별 enabled, collection/provider, AOI/source revision, 최초 과거 탐색 기간, schedule(Asia/Seoul cron), lookback, season/quality policy version, retry limit, next due/last successful cursor 및 실패 상태. 정책 변경 권한/expectedRevision/valid cron 및 기간 제한. 새 정책 기본 disabled. D21/06 제안(초기/부족 계절 단계적 탐색, 증분 lookback 7일, 03:00 일 1회)은 실제 공급자·데이터 검증과 승인 전 활성 금지.
- scheduler는 짧은 tick으로 due target을 확인하고 작업을 **등록**만 한다. 외부 HTTP/NDVI 계산을 scheduler thread/DB transaction에서 수행하지 않는다. 같은 산·정책·기간·source revision 및 작업 종류의 live request key를 DB unique/lock으로 보호. 동일 tick/복수 서버/재시작에 안전.
- 기간: 최초 사계절 확보는 06 탐색 정책의 각 계절별 backfill로 별도 실행. 정기 수집 시작점은 승인된 증분 초기 기간, 이후 마지막 **완전 성공** cursor에서 lookback을 빼고 현재 cutoff까지 half-open [from,to). 부분 페이지 실패·상한·취소·품질 실패 시 의미에 맞게 cursor 업데이트 여부 구분. 수집 성공과 NDVI 생성 성공은 독립 이력. 수집 cursor는 모든 페이지/필수 저장 완료 때만 이동; 후보 미선정은 collection success일 수 있으나 refresh `NO_ELIGIBLE_CANDIDATE`, 공개 불변. 과거 backfill/수동 실행이 정기 cursor를 임의 덮어쓰지 않음. 매일 3년 전체 검색 및 동일 NDVI 재생성 금지. 기존 공개 적합 본 유지, 새 적격 후보 없으면 no-op/미선정 상태. 미래 관측 범위 및 중첩 중복 방지.
- 연계: collection run → 완료된 candidate snapshot → 갱신 조건(새 후보/대표본 부족/정책·원천 변경) 확인 → 필요한 계절만 06 refresh 실행 → 기존 등록/NDVI job → 산출물 검수/공개 대기. 원천 변경 감지는 R12의 검증/영향 분석을 통해 job 생성. 분석 원천 버전이 중간에 변경되면 stale 처리, old publication 유지. 새 job kinds/상태 또는 collection_runs 테이블을 기존 `analysis_jobs/analysis_attempts` 경계에 맞게 확장. 이미 적용된 V12/V13 변경 금지.
- 자동 actor: 개인 관리자 비밀번호 대화형 login 금지. 승인된 서버/Worker service actor 식별 및 DB `requested_by` FK·감사, 실행 범위 최소 권한, secret 외부 설정. 시스템 실행과 실제 관리자 검수자 분리. 승인 없으면 scheduler disabled.

## 동시성·재시도·복구

1. 기존 `AnalysisJobs`/`operations_worker.py`의 claim SQL, `lease_until`, `token`, `attempt`, unique live key, heartbeat, cancel/retry 처리 직접 확인. 필요 시 `FOR UPDATE SKIP LOCKED` 또는 기존 원자적 UPDATE/RETURNING 재사용. claim/attempt 생성 동일 transaction. worker polling bounded, 처리 중 DB transaction 유지 금지.
2. heartbeat는 current token+attempt+RUNNING만 갱신. lease 만료 시 기존 복구 정책으로 재큐/실패(최대 시도 제한); 구 token은 모든 완료/실패/파일 등록·공개 부수효과에서 fencing. 늦은 Worker가 성공을 덮어쓰거나 오래된 파일을 활성화하면 안 됨. attempt별 파일/메타 경로 및 checksum, idempotent register/publish. 취소 시 취소 상태/토큰 검증과 다음 checkpoint에서 중단, 외부 API 호출 timeout. 공개 전 검수와 expected revision 유지.
3. 재시도 분류: transient 429/5xx/timeout/network는 bounded exponential backoff+jitter 및 Retry-After 처리. 401/403/invalid input/품질 부족은 자동 무한 재시도 금지. 큐 재시도와 HTTP 재시도가 곱으로 폭증하지 않도록 정책/최대 시간. 수동 retry는 새 attempt/감사, 이전 파일·이력 보존.
4. run/attempt 이력: 산, 정책 version, trigger SCHEDULED/MANUAL/BACKFILL, 기간, 입력 refs, status, attempt/heartbeat/start/end, counts(검색/새/갱신/skip/실패), error category 및 민감정보 없는 메시지, output IDs, quality/publication state. 실제 STAC 요청/조회 실패 및 partially collected를 구분. next scheduled time은 실제 scheduler 정책 값.
5. 작업 재시작 시 DB queue 및 cursor 지속, docker compose 서비스 재시작 후 복구. 장기 저장: 참조된 source/artifact/history/attempt 보호, orphan cleanup은 dry-run 목록/승인 후. 메트릭(수집 지연, 실행시간, 실패율, queue wait, disk usage), 기존 로그에서 최소 관측. 불필요한 신규 모니터링 인프라 추가 금지.

## 관리자 화면/계약

Figma 06 Collection, 06 NDVI, 05 Jobs/Results, 07 Settings. 활성/비활성, 주기, 증분 기간·과거 탐색 설정·품질 정책, 사계절 대표 관측일/대체 여부 및 실제 최근 성공/실패, 다음 실행, 수동 실행 및 재시도, run과 job/산출물 링크. 수집이 완료되어도 NDVI/공개가 대기면 별도 표시. 정책 변경 저장 시 서버 validation, 활성화 명시, 실패 이유/자료 부족. 브라우저 polling 종료/세션 처리.

## 장애 주입/완료 기준

- 반복 tick에 새 후보/정책·원천 변경 없으면 NDVI 재생성 없음. 과거 backfill 별도 이력 및 cursor 불변, tier별 후보 없음/품질 실패/부분 실패/기존 공개 유지 검증.
- 두 scheduler 인스턴스 동일 due tick, 여러 Worker claim: 한 request/run만 실행. 중복 후보/같은 파일·통계 재등록 방지.
- collection 페이지2 장애 → cursor 미진행, 부분 저장 보존, 재시도 동일 후보 idempotent, 다음 정상 완료 후 커서 전진. 429 Retry-After/403 즉시 실패. 기간 DST 무관 KST 경계·재시작·lookback 검산.
- Worker A claim 후 lease 만료, B 재claim 성공: A의 늦은 heartbeat/완료/등록 부수효과 거부, B만 결과 기록. 프로세스 kill/재시작, 취소/재시도/최대 시도, 파일 생성 중 중단, DB publish 실패 및 복원.
- 품질 미달/새 원천 미검수 → 이전 공개 유지, 검수 승인/expectedRevision 경합·restore. 실제 API/COG 작업 한 회 또는 네트워크 차단 명시. Compose 격리 환경 및 실제 브라우저 확인.
- 신규/기존 DB migration, Python/BE/FE 테스트, 실행서: 활성화/비활성/수동 backfill/재시도·복구/용량 기준 및 실패 처리. 자동 스케줄 활성은 사용자 승인 및 검증 이후. 운영 테스트를 실제로 안 했다면 완료로 보고 금지.

## Codex 프롬프트

```text
R13-scheduler.md, 06-seasonal-source-policy.md와 기존 23번 명세만 진행하세요. 기존 DB queue/Worker/lease/token/attempt/publication을 조사해 스케줄 등록·증분 기간·수집/갱신 연계·장애 복구를 구현합니다. 자동 actor와 정책은 승인 전 비활성 유지, 개인 비밀번호 저장 금지. 중복 tick/동시 claim/lease 만료와 늦은 Worker fencing/부분 실패 cursor/기존 공개 유지 테스트를 격리 환경에서 검증하세요. 관리자 이력 UI와 실행서, progress.md를 기록하고 종료하세요.
```
