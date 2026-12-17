# V2 화면 요구 및 UI 완료 기준

이 문서는 V2 화면 요구와 단계별 기능 대응을 위한 체크리스트다. 삭제된 디자인 원본 및 PNG 파일은 구현 전제로 삼지 않는다. R02에서는 현재 구현 화면과 이 문서의 요구를 대조한다. 원본 디자인의 직접 비교가 필요하지만 자료가 없으면 추정하지 말고 사용자에게 자료 재제공을 요청한다. 표의 화면 명칭은 요구 범위 식별용이며, 확인되지 않은 픽셀·색상·치수를 규정하지 않는다.

## 메뉴와 화면 대응

| Figma 파일명 | 구현 목표/내용 | 실제 데이터·단계 |
|---|---|---|
| 00 · RidgeLens Design System.png | 녹색 계열, 밝은 중성 Surface, 텍스트/상태 색상, 타이포그래피, 컴포넌트/상태/지도 범례 | R02 토큰 및 공통 요소. 정확한 CSS값은 Figma 속성 확인 또는 PNG 추정 |
| 01 · Main Map — Desktop.png | 상단 가로 메뉴, 좌측 산·자동 계절/조회/산 요약/레이어/자료 기준(관측일·대체 표시), 날짜·시간은 고급 조건, 중앙 실제 지도, 우측 결과 카드 4종·상위 후보·구간/경로 탭·정렬·선정 근거·점검 추가 | R02,R03~06,R09,R10. 카드 클릭은 강조만 전환. 산 전체 목록 유지 |
| 02 · Trail Analysis — Desktop.png | 순위/종합 점수/잠재 일조/NDVI/현장 상태 요약, 왜 우선 확인하는가, 모집단/평균/유사 후보, 계절별 NDVI·지형·일조·기상·자료 시각/품질, 점검 대상 추가 | R04~06,R10. Figma 예시 점수·경사·고도·사면방향은 실제 결과 없으면 미산출. 승인 전 종합/유사 후보 비활성 |
| 03 · Trail Comparison — Desktop.png | 구간·경로 탭, 비교 후보 카드, 지표 매트릭스, 노출 비율, 동일 출발·도착·대표 모의일·출발시각, 연결 경로 표시 | R07~09. 등록/검증 경로 기반, 비교 그룹·데이터 기준 고정. Figma A/B/C 예시 금지 |
| 04 · Field Inspection — Planning.png | 후보 선정·점검 계획 목록, 후보별 분석 근거와 계획 등록/제외, 계획 상태 | R10. 분석 후보는 실제 관측이 아님 |
| 04 · Field Inspection — Records & Actions.png | 계획/점검 이력, 관측·조치 기록, 상세 및 상태 | R10 기존 inspection revision 유지 |
| 05 · Admin — Login.png | 좌측 짙은 녹색 브랜드 영역, 우측 로그인 폼, 에러·세션 만료 | R02,R14. 기존 서버 로그인/CSRF 유지 |
| 05 · Admin — Dashboard.png | 등록/분석/자료 상태 및 운영 요약, 작업·검수 현황 | R02,R11,R13. 실제 집계만 |
| 05 · Admin — Sources.png | 산·원천자료 등록, 목록/품질/커버리지/버전 확인 | R02,R12. 원천 변경 미구현 상태 표시 |
| 05 · Admin — Jobs.png | 비동기 작업 목록·상태·시도 이력·실패·재시도 | R02,R11,R13 기존 lease/job 재사용 |
| 05 · Admin — Results.png | 산출물 검수·공개·버전·복원 | R02,R11,R12 기존 publish/restore 연계 |
| 06 · Satellite — Search.png | 산·기간 후보 검색, 탐색 단계·메타데이터·구름량·AOI 품질·밴드 확인 | R11. 실제 STAC 후보 조회/작업 요청 분리 |
| 06 · Satellite — Collection.png | 산별 수집 정책, 실행/실패 이력, 수동 실행 | R11,R13. 스케줄 미구현 시 준비 중 상태 |
| 06 · Satellite — NDVI.png | 사계절 대표 후보 선정, 실제 관측연도·대체 단계·품질/NDVI 생성 작업·공개 결과 | R11,R13. 실제 quality.json/작업/공개 버전 |
| 07 · Settings — Analysis policy.png | 계절 자동, 결과 4종, 기본 상위 10개/대표 모의일·09:00–16:00(제안), 최근/과거 탐색 및 품질 정책, 종합 산식·유사 후보 검증 후 적용, 기상 확인·품질/자동수집·관리자 환경 | R05,R11,R13. 승인 전 읽기 전용/미확정 상태. 임의 설정 저장 금지 |

