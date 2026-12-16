package org.ridgelens.sunlight.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.ridgelens.sunlight.dto.DailySunlightResponse.RasterView;
import org.ridgelens.sunlight.repository.DailySunlightRepository.Day;
import org.ridgelens.sunlight.repository.DailySunlightRepository.Row;
import tools.jackson.databind.json.JsonMapper;

class DailySunlightServiceTest {
  private static final LocalDate DATE = LocalDate.of(2026, 1, 8);

  @Test
  void weightsOnlyCompleteBuffersAndPreservesZero() {
    var result =
        summarize(
            published(600),
            List.of(
                new Row("1", 100, 120d, 1d),
                new Row("2", 300, 360d, 1d),
                new Row("3", 100, 240d, 0.9d)));
    assertEquals(300d, result.summary().meanSunMinutes());
    assertEquals(0.8, result.summary().validLengthRatio());
    assertEquals(0.5, result.summary().exposureFraction());
    assertEquals("PARTIAL", result.qualityStatus());
    assertNull(result.segments().get("3").dailySunMinutes());
    var zero =
        summarize(published(0), List.of(new Row("1", 100, 0d, 1d), new Row("2", 100, null, 0d)));
    assertEquals(0d, zero.segments().get("1").dailySunMinutes());
    assertNull(zero.segments().get("1").exposureFraction());
    assertNull(zero.segments().get("2").dailySunMinutes());
  }

  @Test
  void legacyAndEmptyDatesHaveNoOfficialMeasurements() {
    var legacy = new Day(DATE, "LEGACY", null, null, null, null, null, null);
    var result = summarize(legacy, List.of(new Row("1", 100, 240d, 1d)));
    assertNull(result.summary().meanSunMinutes());
    assertEquals(0, result.summary().validSegments());
    var empty = summarize(legacy, List.of());
    assertNull(empty.summary().validLengthRatio());
  }

  private static Day published(double daylight) {
    return new Day(
        DATE,
        "PUBLISHED",
        "analysis",
        1,
        JsonMapper.builder().build().createObjectNode().put("daylightMinutes", daylight),
        null,
        null,
        null);
  }

  private static org.ridgelens.sunlight.dto.DailySunlightResponse summarize(
      Day day, List<Row> rows) {
    return DailySunlightService.summarize(
        "mountain",
        day,
        rows,
        new RasterView(
            "mountain",
            DATE,
            day.status(),
            day.analysisId(),
            day.revision(),
            "NOT_REGISTERED",
            null,
            day.source()));
  }
}
