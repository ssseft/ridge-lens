# 06 — 계절별 대표 자료 선정 및 단계적 과거 탐색 정책

2026-12-11 개정 · 사용자 합의: 산 선택 중심, 계절별 대표 NDVI 자동 선택 및 최근 영상 부족 시 과거 동일 계절로 확대, 최신 기상과 별도 관리. 아래 구체 수치(3년, 80%, 일 1회, 중첩 7일)는 초기 제안 설정이며 실자료 검증 및 운영 활성 승인 필요. 이 문서가 이전 날짜 중심 설계와 충돌하면 이 문서를 우선한다. R00에서 실제 코드·설정과 대조한다.

## 1. 데이터별 시간 의미

| 자료 | 기준 | 기본 선택 |
|---|---|---|
| 분석 화면 | referenceDate, asOf (KST) | 오늘 날짜의 계절 자동 선택; 산만 선택해도 조회 |
| NDVI | observedOn/observedAt, sourceSeasonYear | 현재 계절에 연결된 검수·공개 대표 영상; 관측일이 오늘일 필요 없음 |
| DSM/등산로 | source revision, 제작일/적용일 | 검수된 활성 원천 버전 |
| 잠재 일조 | simulationDate, windowFrom/To, terrain/trail version | 관리자 지정·검수된 해당 계절 대표 모의일 및 공통 비교 시간창; 없으면 미산출 |
| 기상 | observedAt/issuedAt/validAt, station/grid | 최신 유효 관측 및 사용 가능한 예보를 별도 표시; NDVI 관측일에 맞추지 않음 |
| 점검 | actual inspection time | 실제 관측 및 조치 이력 |

고급 조건으로 계절/관측 영상/모의일·시간대 변경을 제공할 수 있으나 기본 산 선택 흐름에 필수 날짜·시간 입력 없음. `referenceDate`는 대표 자료 선택 기준이지 모든 자료의 공통 측정일이 아니다. 일조 기본 09–16은 Figma 비교 설정이며 운영 기본값으로 적용 전 승인 필요. 대표 모의일은 계절별 실제 계산/공개된 날을 관리자 설정으로 지정; 특정 날짜를 임의 합성하지 않는다. 미래 모의일 자체는 기하학적 시뮬레이션으로 가능하나 당일 실제 일조/기상 관측으로 표현하지 않는다. 과거 모드에서도 최신 기상을 과거 관측처럼 표시하지 않는다. 날짜별 정밀 모의는 고급 기능이며 정확한 슬롯만 조회한다.

## 2. 계절과 탐색 기준

한국시간 `Asia/Seoul`, 봄 3–5월·여름 6–8월·가을 9–11월·겨울 12–2월. 기존 CLI 규칙 `winter 2027` = 2026-12-01~2027-02-28. 목표 계절연도(targetSeasonYear)와 원천 영상 계절연도(sourceSeasonYear)를 별도로 관리한다. 기본 현재 계절 anchor = referenceDate. 다른 계절 기본 anchor는 referenceDate 이전 가장 최근에 종료된 해당 계절의 마지막 날(제안, R00에서 확인). 예: 2026-12-11의 봄/여름/가을은 각각 2026-05-31/08-31/11-30. 명시적 과거 관측/계절연도 조회는 자동 기본 선정과 구분. 미래 관측 사용 금지. 모든 날짜 연산은 달력 월·년 단위; 월말/윤일은 해당 월의 유효 마지막 날짜로 보정한다. 날짜 범위를 포함형으로 표시하고, 전송/SQL은 KST [start 00:00,end 다음날 00:00)에서 UTC instant로 변환, 실제 수집 상한은 asOf(서버 실행 시각)까지. 부분 날짜도 미래 관측 제외.

## 3. 단계별 탐색

각 단계는 해당 목표 또는 과거 발생연도의 **동일 계절**로 잘라 적용한다. 원시 기간이 다른 계절을 포함해도 그 영상은 최종 후보가 아니다. 날짜가 겹치면 provider+collection+itemId+원천 revision으로 중복 평가하지 않는다. 전체 검색은 최근 3년 이내(초기 제안; anchor 기준 달력 3년, 포함)에서만 수행하고, 보존된 기존 공개 영상은 검색 상한보다 오래됐더라도 삭제하지 않는다.

