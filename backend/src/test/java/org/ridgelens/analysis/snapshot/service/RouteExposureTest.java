package org.ridgelens.analysis.snapshot.service;

import static org.junit.jupiter.api.Assertions.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class RouteExposureTest {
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
