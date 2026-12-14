package org.ridgelens.analysis.snapshot.service;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import org.ridgelens.global.error.ApiException;
import tools.jackson.databind.JsonNode;

final class RouteExposure {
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
    double elapsed = 0, known = 0, exposed = 0;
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
      double duration = metres * .06 / speedKmh;
      double exit = elapsed + duration;
      if (!(exit > elapsed) || !Double.isFinite(exit))
        throw ApiException.badRequest("SPEED_OUTSIDE_NUMERIC_RANGE");
      if (solarBlock == null) {
        double segmentKnown = 0;
        double cursor = elapsed;
        if (metric != null) {
          for (JsonNode slot : metric.path("route_sunlight_slots")) {
            var from = OffsetDateTime.parse(slot.path("from").asText());
            var to = OffsetDateTime.parse(slot.path("to").asText());
            double left = Math.max(elapsed, minutesBetween(departure, from));
            double right = Math.min(exit, minutesBetween(departure, to));
            if (right <= left) continue;
            if (left > cursor) missing = true;
            if (left < cursor) {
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
            double overlap = right - left;
            double sun = overlap * (slot.path("meanMinutes").asDouble() / 60);
            segmentKnown += overlap;
            exposed += sun;
            cursor = right;
            evidence.add(new Window(segment.id(), from, to, run, terrain, overlap, sun));
          }
        }
        if (cursor < exit) missing = true;
        known += segmentKnown;
      }
      elapsed = exit;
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
    known = mixed ? 0 : Math.min(known, elapsed);
    exposed = Math.min(exposed, elapsed);
    return new Result(
        length,
        ndvi,
        elapsed,
        new Sunlight(
            complete ? exposed : null,
            complete ? exposed / elapsed : null,
            known,
            elapsed - known,
            status,
            mixed ? List.of() : List.copyOf(evidence)));
  }

  private static double minutesBetween(OffsetDateTime a, OffsetDateTime b) {
    Duration interval = Duration.between(a, b);
    return (interval.getSeconds() + interval.getNano() / 1e9) / 60;
  }
}