| tier | 원시 날짜 범위 | 2026-12-11 겨울 예시(실제 유효 날짜 범위) |
|---|---|---|
| RECENT | anchor−1 calendar month ~ anchor | 2026-12-01~12-11 (원시 11-11~12-11) |
| PREVIOUS_YEAR | anchor−1 year ±1 calendar month | 2025-12-01~2026-01-11 |
| TWO_YEARS_AGO | anchor−2 years ±1 calendar month | 2024-12-01~2025-01-11 |
| SAME_SEASON_EXTENDED | 위 3개 단계에서 아직 평가하지 않은, 최대 3년 이내 동일 계절 전체 | 2023-12-11~2024-02-29, 2024-12-01~2025-02-28, 2025-12-01~2026-02-28, 2026-12-01~12-11 중 미평가 범위 |
| RETAINED / UNAVAILABLE | 기존 검수·공개 대표본 유지 / 없으면 자료 미확보 | 실제 관측일과 경과 기간·갱신 실패 이유 노출 |

2년 전 ±1년 전체를 검색하는 대신 동일 시기 ±1개월, 이후 동일 계절 전체로 확장한다. 사용자 의도인 과거 자료 활용은 유지하면서 계절 혼입을 막는다. 3년 상한은 과거 조회 깊이이지 영상 삭제/만료 기준이 아니다. 과거 영상은 현재 계절 대표 자료일 수 있으나 관측연도/season_year를 현재로 변조하지 않는다. `selectionTier`, 실제 검색 구간, 후보 수·품질 제외 이유, 정책 버전·선택일을 기록한다.

### 실행 알고리즘

1. 등록 산 AOI와 등산로 활성 버전, target season/year, anchor/asOf, provider/collection, 정책 버전을 고정한다. 이미 준비된 후보를 재사용하고 필요한 기간을 수집한다. 메인 대시보드 조회에서 외부 API를 호출하지 않는다.
2. tier별 수집을 완전히 성공시킨 뒤 후보 품질을 평가한다. 후보가 0건이거나 **모든 후보가 명시적 품질 미달/사용 불가**라면 다음 tier. 일부 평가 실패, 페이지 제한, 네트워크/권한 실패는 후보 없음으로 취급하지 않는다. 상태 `INCOMPLETE`/`FAILED`로 남기고 정책에 따른 재시도; 기존 공개 유지. 임의로 과거 후보 확정 금지.
3. 품질 게이트를 통과한 후보가 하나 이상이면 해당 tier에서 선정하고 더 오래된 tier의 신규 검색을 중단한다. 품질·계절 적합성·최신성 tie-break는 승인된 기존 알고리즘 우선; 변경 시 제안: AOI 유효 비율 내림차순 → 관측일과 해당 tier anchor의 절대 거리 오름차순 → 실제 관측시각 내림차순 → 안정적 item key. 실제 등산로 유효 coverage는 별도 확인. scene cloud cover는 정렬/예비 검색 정보이며 AOI 품질 대신 사용하지 않는다.
4. 기존 공개본과 비교: 후보가 더 오래됐다는 이유만으로 최신의 사용 가능한 공개본을 교체하지 않는다. 동일 입력과 정책은 no-op, 후보가 최신/품질 개선 조건을 만족하는지 검수 화면에서 설명. 과거 영상으로의 강제 교체는 기존 본이 유효하지 않거나 관리자가 사유를 명시하고 승인한 경우에 한함. 새 생성/통계 실패·미검수·publication 충돌 시 기존 공개본 보존. 적합한 본이 없으면 미확보.
5. 후보 NDVI 산출·등록 및 기존 NDVI job 연결 후 관리자 검수, expectedRevision 공개/복원. 원천 변경 중에는 활성 결과를 혼합하지 않는다. 자동 수집/생성은 자동 공개 아님.

## 4. 품질 평가 및 대표본 연결

