package org.ridgelens.environment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.ridgelens.environment.EnvironmentSelectionResponse.Observation;
import org.ridgelens.environment.EnvironmentSelectionResponse.Segment;
import org.ridgelens.global.error.ApiException;
import tools.jackson.databind.json.JsonMapper;

class EnvironmentSelectionTest {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  @Test
  void weightsIndependentPopulationsAndRetainsValidZero() {
    var none = new Observation(null, null, "UNAVAILABLE");
    var segments =
        List.of(
            new Segment("1", 100, new Observation(0.2, 1d, "READY"), none),
            new Segment(
                "2", 300, new Observation(0.6, 1d, "READY"), new Observation(0d, 1d, "READY")),
            new Segment("3", 100, none, new Observation(100d, 1d, "READY")));
    var ndvi = EnvironmentSelectionService.summarize(segments, Segment::ndvi, 500);
    var sun = EnvironmentSelectionService.summarize(segments, Segment::sunlight, 500);
    assertEquals(0.5, ndvi.lengthWeightedMean(), 1e-12);
    assertEquals(25, sun.lengthWeightedMean(), 1e-12);
    assertEquals(0.8, ndvi.validLengthRatio());
    assertEquals(0.8, sun.validLengthRatio());
    assertEquals(0d, sun.distribution().get(0).value());
    assertEquals(0.75, sun.distribution().get(0).fractionOfValidLength());
    var empty = EnvironmentSelectionService.summarize(List.of(), Segment::ndvi, 0);
    assertNull(empty.lengthWeightedMean());
    assertNull(empty.validLengthRatio());
  }

  @Test
  void validatesGeoJsonPositionsWithoutCoercion() {
    var polygon =
        """
        {"type":"Polygon","coordinates":[[[127,37],[127.02,37],[127.02,37.01],[127,37]]]}
        """;
    assertEquals(
        JSON.readTree(polygon), JSON.readTree(AoiPolygon.validate(JSON.readTree(polygon))));
    for (String invalid :
        List.of(
            polygon.replace("127.02", "190"),
            polygon.replace("[127,37]", "[127,37,0]"),
            polygon.replace("[127,37]", "[\"127\",37]"),
            polygon.replace("Polygon", "MultiPolygon"),
            polygon.replace("\"coordinates\"", "\"crs\":\"EPSG:3857\",\"coordinates\""),
            polygon.replace("[127.02,37.01],[127,37]", "[127.02,37.01],[127,37.01]"))) {
      assertThrows(ApiException.class, () -> AoiPolygon.validate(JSON.readTree(invalid)));
    }
  }
}
