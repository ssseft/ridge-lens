package org.ridgelens.analysis.snapshot.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import org.ridgelens.global.error.ApiException;
import tools.jackson.databind.JsonNode;

final class RouteExposure {
  private static final BigDecimal NANOS_PER_MINUTE = BigDecimal.valueOf(60_000_000_000L);
  private static final BigDecimal NANOS_PER_METRE_AT_KMH = BigDecimal.valueOf(3_600_000_000L);

  record Segment(String id, double lengthM, JsonNode metrics) {}

  record Window(
      String segmentId,
      OffsetDateTime from,
      OffsetDateTime to,
      String analysisId,
      String terrainVersion,
      double overlapMinutes,
      double exposureMinutes) {}

  record Ndvi(
      Double mean,
      double validLengthM,
      double validLengthRatio,
      double unknownQualityLengthM,
      String status) {}

  record Sunlight(
      Double exposureMinutes,
      Double exposureRatio,
      Double knownMinutes,
      Double unknownMinutes,
      String status,
      List<Window> windows) {}

  record Result(double distanceM, Ndvi ndvi, Double movementMinutes, Sunlight sunlight) {}

  static Result calculate(
      List<Segment> segments, OffsetDateTime departure, Double speedKmh, String solarBlock) {
    double length = 0, valid = 0, unknown = 0, weighted = 0;
    BigDecimal travelledM = BigDecimal.ZERO;
    BigDecimal elapsedNanos = BigDecimal.ZERO;
    BigDecimal knownNanos = BigDecimal.ZERO;
    double exposed = 0;
    BigDecimal speed = speedKmh == null ? null : BigDecimal.valueOf(speedKmh);
    String analysisId = null, terrainVersion = null;
    boolean mixed = false, missing = false;
    var evidence = new ArrayList<Window>();
    for (Segment segment : segments) {
      double metres = segment.lengthM();
      length += metres;
      JsonNode metric = segment.metrics();
      if (metric != null) {
        var qa = metric.path("quality_mask_status");
        if ("UNKNOWN".equalsIgnoreCase(qa.asText())) unknown += metres;
        var mean = metric.path("mean_ndvi");
        if ("VERIFIED".equalsIgnoreCase(qa.asText())
            && "VERIFIED".equalsIgnoreCase(metric.path("mean_status").asText())
            && mean.isNumber()
            && mean.asDouble() >= -1
            && mean.asDouble() <= 1) {
          valid += metres;
          weighted += metres * mean.asDouble();
        }
      }
      if (speedKmh == null) continue;
      travelledM = travelledM.add(BigDecimal.valueOf(metres));
      BigDecimal exitNanos =
          travelledM.multiply(NANOS_PER_METRE_AT_KMH).divide(speed, 0, RoundingMode.HALF_UP);
      if (exitNanos.compareTo(elapsedNanos) <= 0)
        throw ApiException.badRequest("SPEED_OUTSIDE_NUMERIC_RANGE");
      if (solarBlock == null) {
        BigDecimal segmentKnownNanos = BigDecimal.ZERO;
        BigDecimal cursorNanos = elapsedNanos;
        if (metric != null) {
          for (JsonNode slot : metric.path("route_sunlight_slots")) {
            var from = OffsetDateTime.parse(slot.path("from").asText());
            var to = OffsetDateTime.parse(slot.path("to").asText());
            BigDecimal leftNanos = elapsedNanos.max(nanosBetween(departure, from));
            BigDecimal rightNanos = exitNanos.min(nanosBetween(departure, to));
            if (rightNanos.compareTo(leftNanos) <= 0) continue;
            if (leftNanos.compareTo(cursorNanos) > 0) missing = true;
            if (leftNanos.compareTo(cursorNanos) < 0) {
              mixed = true;
              continue;
            }
            String run = slot.path("analysisId").asText();
            String terrain = slot.path("terrainVersion").asText();
            if (analysisId == null) {
              analysisId = run;
              terrainVersion = terrain;
            } else if (!analysisId.equals(run) || !terrainVersion.equals(terrain)) {
              mixed = true;
            }
            BigDecimal overlapNanos = rightNanos.subtract(leftNanos);
            double overlap = minutes(overlapNanos);
            double sun = overlap * (slot.path("meanMinutes").asDouble() / 60);
            segmentKnownNanos = segmentKnownNanos.add(overlapNanos);
            exposed += sun;
            cursorNanos = rightNanos;
            evidence.add(new Window(segment.id(), from, to, run, terrain, overlap, sun));
          }
        }
        if (cursorNanos.compareTo(exitNanos) < 0) missing = true;
        knownNanos = knownNanos.add(segmentKnownNanos);
      }
      elapsedNanos = exitNanos;
    }
    var ndvi =
        new Ndvi(
            valid == 0 ? null : weighted / valid,
            valid,
            valid / length,
            unknown,
            valid == 0 ? "UNAVAILABLE" : valid == length ? "READY" : "REFERENCE_ONLY");
    if (speedKmh == null)
      return new Result(
          length, ndvi, null, new Sunlight(null, null, null, null, "SPEED_REQUIRED", List.of()));
    String status =
        solarBlock != null
            ? solarBlock
            : mixed
                ? "INCONSISTENT_SLOTS"
                : missing ? "MISSING_OR_UNVERIFIED_SLOTS" : "REFERENCE_ONLY";
    boolean complete = "REFERENCE_ONLY".equals(status);
    if (mixed) knownNanos = BigDecimal.ZERO;
    double elapsed = minutes(elapsedNanos);
    double known = minutes(knownNanos.min(elapsedNanos));
    double unknownMinutes = elapsed - known;
    double exposure = Math.min(exposed, elapsed);
    return new Result(
        length,
        ndvi,
        elapsed,
        new Sunlight(
            complete ? exposure : null,
            complete ? exposure / elapsed : null,
            known,
            unknownMinutes,
            status,
            mixed ? List.of() : List.copyOf(evidence)));
  }

  private static BigDecimal nanosBetween(OffsetDateTime a, OffsetDateTime b) {
    var interval = java.time.Duration.between(a, b);
    return BigDecimal.valueOf(interval.getSeconds())
        .multiply(BigDecimal.valueOf(1_000_000_000L))
        .add(BigDecimal.valueOf(interval.getNano()));
  }

  private static double minutes(BigDecimal nanos) {
    return nanos.divide(NANOS_PER_MINUTE, 15, RoundingMode.HALF_UP).doubleValue();
  }
}