- 기존 `analysis/ndvi_refresh.py` 및 `refresh_season.py`의 B04/B08 reflectance, scale/offset, SCL 정렬, NoData 및 분모 검증을 재사용. 확인된 기존 SCL accepted [4,5,6]은 검증 후 유지/변경. 적설 SCL 11은 NDVI 유효 픽셀에서 제외하는 기존 방식을 존중; NDSI 정책과 분리한다. 전체 산 AOI B04 grid의 대상 픽셀 수가 분모, 마스크 통과 및 유효 NDVI가 분자. AOI 100개 중 80개 유효 = 0.80. 초깃값 `minimumAoiValidFraction=0.80`(>= 통과), 실자료 검증 후 운영 적용. 구간/경로 커버리지 기준 D10과 별개이며 AOI 통과가 모든 구간 유효를 뜻하지 않는다. 구간 QA 미확인/결측은 기존 순위 제외 규칙 유지. 실제 등산로 주변 유효 비율과 대상 구간 수를 보고하고 임의 추가 threshold를 만들지 않는다.
- 한 산의 사계절 각각 활성 대표본 하나. 서로 다른 관측 연도 허용. 목표 계절과 실제 관측 계절연도를 독립 저장. 기존 `mountain_raster_assets.season_year`는 실제 관측연도 기준 유지. target season slot/active pointer를 기존 publication 구조 확장으로 표현(필요 시 새 매핑 테이블); asset metadata 재작성 금지. 현재 시즌 조회에서 기존 공개 대표본이 있으면 실제 출처와 freshness/ageDays 표시; 3년 이전 retained도 명확히 표시. 미승인/품질 미확인 기존 본은 참고 표시만, 순위 자격은 기존 정책 따름.
- `RECENT`/`PREVIOUS_YEAR`/`TWO_YEARS_AGO`/`SAME_SEASON_EXTENDED`/`RETAINED`/`UNAVAILABLE`, `targetSeasonYear`, `sourceSeasonYear`, `observedOn`, `ageDays`(referenceDate−observedOn, local dates), `fallback`, AOI quality numerator/denominator, `selectionPolicyVersion`, `selectedAt`, `publicationRevision`, `lastAttemptStatus/Reason`을 제안 계약으로 반환. selection tier와 publication 갱신 실패는 독립 상태. 레거시 본의 실제 tier 미확인 시 `LEGACY_UNKNOWN` (근거 없이 tier 부여 금지).

## 5. 운영 정책 및 단계 분리

| 설정 | 초기 제안 |
|---|---|
| recentMonths / historicalWindowMonths | 1 / 1 |
| maximumHistoryYears | 3 (>=2, 운영 한도 검증) |
| minimumAoiValidFraction | 0.80 |
| sameSeasonOnly | true |
| representativeCount | 1 per mountain + season |
| collectionSchedule / overlapDays | 일 1회(03:00 KST 제안) / 7일 제안 |
| publication | 관리자 검수 후 공개, 실패 시 이전 본 유지 |

정기 수집은 최근 성공 커서 기반 증분 메타데이터 수집; 사계절 초기 확보/부족 계절 backfill 및 대표 갱신 탐색은 별도 실행. 매일 3년 전체를 검색하거나 매일 NDVI를 계산하지 않는다. 새로운 후보·정책/원천 변경·대표본 부족 등 갱신 조건에 해당할 때만 평가/생성, 요청 키로 중복 방지. 정기 커서와 backfill 이력 분리, 외부 실패 시 커서 전진 금지. scheduler 활성 및 서비스 actor는 R13 승인/검증 후. R03은 공개 자료 읽기/선택 계약만 구현, R11에서 자동 fallback 탐색/수동 갱신 실행 구현, R13에서 주기화. R11 이전 R03은 실제 기존 공개본만 조회 가능; 적합 본이 없으면 미확보, 자동 수집 완료 주장 금지.

## 6. 필수 검증

- KST 경계, 12월~2월 겨울 연도, 2/29·월말, 미래 관측 금지, 다른 계절 제외, 3년 검색 상한, tier 간 중복 제거.
- 2026-12-11 예: 12-09 0.35 / 12-05 0.65 / 12-01 0.78 → 최근 tier 전부 미달, 2025-12-15 0.96 → 과거 대체 선정(가상 데이터). 0.80은 경계 통과. 해당 관측일 ageDays=361, source winter 2026 / target winter 2027. 최신 관측이 있어도 QA 실패면 선택 금지. 품질 미달과 네트워크 장애 구분.
- 전 단계 후보 없음/품질 미달 → 기존 검수 공개 유지, 없으면 미확보; 오래된 후보가 정상 최신 공개본을 자동 교체하지 않음. R11 전 이미 공개된 과거 본 읽기/미확보 경로 검증.
- 후보 중복/다중 산/AOI clip, 같은 scene 재평가/등록 idempotency, 기존 실제 계절연도·asset provenance·snapshot/점검 근거 보존. 과거 대체 본이 일조/기상 날짜를 바꾸지 않음.
- 4계절 각각 서로 다른 연도·일조 모의일·기상시각 표시; 산 선택만으로 조회, 고급 조건 변경도 기존 기능 유지. 합성 fixture 수치와 실제 결과 구분.
