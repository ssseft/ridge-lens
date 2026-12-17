# R12 — 일일 잠재 일조 래스터 등록·공개·지도 조회 계약

P0 / High / 선행: R11 일일 identity/구간 지표

## 목표
일일 누적 잠재 직사 일조시간의 기존 GeoTIFF를 지도용으로 조회 가능하게 한다. R11과 동일 날짜·산·terrain/trail/config·analysisId의 결과만 연결. 새 일조 계산 엔진/일일 지표 중복 생성 금지. FE 실제 토글 구현은 R15.

## 구현
1. R10/R11의 기존 일일 raster manifest와 Python 출력 경로, 밴드/단위/NoData/CRS/grid/checksum 및 범위를 확인. 기존 COG인지 GDAL/기존 검증 도구로 점검. 필요 시 기존 변환 경로로 COG 생성(압축/overview/resampling이 수치 의미를 변경하지 않도록 검증). NoData와 유효 0, 분 단위와 비율, 다중 밴드를 구분. 파일 경로·등록 메타·크기·권한·경로 traversal·임시 파일 정리 검증.
2. 기존 raster_assets/등록 API 및 SUNLIGHT Worker, publication을 재사용. 파일과 구간 집계 identity를 함께 검증하여 준비 상태/검수/공개를 연결. 기존 결과가 참조한 파일을 덮어쓰지 않음. 공개 경합 expectedRevision, 실패 이전 공개 보존, 기존 복원 규칙. 파일 누락·checksum 불일치·다른 산/날짜/terrain/trail은 거부. 일일 결과가 검증돼도 raster 미확보는 독립 상태.
3. 기존 COG content HTTP Range 제공 계약 재사용. 200 전체/206 부분, Content-Range, Range 유효/416, Content-Type, 캐시/ETag 및 auth/CORS 실제 정책 확인. 목록/메타 조회에서 실제 파일이 존재하는지 확인; 보호 대상 파일의 권한 우회 URL 금지. 새로운 외부 저장소 도입 금지.
4. 반환 메타에 raster/analysisId/date/unit/daylightMinutes/band/NoData/extent/sourceRefs/공개 revision. 선택된 일일 지표와 다른 버전의 raster는 지도에서 표시할 수 없도록 계약 제공. NDVI raster 기존 동작 유지. 내부 레이어 중첩 설정은 R15 M17 적용.

## 검증
- 실제 일일 raster의 CRS/extent/grid/밴드와 표본 셀 비교, 유효 0/NoData 확인. 모든 값 0~daylightMinutes, 허용 오차 근거 기록. 같은 구간 버퍼 재집계와 R11 평균 대조(래스터 셀값과 구간 평균을 직접 동일시하지 않음).
- 등록 중복/다른 날짜·산/손상·파일 경로/미검수/권한·복원, 실패 후 이전 공개 유지. Range 206 및 byte 정확도, 잘못된 범위 416(기존 실제 계약 우선), 기존 NDVI COG 회귀. COG 지도 테스트용 최소 읽기 확인 가능, 본 UI는 R15.
- 신규 schema가 필요하면 최대 Flyway 번호 확인, 격리 신규/업그레이드 및 지문·validate. 자료 부족 시 정상/빈/오류 명시.

## 완료 기준
일일 일조 API의 동일 버전 raster를 등록/검수/공개 조회하고 실제 Range와 표본 수치를 확인. raster와 구간 지표가 따로 공개되어 불일치할 위험을 방지하거나 명확히 차단. 새 시각적 UI는 작성하지 않는다.

## Codex 프롬프트
```text
R12-daily-sunlight-raster.md 및 R11 결과만 기준으로 R12를 진행하세요. 기존 일일 GeoTIFF/COG와 등록·Worker·공개/Range를 재사용하여 동일 analysisId의 일조 래스터를 안전하게 연결합니다. 실제 band·단위·CRS·NoData·checksum 및 Range 검산, 잘못된 버전/실패/권한/공개 보존, 기존 NDVI 회귀를 수행하세요. 제품 DB 실제 적용 및 UI 개편/R13 이후/Git 작업 금지. progress.md 기록 후 종료하세요.
```
