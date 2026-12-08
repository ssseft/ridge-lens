package org.ridgelens.weather.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.time.OffsetDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.ridgelens.weather.dto.WeatherReadingResponse;
import org.ridgelens.weather.model.ForecastGrid;
import org.ridgelens.weather.service.WeatherService;
import tools.jackson.databind.json.JsonMapper;

class WeatherTest {
  @Test
  void distinguishesObservedZeroMissingAndNegativeTemperature() {
    var samples =
        KmaWeatherClient.parseObservations(
            """
        202603200900 108 25 3.5 -9 -9.0 -9 1009.7 1020.3 2 1.2 -9.1 2.0 78.0 7.1 0 -9 -9 -9 -9 -9 -9
        """,
            108);
    assertEquals(-9.1, samples.get(0).value());
    assertEquals(0.0, samples.get(1).value());
    assertEquals(180, samples.get(1).minutes());
    assertNull(samples.get(2).value());
    assertEquals("missing", samples.get(3).status());
  }

  @Test
  void readsForecastRangeAndRejectsWrongGrid() {
    var issue = OffsetDateTime.parse("2026-12-08T08:00:00+09:00");
    var json =
        JsonMapper.builder()
            .build()
            .readTree(
                """
        {"totalCount":2,"items":{"item":[
          {"baseDate":"20261208","baseTime":"0800","fcstDate":"20261208","fcstTime":"1000","nx":60,"ny":127,"category":"PCP","fcstValue":"1mm 미만"},
          {"baseDate":"20261208","baseTime":"0800","fcstDate":"20261208","fcstTime":"1000","nx":60,"ny":127,"category":"SNO","fcstValue":"적설없음"}]}}
        """);
    var samples = KmaWeatherClient.parseForecast(json, new ForecastGrid(60, 127), issue);
    assertEquals("range", samples.get(0).status());
    assertNull(samples.get(0).value());
    assertEquals(0.0, samples.get(1).value());
    assertThrows(
        KmaWeatherClient.Failure.class,
        () -> KmaWeatherClient.parseForecast(json, new ForecastGrid(59, 127), issue));
    assertEquals(new ForecastGrid(60, 127), ForecastGrid.fromCoordinates(126.9780, 37.5665));
  }

  @Test
  void midnightWindowAndAccumulationDoNotInventCoverage() {
    var midnight = OffsetDateTime.parse("2026-12-09T00:00:00+09:00");
    var rain =
        new WeatherReadingResponse(
            "1", "rain", midnight, midnight, midnight, 0.0, "mm", 60, "numeric", null);
    var temperature =
        new WeatherReadingResponse(
            "2", "temperature", midnight, midnight, midnight, -2.0, "°C", 0, "numeric", null);
    var measures =
        WeatherService.summarize(
            List.of(rain, temperature), midnight.minusMinutes(5), midnight.plusMinutes(5));
    assertEquals(-2.0, measures.get(0).value());
    assertNull(measures.get(1).value());
    assertEquals(
        0.0,
        WeatherService.summarize(List.of(rain), midnight.minusHours(1), midnight).get(1).value());
    assertNull(
        WeatherService.summarize(List.of(temperature), midnight.minusHours(1), midnight)
            .get(0)
            .value());
  }
}
