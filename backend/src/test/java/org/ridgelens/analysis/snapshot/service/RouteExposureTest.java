package org.ridgelens.analysis.snapshot.service;

import static org.junit.jupiter.api.Assertions.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class RouteExposureTest {
  private final JsonMapper json = JsonMapper.builder().build();

  @Test
  void reachesExactSlotBoundaryWithoutRequestingAnotherSlot() {
    var start = OffsetDateTime.parse("2025-01-15T09:00:00+09:00");
    var slot = slot(start, start.plusHours(1));
    var result =
        RouteExposure.calculate(
            List.of(
                new RouteExposure.Segment("1", 1015, slot),
                new RouteExposure.Segment("2", 1015, slot)),
            start,
            2.03,
            null);

    assertEquals(60d, result.movementMinutes());
    assertEquals("REFERENCE_ONLY", result.sunlight().status());
    assertEquals(60d, result.sunlight().knownMinutes());
    assertEquals(0d, result.sunlight().unknownMinutes());
    assertNotNull(result.sunlight().exposureMinutes());
  }

  @Test
  void distinguishesArrivalJustBeforeAndAfterSlotEnd() {
    var start = OffsetDateTime.parse("2025-01-15T09:00:00+09:00");
    var slot = slot(start, start.plusHours(1));
    var before =
        RouteExposure.calculate(
            List.of(new RouteExposure.Segment("1", 2029.999, slot)), start, 2.03, null);
    var after =
        RouteExposure.calculate(
            List.of(new RouteExposure.Segment("1", 2030.001, slot)), start, 2.03, null);

    assertEquals("REFERENCE_ONLY", before.sunlight().status());
    assertEquals(0d, before.sunlight().unknownMinutes());
    assertEquals("MISSING_OR_UNVERIFIED_SLOTS", after.sunlight().status());
    assertNull(after.sunlight().exposureMinutes());
    assertTrue(after.sunlight().unknownMinutes() > 0);
  }

  @Test
  void followsSlotsAcrossDateBoundaryAndKeepsMissingExposureNull() {
    var start = OffsetDateTime.parse("2025-01-15T23:30:00+09:00");
    var first = slot(start, start.plusMinutes(30));
    var second = slot(start.plusMinutes(30), start.plusHours(1));
    var complete =
        RouteExposure.calculate(
            List.of(
                new RouteExposure.Segment("1", 1015, first),
                new RouteExposure.Segment("2", 1015, second)),
            start,
            2.03,
            null);
    var missing =
        RouteExposure.calculate(
            List.of(new RouteExposure.Segment("1", 2030, first)), start, 2.03, null);

    assertEquals("REFERENCE_ONLY", complete.sunlight().status());
    assertEquals(60d, complete.sunlight().knownMinutes());
    assertEquals(0d, complete.sunlight().unknownMinutes());
    assertEquals("MISSING_OR_UNVERIFIED_SLOTS", missing.sunlight().status());
    assertEquals(30d, missing.sunlight().knownMinutes());
    assertEquals(30d, missing.sunlight().unknownMinutes());
    assertNull(missing.sunlight().exposureMinutes());
  }

  private JsonNode slot(OffsetDateTime from, OffsetDateTime to) {
    return json.valueToTree(
        Map.of(
            "route_sunlight_slots",
            List.of(
                Map.of(
                    "from",
                    from.toString(),
                    "to",
                    to.toString(),
                    "analysisId",
                    "run",
                    "terrainVersion",
                    "terrain",
                    "meanMinutes",
                    30))));
  }

  @Test
  void preservesZeroExposureAndRejectsDifferentRuns() {
    var start = OffsetDateTime.parse("2025-01-15T09:00:00+09:00");
    var json = JsonMapper.builder().build();
    var segments = new java.util.ArrayList<RouteExposure.Segment>();
    for (int i = 0; i < 2; i++) {
      var values =
          json.valueToTree(
              Map.of(
                  "route_sunlight_slots",
                  List.of(
                      Map.of(
                          "from",
                          start.plusHours(i).toString(),
                          "to",
                          start.plusHours(i + 1).toString(),
                          "analysisId",
                          "run",
                          "terrainVersion",
                          "terrain",
                          "meanMinutes",
                          0))));
      segments.add(new RouteExposure.Segment(Integer.toString(i + 1), 1000, values));
    }
    var complete = RouteExposure.calculate(segments, start, 1d, null).sunlight();
    assertEquals(0d, complete.exposureMinutes());
    assertEquals(0d, complete.exposureRatio());
    assertEquals(120d, complete.knownMinutes());
    var other =
        json.readTree(
            """
        {"route_sunlight_slots":[{"from":"2025-01-15T10:00:00+09:00","to":"2025-01-15T11:00:00+09:00",
          "analysisId":"different-run","terrainVersion":"terrain","meanMinutes":30}]}
        """);
    segments.set(1, new RouteExposure.Segment("2", 1000, other));
    var mixed = RouteExposure.calculate(segments, start, 1d, null).sunlight();
    assertEquals("INCONSISTENT_SLOTS", mixed.status());
    assertNull(mixed.exposureMinutes());
    assertNull(mixed.exposureRatio());
    assertEquals(120d, mixed.unknownMinutes());
  }
}
