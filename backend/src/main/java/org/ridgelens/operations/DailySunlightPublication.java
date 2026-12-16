package org.ridgelens.operations;

import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.HashMap;
import org.ridgelens.global.error.ApiException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

final class DailySunlightPublication {
  private DailySunlightPublication() {}

  static ObjectNode verify(
      AnalysisJobs.Job job, Path dir, JsonNode report, OperationResults results, JsonMapper json) {
    var id = report.path("analysisId").asText();
    require(id.matches("[0-9a-f]{64}"));
    var prefix = "sun/" + id + "/";
    var files = job.result().path("files");
    require(files.hasNonNull("grid/grid.json"));
    require(files.hasNonNull(prefix + "sunlight.json") && files.hasNonNull(prefix + "total.tif"));
    var manifest = results.read(dir, prefix + "sunlight.json");
    var day = manifest.path("total");
    var windows = manifest.path("windows");
    var from = OffsetDateTime.parse(job.request().path("from").asText());
    var to = OffsetDateTime.parse(job.request().path("to").asText());
    var daylight = manifest.path("daylightMinutes");
    var terrain = manifest.path("terrainVersion").asText();
    require(
        id.equals(manifest.path("analysisId").asText())
            && job.mountainId().equals(manifest.path("mountainId").asText())
            && report.path("terrainVersion").equals(manifest.path("terrainVersion"))
            && manifest.path("fullDay").asBoolean()
            && "Asia/Seoul".equals(manifest.path("timezone").asText())
            && matches(day, from, to, 1440)
            && day.path("raster").asText().equals("total.tif")
            && windows.isArray()
            && windows.size() == 24
            && daylight.isNumber()
            && daylight.asDouble() >= 0
            && daylight.asDouble() <= 1440);
    require(
        terrain.matches("[0-9a-f]{64}")
            && checksumMatches(
                manifest.path("terrainManifestSha256"),
                files.path("terrain/" + terrain + "/terrain.json"))
            && checksumMatches(manifest.path("dsmSha256"), files.path("grid/dsm.tif"))
            && checksumMatches(manifest.path("trailSha256"), files.path("trails.geojson")));
    var tiles = job.request().path("tiles");
    var sources = results.read(dir, "grid/grid.json").path("sources");
    require(
        tiles.isArray() && !tiles.isEmpty() && sources.isArray() && sources.size() == tiles.size());
    for (int i = 0; i < tiles.size(); i++) {
      for (String key : new String[] {"source", "version", "verticalDatum", "sha256"}) {
        require(
            tiles.get(i).hasNonNull(key)
                && tiles.get(i).path(key).equals(sources.get(i).path(key)));
      }
    }
    for (int i = 0; i < 24; i++) {
      var window = windows.get(i);
      var name = "window-%02d.tif".formatted(i);
      require(
          matches(window, from.plusHours(i), from.plusHours(i + 1), 60)
              && name.equals(window.path("raster").asText())
              && files.hasNonNull(prefix + name));
    }
    var result = json.createObjectNode();
    for (String key :
        new String[] {
          "terrainVersion",
          "terrainManifestSha256",
          "dsmSha256",
          "trailSha256",
          "crs",
          "stepMinutes",
          "version"
        }) {
      require(manifest.hasNonNull(key));
      result.set(key, manifest.path(key));
    }
    var statsPath = "segments/segment-sunlight-" + id + ".json";
    require(files.hasNonNull(statsPath));
    var stats = results.read(dir, statsPath);
    require(
        stats.path("analysisId").equals(report.path("analysisId"))
            && stats.path("terrainVersion").equals(report.path("terrainVersion"))
            && stats.path("rows").isArray());
    var dailyRows = new HashMap<String, JsonNode>();
    for (var row : stats.path("rows")) {
      if (sameTime(row.path("window_start"), from) && sameTime(row.path("window_end"), to))
        require(dailyRows.put(row.path("segment_id").asText(), row) == null);
    }
    require(dailyRows.size() == report.path("rows").size());
    for (var row : report.path("rows")) {
      var mean = row.path("meanSunMinutes");
      var coverage = row.path("coverage");
      var original = dailyRows.get(row.path("segmentId").asText());
      require(
          original != null
              && mean.equals(original.path("mean_sun_minutes"))
              && coverage.equals(original.path("coverage")));
      require(
          (coverage.isNull()
                  || (coverage.isNumber() && coverage.asDouble() >= 0 && coverage.asDouble() <= 1))
              && (coverage.asDouble() > 0
                  ? mean.isNumber()
                      && mean.asDouble() >= 0
                      && mean.asDouble() <= daylight.asDouble()
                  : mean.isNull()));
    }
    result.set("daylightMinutes", daylight);
    result.set("dsmSources", tiles);
    var raster =
        DailySunlightRasterFiles.verifiedMetadata(
            job,
            dir,
            manifest,
            java.time.LocalDate.ofInstant(
                from.toInstant(), org.ridgelens.global.time.ServiceTime.SEOUL),
            results);
    if (raster != null) result.set("raster", raster);
    return result
        .put("trailSignature", report.path("trailHash").asText())
        .put("totalSha256", files.path(prefix + "total.tif").asText());
  }

  private static boolean matches(
      JsonNode window, OffsetDateTime from, OffsetDateTime to, int minutes) {
    return sameTime(window.path("start"), from)
        && sameTime(window.path("end"), to)
        && window.path("requestedMinutes").asDouble() == minutes;
  }

  private static boolean sameTime(JsonNode value, OffsetDateTime time) {
    try {
      return time.isEqual(OffsetDateTime.parse(value.asText()));
    } catch (java.time.format.DateTimeParseException e) {
      return false;
    }
  }

  private static boolean checksumMatches(JsonNode manifest, JsonNode actual) {
    return manifest.asText().matches("[0-9a-f]{64}") && manifest.equals(actual);
  }

  private static void require(boolean valid) {
    if (!valid) throw ApiException.conflict("Daily sunlight files or statistics do not match");
  }
}
