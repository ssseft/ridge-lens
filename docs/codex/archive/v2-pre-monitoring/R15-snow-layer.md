# R15 — 선택 고도화: 적설 관측 보조 레이어 (기존 24)

P2 / Terra High / R11,R12 / 기존 24-snow-layer.md 후속

## 목적

Sentinel-2 기반 관측 시점의 적설 후보 지표를 제공한다. 실제 적설 깊이, 노면 잔설·결빙 여부, 미래 위험을 직접 예측하지 않는다. 사용자의 겨울 관리 필요·실제 밴드 및 현장 자료 확보 후 착수한다. 기존 상세 24번 명세를 함께 확인.

## 데이터·처리

- Sentinel-2 L2A green(B03), SWIR(B11), SCL 및 source metadata/실제 collection asset keys 확인. NDSI=(green-SWIR)/(green+SWIR), reflectance scale/offset·NoData·분모0 처리. 기존 NDVI와 달리 snow/ice SCL 분류를 무조건 제외하지 않는다. 구름·그림자·NoData·저품질은 별도 mask, snow SCL과 NDSI 후보의 차이 기록. 분석 grid는 B11 등 실제 낮은 공간 해상도에 맞춘 정합/리샘플링(연속 반사율과 분류 nearest 처리 구분). 고해상도 노면 추정 주장 금지.
- AOI/등산로 buffer coverage, 관측일·시간·원천 ID/버전/품질·알고리즘/설정. NDSI 범위 -1~1, 임계값은 승인된 검증 정책만 사용. 일반적 후보 분류값을 검증 없이 운영 기준으로 강제하지 않음. 정량 레이어와 후보 분류가 별도임을 명시.
- 기존 raster registry/COG/segment stats/analysis job/publication를 재사용 가능한 범위에서 확장. NDVI 필드에 NDSI를 저장하거나 NDVI 범례를 그대로 사용하지 않는다. 별도 metric kind/type/단위 및 검수·공개 version. metadata/계절 대표 NDVI 공개본 교체와 독립. 같은 데이터 재등록 및 실패 시 기존 공개 보존.
- 화면: 관측일을 명시한 적설 후보 레이어 및 범례, 유효 관측 범위와 품질, 구간별 참고 통계. 메인 카드의 실제 강설 evidence와 위성 후보는 별개(장면 관측일·구름·위성 해상도). 실제 노면 눈/얼음 확정, 적설 깊이 숫자 금지.

## 검증

- 합성 green=0.6,SWIR=0.2 → NDSI 0.5; green=SWIR=0 → null. NoData/cloud/shadow 제외, valid snow-class 처리, -1~1/float. 실제 band grid mismatch/scale/offset 검산.
- AOI 100 pixels에서 80 valid → valid fraction 0.8(합성), 20 excluded의 이유. 원천 footprint/마스크/COG 표본값과 지도 색상·Range 응답 대조. 관측 시점과 실제 현장 관측 비교 가능 범위만.
- 잘못된 band/quality 미달/실패/중복/검수 전 공개 금지, 기존 NDVI·일조·구간/경로/점검 회귀. DB/FE/BE/Python 검사.

## 완료 기준

실제 또는 명시된 합성 검증의 NDSI 생성/등록/지도 및 품질 설명, 운영 공개는 검증·승인된 기준만. NDSI로 결빙·안전 판단하지 않음. R16에 관측 자료/검증 제한 전달.

## Codex 프롬프트

```text
R15-snow-layer.md와 기존 24번 선택 명세만 수행하세요. Sentinel-2 B03/B11/SCL·반사율 및 grid를 실제 확인해 NDSI 관측 보조 레이어를 기존 raster/검수·공개 구조와 분리된 metric으로 연계합니다. 승인 없는 적설 분류 threshold나 결빙/위험 예측은 적용하지 않습니다. 합성·실자료 검산, 결측/품질/실패 시 이전 공개 보존을 검증하고 종료하세요.
```

## NDVI 대표본과 적설 관측 구분

06의 과거 계절 NDVI 대체 정책을 NDSI의 실제 강설 후 적설 관측에 적용하지 않는다. 과거 적설 후보를 현재 강설 상태로 대체하지 않으며 관측 시점과 이벤트의 관련성을 검증한다.