세부 PNG: `Admin/Data table row.png`, `Admin/Workflow step.png`, `Analysis/Hour column.png`, `Comparison/Segment card.png`, `Comparison/Matrix row.png`, `Decision/Candidate ranking.png`, `Decision/Route candidate.png`, `Decision/Mountain result summary.png`, `Inspection/Public record.png`, `Inspection/Admin queue row.png`, `Inspection/Planning candidate.png`, `Inspection/Plan row.png`, `Inspection/Record work item.png`. Public record라는 파일명은 레퍼런스 이름으로 유지하되 서비스에 공개 사용자 화면을 별도 신설하지 않는다.

## 개정 UX 우선 적용

PNG의 날짜·시간 선택부는 과거 설계다. `06-seasonal-source-policy.md`의 산 선택 기본 자동 조회를 우선하며, 날짜/일조 시간은 고급 조건으로 이동한다. 기존 Figma 스타일은 유지하고 의미가 바뀐 컨트롤 및 자료 기준 표시 차이는 의도된 수정으로 기록한다. 실제 관측일·자료 경과일·과거 대체·갱신 실패를 명시하며 NDVI 날짜와 기상·일조 날짜를 동일하게 강제하지 않는다.

## 화면 상태 공통

- 정상, 로딩, 산 없음/빈 자료, 미산출, 품질 미확인, 권한/세션 만료, API 실패, 구간 없음, 실제 값 0을 각각 구분. 마지막 성공 결과를 계속 보일 경우 기준 조건과 갱신 실패를 표시하고 다른 산 데이터로 오해하지 않게 한다.
- 카드의 기본 강조와 선택 상태, 전체 지도/구간·경로 목록/상세, 점검 추가 버튼은 동일 snapshotId·선택 ID·카드 종류를 공유. 산/계절/고급 조건 변경 시 이전 요청 취소/무효화; 다른 산 자료 섞임 금지.
- 제목·한국어 단위·범례 색상은 원본 우선. 후보 색상은 상대 강조이지 위험/안전 등급이 아니다. 실제 범위·자료 없는 항목의 디자인 예시 숫자를 하드코딩하지 않는다.
- 점수 미승인: `종합 점수 미산출 (평가 기준 검증 전)`; 정렬은 승인 가능한 개별 지표, 이를 명확히 표시. Figma 예시 산출값과 시연용 합성 fixture는 운영 화면에 사용 금지.
- 지도 OSM 출처 표기, OpenLayers 인스턴스/레이어 관리 및 이벤트 해제, ResizeObserver, 지도와 목록 선택 동기화. Figma 그림과 실제 지도 지형은 다를 수 있으며 레이아웃/스타일을 비교한다.

## R06 구현 메모 — 2026-12-11

- 기존 산 선택/중앙 OpenLayers 지도/우측 결과 패널을 재사용하고, 산별 요약과 4개 목적별 구간 순위에 실제 snapshot/READY metric/ranking API를 연결했다. 카드와 순위 목록은 백엔드 status/rank/evidence/exclusion을 사용한다. 경로 분석과 종합 점수는 표시하지 않는다.
- NDVI/sunlight map layer는 snapshot pin에 묶으며, 지도 geometry는 trail `sourceVersion`, 구간 수, ID 집합이 snapshot과 모두 일치할 때만 순위 매핑을 허용한다. 색상은 목적별 상위 10개 상대 순위이며 안전 등급이 아니다.
- R01 API 검증은 수행했지만 시각 검토·실제 브라우저 상호작용은 Chrome DevTools CLI가 `uv_os_get_passwd: ENOMEM`으로 실행되지 않아 NOT_RUN이다. 따라서 목표 PNG와 R06 캡처를 비교하지 않았고 2560×1600/1920×1080/1440×900의 화면 품질을 검증 완료로 기록하지 않는다.

## 시각적 완료 절차

각 화면마다 목표 PNG, 현재 브라우저 캡처, 수정 후 캡처를 동일한 원본 비율/실제 Frame viewport에서 확보. 화면별 목표/실제 차이 목록(헤더, 여백, 너비/높이, 카드, 표, 폰트, 버튼, 상태, 지도 영역) 작성. 실제 지도를 제외한 레이아웃을 원본과 최대한 동일하게 재현하고 남은 차이는 이유 기록. 이미지에서 추정한 값과 확인된 Figma CSS값을 구분. 검증 화면에서 1440×900 및 사용자가 실제 사용하는 해상도와 1280×800 등의 좁은 데스크톱도 확인. PNG가 읽히지 않으면 해당 화면 미검증으로 남기고 디자인을 창작하지 않는다.
