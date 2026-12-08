# 13–15 · 산별 기상, 산행 시각, 구간 비교

## 수집과 자료 기준

기상청 API허브의 [ASOS 시간자료](https://apihub.kma.go.kr/apiList.do?apiSeq=5)와 [동네예보 단기예보](https://apihub.kma.go.kr/apiList.do?apiMov=4.+%EB%8F%99%EB%84%A4%EC%98%88%EB%B3%B4%28%EC%B4%88%EB%8B%A8%EA%B8%B0%EC%8B%A4%ED%99%A9%C2%B7%EC%B4%88%EB%8B%A8%EA%B8%B0%EC%98%88%EB%B3%B4%C2%B7%EB%8B%A8%EA%B8%B0%EC%98%88%EB%B3%B4%29+%EC%A1%B0%ED%9A%8C&seqApi=10&seqApiSub=286)를 사용한다. `.env`의 `KMA_API_KEY`와 두 API의 활용 권한이 필요하다. 데이터는 운영자가 수집 명령으로 갱신하고 브라우저는 저장된 결과를 조회한다.

```powershell
docker compose run --rm --no-deps backend --spring.main.web-application-type=none --ridgelens.weather.import=true --mountain=gwanaksan --from=2026-03-20T09:00:00+09:00 --to=2026-03-20T16:00:00+09:00
docker compose run --rm --no-deps backend --spring.main.web-application-type=none --ridgelens.weather.import=true --mountain=bukhansan --issue=2026-12-08T14:00:00+09:00
```

과거 예보 발표본의 제공 범위 밖이면 현재 제공 중인 발표 시각으로 수집한다. 시간 관측은 과거 구간을 한 번에 최대 31일 조회한다. 등록된 ASOS 후보의 산 대표점과의 거리를 비교하고 동거리에서 산 표고가 있으면 표고 차이를 사용한다. `mountain_weather_station.override_station_id`로 대표 관측소를 수동 지정할 수 있다. 예보 격자는 기상청 DFS 변환을 사용한다. 후보 관측소 좌표·표고는 기상청 지점정보를 기준으로 한다. [서울](https://data.kma.go.kr/tmeta/stn/selectStnDetail.do?isSelectStn=Y&pgmNo=82&stdStnNo=108) · [수원](https://data.kma.go.kr/tmeta/stn/selectStnDetail.do?isSelectStn=Y&pgmNo=82&stdStnNo=119)

관측은 지점·요소·관측 시각, 예보는 격자·요소·발표 시각·유효 시각으로 조회한다. 같은 원문 재수집은 행을 추가하지 않고 바뀐 원문은 수집 시각과 함께 보존한다. ASOS 강수량은 11~3월 3시간, 4~10월 1시간 누적이며 신적설은 3시간, 적설 깊이는 시점값이다. 동네예보 강수량과 신적설은 1시간 누적이다. 수치 0, API 결측값, `1mm 미만` 같은 범위를 구별한다.

## 산행 구간 결합 계약

`GET /api/mountains/{mountainId}/trails/{segmentId}/context`에 `from`, `to`를 오프셋과 함께 전달한다. 필요할 때 `asOf`, `assetId`, `season`을 지정한다. 시각은 `ISO 8601`이며 응답의 산행 시간대는 한국시간이다. 구간 ID는 지도와 동일한 구간을 가리킨다.

```json
{
  "hikeWindow": {"from": "2026-03-20T09:00:00+09:00", "to": "2026-03-20T10:00:00+09:00"},
  "mode": "retrospective",
  "vegetation": null,
  "sunlight": {"analysisId": null, "segment": null},
  "weather": {"provider": "KMA", "kind": "observation", "sourceCode": "108", "status": "ok"},
  "qualityReasons": ["sunlight_unavailable", "vegetation_unavailable"]
}
```

위 JSON은 필드를 축약한 계약 예다. 기온은 요청 시간대 내 정시 시점값의 평균이고 적설 깊이는 같은 시간대에서 마지막으로 제공된 값이다. 강수·신적설은 유효 누적 구간이 요청 범위를 빠짐없이 덮을 때만 합산한다. 각 요약에는 원본 식별자, 유효·발표·수집 시각이 있는 표본을 포함한다. `asOf`를 지정한 `weather_as_of`는 당시 저장된 기상 버전만 사용한다. NDVI와 잠재 일조는 각 자료의 자체 메타데이터와 분석 ID를 반환한다. 산행 시간이 자정을 넘으면 동일한 한국시간 구간으로 조회하고, 모의 일조는 시간대가 일치하는 결과를 사용한다.

## 구간 비교

지도에서 기준 구간을 A로 지정한 뒤 두 번째 구간을 B로 고른다. 같은 시간대·일조 분석 ID에서만 일조 차이를 계산하고, 같은 관측 영상의 NDVI만 비교한다. 산 대표 기상은 비교 영역에 한 번 표시한다. 15분/35분은 A가 20분 짧음, 0분/0분은 같음, 미계산은 비교 제한으로 표시한다.

## 로컬 검증 결과

관악산과 북한산의 기본 관측소는 서울 ASOS `108`이다. 수평 거리는 각각 13,999m와 9,771m다. 서울 관측소 표고는 85.67m이며 로컬 산 레코드에는 산 표고가 미입력 상태였다. 예보 격자는 각각 `(60,124)`, `(60,129)`다. 2026-12-08 14시 발표본의 API 호출이 두 격자에서 성공했고 기온·강수·신적설은 각각 총 198행씩 적재했다. 관측소 메타데이터 API는 별도 권한이 필요해 지점 좌표와 표고를 공개 보고서에서 확인했다.

| 출처와 시각 (한국시간) | 요소 | 원문 | 정규화된 값 | 단위·범위 |
| --- | --- | --- | --- | --- |
| 서울 108, 2026-03-20 09시 관측 | 기온 | `5.6` | 5.6 | °C, 시점값 |
| 서울 108, 2026-03-20 09시 관측 | 강수량 | `-9.0` | `null` | mm, 180분 누적 |
| 북한산 `(60,129)`, 2026-12-08 14시 발표·18시 유효 | 강수량 | `강수없음` | 0 | mm, 60분 누적 |
| 북한산 `(60,129)`, 2026-12-08 14시 발표·18시 유효 | 신적설 | `적설없음` | 0 | cm, 60분 누적 |

`23:55~00:05` 요청은 한국시간 3월 20일에서 21일로 넘어갔고, `00:00` 실제 관측 5.0°C가 선택됐다. 빈 시간대는 HTTP 400, 예보 저장 범위를 벗어난 요청은 기상 자료 없음으로 응답했다. 같은 관측을 재수집하기 전후의 `weather_sample` 총 행 수는 456으로 일치했다.

별도 임시 DB에서 Flyway 10개를 적용했다. 08시 기준에는 06시 발표본, 09시 30분 기준에는 09시 발표본만 선택했다. 09시 발표본에 강수 요소가 없을 때 06시 발표본의 값을 섞지 않았다. 타임아웃과 호출 제한 상태를 구별했고 별도 자료인 NDVI와 잠재 일조는 유지됐다.

| 관악산 A/B 브라우저 표본 | 대표 기온 | 잠재 직사 일조 비교 |
| --- | ---: | --- |
| 2026-03-20 09–10시 | 5.6°C | A가 1.4분 짧음 |
| 2026-03-20 15–16시 | 13.7°C | 두 구간 결과가 같음 |
| 2026-11-03 15–16시 | 16.7°C | A가 6.1분 짧음 |

API 응답과 브라우저 캡처는 로컬 `data/verification/13-15-weather/`에서 확인할 수 있다.
