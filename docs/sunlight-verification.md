# 이슈 #13 관악산 잠재 직사 일조 검증

관악산 Copernicus GLO-30 DSM의 N37 E126·E127 타일과 동일한 등산로 291개 스냅샷을 사용했다.
30 m EPSG:32652 격자에서 30 m 등산로 버퍼, 10 km 가림 탐색, 2° 방위각 간격으로
지형을 만들고, 한국시간 5분 구간의 중점에서 잠재 직사 일조를 계산했다.
겨울은 기존 결과가 있는 1월 8일, 나머지 계절은 춘분·하지·추분 부근의 대표일을 골랐다.

태양 고도와 방위각은 pvlib NREL SPA와 Ephemeris를 비교했다. 검증 허용 편차는 각 0.3°다.
이 비교는 두 계산 구현 간 교차 검산이다. 실제 관측 일조 및 기존 세미나 자료와의 대조는
수행하지 않았다.
[pvlib 태양 위치 문서](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.solarposition.get_solarposition.html)
· [Ephemeris 문서](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.solarposition.ephemeris.html)

## 계절별 결과

서비스 영역 5,879셀 모두에서 하루 전체의 유효 일조 분을 산출했다.
낮 길이는 태양 고도가 0°를 넘는 5분 구간을 합한 값이며, 평균 일조는 서비스 영역 셀의 공간 평균이다.

| 계절 | 한국시간 날짜 | 최고 태양 고도 | 낮 길이 | 평균 잠재 일조 | 가림으로 차단된 셀·시점 수 |
| --- | --- | ---: | ---: | ---: | ---: |
| 겨울 | 2026-01-08 | 30.30° | 575분 | 423.7분 | 91,250 |
| 봄 | 2026-03-20 | 52.37° | 720분 | 608.7분 | 62,927 |
| 여름 | 2026-06-21 | 75.99° | 875분 | 766.0분 | 60,222 |
| 가을 | 2026-09-23 | 52.50° | 720분 | 609.6분 | 62,230 |

NREL SPA와 Ephemeris의 최대 편차는 고도 0.0074° 미만, 방위각 0.0135° 미만이었다.
사계절 모두 야간 0분, 시간대별 누적과 하루 합계 일치, 별도 수식으로 계산한 가림 적용 후
일조 분과 래스터 일치를 확인했다.

## 재현

기존 Python 분석 가상환경에 `analysis/requirements-sunlight.txt` 의존성을 설치하고 저장소
루트에서 실행한다. 07~10의 기준 산출물이 다른 위치에 있으면 각 경로를 바꾼다.
출력에는 기존 캐시가 없는 새 디렉터리를 지정한다.

```powershell
$base = 'data/verification'
$terrain = (Resolve-Path "$base/08-terrain/dd9092*/terrain.json").Path
$sun = (Resolve-Path "$base/09-sun/*/sunlight.json").Path
$segments = (Resolve-Path "$base/10-sun-published/*.json").Path
python -B -m analysis.verify_sunlight --tiles "$base/gwanaksan-complete-tiles.json" --trails "$base/00-base/gwanaksan-trails.geojson" --baseline-grid "$base/07-terrain-full/grid.json" --baseline-terrain $terrain --baseline-sunlight $sun --baseline-segments $segments --out "$base/13-seasonal-check"
```

스크립트는 새 디렉터리에서 DSM 준비부터 구간 집계까지 다시 수행한다. AOI·DSM·지형 배열의
체크섬, 일조 GeoTIFF의 좌표계·격자·단위·세 밴드(NoData 포함), 구간별 평균·커버리지·시간
경계를 비교한다. 계절별로 24개 시간대와 하루 합계를 대조하고, 실제 DSM 셀의 경사면 입사와
가림각을 별도 수식으로 검산한다. `verification.json`에 계절별 요약과 분석 버전을 기록한다.

지형 처리 소요 시간은 분석 ID용 체크섬에서 제외했다. 원본 지형 manifest의 파일 체크섬은
`terrainManifestSha256`으로 추적한다. 수정 전 겨울 분석의 ID와 새 ID는 다르며, 기존 지형
캐시와 새로 계산한 지형을 현재 코드로 각각 모의하면 동일한 ID가 나온다. 이 검증은 파일
산출물로 수행했다.

## 캐시 없이 재실행한 결과

- AOI GeoJSON, DSM GeoTIFF, 격자 manifest, 지형 배열 4개의 SHA-256이 기존 산출물과 일치했다.
- 겨울 일조 래스터 25개와 구간 통계 7,275행이 기존 산출물과 일치했다. 기존 지형 캐시를 사용해 다시 모의한 결과와도 래스터 값과 분석 ID가 같았다.
- 기본 설정과 30 m 해상도·10 km 탐색 반경을 명시한 설정에서 격자 manifest와 지형 버전이 일치했다.
- 캐시 없이 지형을 다시 계산하는 데 94.1초가 걸렸다.
- 지형 버전은 dd9092e571fb2dcd0179c8eeb43e8bfac752ba7b074af611b8213ce8b9d35556이다.
- 겨울 일조 분석 ID는 de31576cd3bac50c4f1bcfd8eaf6c8f89cc93c12347e75d6acd193a13e8231e2이다.
- 실행 결과 요약은 data/verification/13-seasonal-cold-replay/verification.json에 있다.
