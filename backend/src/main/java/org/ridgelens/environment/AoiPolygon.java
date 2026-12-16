package org.ridgelens.environment;

import org.ridgelens.global.error.ApiException;
import tools.jackson.databind.JsonNode;

final class AoiPolygon {
  private static final int MAX_POSITIONS = 5_000;

  private AoiPolygon() {}

  static String validate(JsonNode aoi) {
    if (!aoi.isObject()
        || aoi.has("crs")
        || aoi.has("srid")
        || !"Polygon".equals(aoi.path("type").asText()))
      throw ApiException.badRequest("AOI must be a GeoJSON Polygon in EPSG:4326");

    var rings = aoi.path("coordinates");
    if (!rings.isArray() || rings.isEmpty()) throw ApiException.badRequest("AOI has no rings");
    int positions = 0;
    for (var ring : rings) {
      if (!ring.isArray() || ring.size() < 4)
        throw ApiException.badRequest("AOI rings require at least four positions");
      positions += ring.size();
      if (positions > MAX_POSITIONS) throw ApiException.badRequest("AOI exceeds 5000 positions");
      for (var xy : ring) {
        if (!xy.isArray() || xy.size() != 2 || !within(xy.get(0), 180) || !within(xy.get(1), 90))
          throw ApiException.badRequest("AOI coordinates must be EPSG:4326 longitude and latitude");
      }
      var start = ring.get(0);
      var end = ring.get(ring.size() - 1);
      if (start.get(0).asDouble() != end.get(0).asDouble()
          || start.get(1).asDouble() != end.get(1).asDouble())
        throw ApiException.badRequest("AOI rings must be closed");
    }
    return "{\"type\":\"Polygon\",\"coordinates\":" + rings + "}";
  }

  private static boolean within(JsonNode coordinate, double max) {
    return coordinate.isNumber() && Math.abs(coordinate.asDouble()) <= max;
  }
}
