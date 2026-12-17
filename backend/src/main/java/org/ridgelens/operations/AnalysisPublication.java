package org.ridgelens.operations;

import java.io.IOException;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.sunlight.service.SunlightService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
class AnalysisPublication {
  private final JdbcTemplate db;
  private final AnalysisJobs jobs;
  private final OperationResults results;
  private final SunlightService sunlight;
  private final JsonMapper json;
  private final Path rasterRoot;

  AnalysisPublication(
      JdbcTemplate db,
      AnalysisJobs jobs,
      OperationResults results,
      SunlightService sunlight,
      JsonMapper json,
      @Value("${RIDGELENS_RASTER_DIR:/var/lib/ridgelens/rasters}") String rasterRoot) {
    this.db = db;
    this.jobs = jobs;
    this.results = results;
    this.sunlight = sunlight;
    this.json = json;
    this.rasterRoot = Path.of(rasterRoot).toAbsolutePath().normalize();
  }

  @Transactional
  void review(UUID id, String actor) {
    var job = jobs.get(id, true);
    scope(job);
    examined(job, false, daily(job));
    db.update("UPDATE analysis_jobs SET reviewed_by=?,reviewed_at=now() WHERE id=?", actor, id);
  }

  Publication state(UUID id) {
    String scope = scope(jobs.get(id, false));
    var rows =
        db.query(
            "SELECT revision,target FROM analysis_publications WHERE scope=?",
            (r, i) -> new Publication(scope, r.getInt(1), json.readTree(r.getString(2))),
            scope);
    return rows.isEmpty() ? new Publication(scope, 0, json.nullNode()) : rows.get(0);
  }

  Summary summary(String mountain) {
    return db.queryForObject(
        """
        WITH selected_mountain(id) AS (VALUES (NULLIF(CAST(? AS text), ''))),
        publications AS (
          SELECT p.scope,p.revision,p.target FROM analysis_publications p, selected_mountain m
          WHERE m.id IS NULL OR split_part(p.scope,'/',2)=m.id
        )
        SELECT (SELECT count(*) FROM analysis_jobs j, selected_mountain m
                WHERE (m.id IS NULL OR j.mountain_id=m.id)
                  AND j.kind IN ('NDVI','SUNLIGHT') AND j.state='SUCCEEDED' AND j.reviewed_at IS NULL
                  AND j.request->>'automaticPublication' IS DISTINCT FROM 'true'),
               (SELECT count(*) FROM publications p
                WHERE (split_part(p.scope,'/',1)='NDVI' AND p.target->'visible'='true'::jsonb)
                   OR (split_part(p.scope,'/',1)='SUNLIGHT' AND p.target->>'analysisId' IS NOT NULL)),
               (SELECT count(*) FROM analysis_publication_history h JOIN publications p USING(scope)
                WHERE h.revision<p.revision)
        """,
        (r, i) -> new Summary(r.getLong(1), r.getLong(2), r.getLong(3)),
        mountain);
  }

  ListHistory history(UUID id) {
    String scope = scope(jobs.get(id, false));
    return new ListHistory(
        db.query(
            "SELECT revision,target,changed_at FROM analysis_publication_history WHERE scope=? ORDER BY revision DESC",
            (r, i) -> new History(r.getInt(1), json.readTree(r.getString(2)), r.getString(3)),
            scope));
  }

  @Transactional
  Publication publish(UUID id, int expected, String actor) {
    var job = jobs.get(id, true);
    String scope = scope(job);
    if (job.reviewedAt() == null) throw ApiException.conflict("Review required before publication");
    lockSeason(job);
    lock(scope, job, expected, actor);
    var checked = examined(job, true, daily(job));
    var report = checked.report();
    var target =
        job.kind().equals("NDVI")
            ? json.createObjectNode()
                .put("jobId", id.toString())
                .put("version", report.path("algorithmVersion").asText())
                .put("config", report.path("configHash").asText())
                .put("visible", true)
            : json.createObjectNode()
                .put("jobId", id.toString())
                .put("analysisId", report.path("analysisId").asText());
    store(job, report);
    if (checked.daily() != null) {
      verifyStoredDaily(job, report);
      target.set("daily", checked.daily());
    }
    if (job.kind().equals("NDVI") && job.request().path("automaticPublication").asBoolean(false))
      target.put("automaticPublication", true);
    if (job.kind().equals("NDVI")) replaceSeason(job, actor);
    activate(job, target);
    Publication publication = record(scope, expected + 1, target, actor);
    db.update("UPDATE analysis_jobs SET applied_at=now(),updated_at=now() WHERE id=?", id);
    return publication;
  }

  @Transactional
  Publication publishGeneratedNdvi(UUID id, String actor) {
    var job = jobs.get(id, true);
    if (!job.kind().equals("NDVI")
        || !job.state().equals("SUCCEEDED")
        || !job.request().path("automaticPublication").asBoolean(false))
      throw ApiException.conflict("NDVI job is not ready for automatic publication");

    Publication current = state(id);
    if (job.appliedAt() != null) return current;
    if (id.toString().equals(current.target().path("jobId").asText())
        && current.target().path("visible").asBoolean()) {
      db.update(
          "UPDATE analysis_jobs SET applied_at=COALESCE(applied_at,now()),updated_at=now() WHERE id=?",
          id);
      return current;
    }

    if (job.reviewedAt() == null) {
      // reviewed_by references admin_accounts, so record the authenticated initiator.
      db.update(
          "UPDATE analysis_jobs SET reviewed_by=?,reviewed_at=now(),updated_at=now() WHERE id=? AND reviewed_at IS NULL",
          actor,
          id);
    }
    return publish(id, state(id).revision(), actor);
  }

  @Transactional
  Publication restore(UUID id, int expected, int revision, String actor) {
    var job = jobs.get(id, false);
    String scope = scope(job);
    if (revision < 0 || revision >= expected)
      throw ApiException.badRequest("Choose an earlier revision");
    lockSeason(job);
    lock(scope, job, expected, actor);
    var rows =
        db.query(
            "SELECT target FROM analysis_publication_history WHERE scope=? AND revision=?",
            (r, i) -> json.readTree(r.getString(1)),
            scope,
            revision);
    if (rows.isEmpty()) throw ApiException.notFound("Publication revision not found");
    JsonNode target = rows.get(0);
    if (target.hasNonNull("jobId")) {
      var previous = jobs.get(UUID.fromString(target.path("jobId").asText()), false);
      var checked = examined(previous, false, target.hasNonNull("daily"));
      if (checked.daily() != null) {
        if (!target.path("daily").equals(checked.daily())
            || !target.path("analysisId").equals(checked.report().path("analysisId")))
          throw ApiException.conflict("Daily sunlight publication differs from verified files");
        verifyStoredDaily(previous, checked.report());
      }
    }
    if (job.kind().equals("NDVI") && target.path("visible").asBoolean()) replaceSeason(job, actor);
    activate(job, target);
    return record(scope, expected + 1, target, actor);
  }

  private record Examined(JsonNode report, JsonNode daily) {}

  private static boolean daily(AnalysisJobs.Job job) {
    return job.kind().equals("SUNLIGHT")
        && java.time.Duration.between(time(job, "from"), time(job, "to")).toDays() == 1;
  }

  private Examined examined(AnalysisJobs.Job job, boolean finalizeFiles, boolean daily) {
    db.execute("LOCK TABLE trail_segments IN SHARE MODE");
    Path dir = results.verify(job, false);
    JsonNode report = results.read(dir, "result.json");
    if (!Objects.equals(jobs.trailHash(job.mountainId()), job.request().path("trailHash").asText())
        || !job.request().path("trailHash").asText().equals(report.path("trailHash").asText())
        || !report.path("rows").isArray()
        || report.path("rows").isEmpty())
      throw ApiException.conflict("Trail snapshot or statistics missing");
    var expected =
        db.queryForList(
            "SELECT id::text FROM trail_segments WHERE mountain_id=?",
            String.class,
            job.mountainId());
    var ids = new java.util.HashSet<String>();
    for (JsonNode row : report.path("rows")) ids.add(row.path("segmentId").asText());
    if (ids.size() != report.path("rows").size() || !ids.equals(new java.util.HashSet<>(expected)))
      throw ApiException.conflict("Statistics do not cover the current trail snapshot");
    if (job.kind().equals("NDVI")) verifyRaster(job);
    var metadata = daily ? DailySunlightPublication.verify(job, dir, report, results, json) : null;
    if (metadata != null)
      metadata.set(
          "trailSourceVersions",
          json.valueToTree(
              db.queryForList(
                  "SELECT DISTINCT source_version FROM trail_segments WHERE mountain_id=? ORDER BY 1",
                  String.class,
                  job.mountainId())));
    if (finalizeFiles) results.verify(job, true);
    return new Examined(report, metadata);
  }

  private void verifyStoredDaily(AnalysisJobs.Job job, JsonNode report) {
    int matching =
        db.queryForObject(
            """
        SELECT count(*) FROM jsonb_to_recordset(CAST(? AS jsonb))
          AS r("segmentId" bigint, "meanSunMinutes" float8, coverage float8)
        JOIN trail_segments t ON t.id=r."segmentId" AND t.mountain_id=?
        JOIN segment_sunlight s ON s.segment_id=t.id AND s.analysis_id=?
          AND s.window_start=? AND s.window_end=? AND s.terrain_version=?
          AND s.trail_signature=md5(t.source_version || ST_AsEWKB(t.geom)::text)
          AND s.mean_sun_minutes IS NOT DISTINCT FROM r."meanSunMinutes"
          AND s.coverage IS NOT DISTINCT FROM r.coverage
        """,
            Integer.class,
            report.path("rows").toString(),
            job.mountainId(),
            report.path("analysisId").asText(),
            time(job, "from"),
            time(job, "to"),
            report.path("terrainVersion").asText());
    if (matching != report.path("rows").size())
      throw ApiException.conflict("Stored daily statistics differ from verified files");
  }

  private void verifyRaster(AnalysisJobs.Job job) {
    var asset = job.request().path("asset");
    Path path = rasterRoot.resolve(asset.path("storageKey").asText()).normalize();
    try {
      if (!path.startsWith(rasterRoot)
          || !OperationFiles.checksum(path).equals(asset.path("sha256").asText()))
        throw ApiException.conflict("NDVI source differs from manifest");
    } catch (IOException e) {
      throw ApiException.conflict("NDVI source unavailable");
    }
  }

  private void lock(String scope, AnalysisJobs.Job job, int expected, String actor) {
    var baseline = baseline(job);
    int created =
        db.update(
            "INSERT INTO analysis_publications(scope,target) VALUES(?,CAST(? AS jsonb)) ON CONFLICT DO NOTHING",
            scope,
            baseline.toString());
    int actual =
        db.queryForObject(
            "SELECT revision FROM analysis_publications WHERE scope=? FOR UPDATE",
            Integer.class,
            scope);
    if (actual != expected) throw ApiException.conflict("Publication revision changed");
    if (created == 1)
      db.update(
          "INSERT INTO analysis_publication_history(scope,revision,target,changed_by) VALUES(?,0,CAST(? AS jsonb),?)",
          scope,
          baseline.toString(),
          actor);
  }

  private void lockSeason(AnalysisJobs.Job job) {
    if (!job.kind().equals("NDVI")) return;
    var asset = job.request().path("asset");
    String key =
        "NDVI-season/"
            + job.mountainId()
            + "/"
            + asset.path("season").asText()
            + "/"
            + asset.path("seasonYear").asInt();
    db.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", r -> {}, key);
  }

  private void replaceSeason(AnalysisJobs.Job job, String actor) {
    var asset = job.request().path("asset");
    var previous =
        db.query(
            """
        SELECT m.asset_id,v.algorithm_version,v.config_hash FROM mountain_raster_assets m
        LEFT JOIN active_segment_ndvi v USING(mountain_id,asset_id)
        WHERE m.mountain_id=? AND m.season=? AND m.season_year=? AND m.published AND m.asset_id<>?
        ORDER BY m.asset_id FOR UPDATE OF m
        """,
            (r, i) ->
                json.createObjectNode()
                    .put("assetId", r.getString(1))
                    .put("visible", true)
                    .put("version", r.getString(2))
                    .put("config", r.getString(3)),
            job.mountainId(),
            asset.path("season").asText(),
            asset.path("seasonYear").asInt(),
            asset(job));
    for (var baseline : previous) {
      String oldScope = "NDVI/" + job.mountainId() + "/" + baseline.path("assetId").asText();
      int created =
          db.update(
              "INSERT INTO analysis_publications(scope,target) VALUES(?,CAST(? AS jsonb)) ON CONFLICT DO NOTHING",
              oldScope,
              baseline.toString());
      int revision =
          db.queryForObject(
              "SELECT revision FROM analysis_publications WHERE scope=? FOR UPDATE",
              Integer.class,
              oldScope);
      if (created == 1)
        db.update(
            "INSERT INTO analysis_publication_history(scope,revision,target,changed_by) VALUES(?,0,CAST(? AS jsonb),?)",
            oldScope,
            baseline.toString(),
            actor);
      var target =
          db.queryForObject(
              "SELECT target::text FROM analysis_publications WHERE scope=?",
              String.class,
              oldScope);
      var hidden = json.readTree(target).deepCopy();
      ((tools.jackson.databind.node.ObjectNode) hidden).put("visible", false);
      db.update(
          "UPDATE mountain_raster_assets SET published=false WHERE mountain_id=? AND asset_id=?",
          job.mountainId(),
          UUID.fromString(baseline.path("assetId").asText()));
      record(oldScope, revision + 1, hidden, actor);
    }
  }

  private JsonNode baseline(AnalysisJobs.Job job) {
    if (job.kind().equals("SUNLIGHT")) {
      var active = sunlight.window(job.mountainId(), time(job, "from"), time(job, "to"));
      return json.createObjectNode().put("analysisId", active.analysisId());
    }
    return db.queryForObject(
        """
        SELECT m.published,v.algorithm_version,v.config_hash FROM mountain_raster_assets m LEFT JOIN active_segment_ndvi v USING(mountain_id,asset_id)
        WHERE m.mountain_id=? AND m.asset_id=?
        """,
        (r, i) ->
            json.createObjectNode()
                .put("visible", r.getBoolean(1))
                .put("version", r.getString(2))
                .put("config", r.getString(3)),
        job.mountainId(),
        asset(job));
  }

  private void store(AnalysisJobs.Job job, JsonNode report) {
    if (job.kind().equals("NDVI")) {
      db.update(
          """
          INSERT INTO segment_ndvi_stats(segment_id,asset_id,algorithm_version,config_hash,n_target,n_inside,n_numeric,n_valid,
              numeric_coverage,valid_coverage,mean_ndvi,quality_mask_status,mean_status)
          SELECT "segmentId",?,?,?,"nTarget","nInside","nNumeric","nValid","numericCoverage","validCoverage",mean,"qualityMaskStatus","meanStatus"
          FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r("segmentId" bigint,"nTarget" int,"nInside" int,"nNumeric" int,"nValid" int,
              "numericCoverage" float8,"validCoverage" float8,mean float8,"qualityMaskStatus" text,"meanStatus" text)
          ON CONFLICT DO NOTHING
          """,
          asset(job),
          report.path("algorithmVersion").asText(),
          report.path("configHash").asText(),
          report.path("rows").toString());
    } else {
      db.update(
          """
          INSERT INTO segment_sunlight(analysis_id,segment_id,window_start,window_end,mean_sun_minutes,coverage,terrain_version,trail_signature)
          SELECT ?,t.id,?,?,r."meanSunMinutes",r.coverage,?,md5(t.source_version || ST_AsEWKB(t.geom)::text)
          FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r("segmentId" bigint,"meanSunMinutes" float8,coverage float8)
          JOIN trail_segments t ON t.id=r."segmentId" AND t.mountain_id=? ON CONFLICT DO NOTHING
          """,
          report.path("analysisId").asText(),
          time(job, "from"),
          time(job, "to"),
          report.path("terrainVersion").asText(),
          report.path("rows").toString(),
          job.mountainId());
    }
  }

  private void activate(AnalysisJobs.Job job, JsonNode target) {
    if (job.kind().equals("SUNLIGHT")) {
      db.update(
          """
          INSERT INTO active_segment_sunlight VALUES(?,?,?,?) ON CONFLICT (mountain_id,window_start,window_end)
          DO UPDATE SET analysis_id=EXCLUDED.analysis_id
          """,
          job.mountainId(),
          time(job, "from"),
          time(job, "to"),
          target.path("analysisId").asText(null));
    } else {
      if (target.hasNonNull("version"))
        db.update(
            """
          INSERT INTO active_segment_ndvi VALUES(?,?,?,?) ON CONFLICT(mountain_id,asset_id)
          DO UPDATE SET algorithm_version=EXCLUDED.algorithm_version,config_hash=EXCLUDED.config_hash
          """,
            job.mountainId(),
            asset(job),
            target.path("version").asText(),
            target.path("config").asText());
      else
        db.update(
            "DELETE FROM active_segment_ndvi WHERE mountain_id=? AND asset_id=?",
            job.mountainId(),
            asset(job));
      db.update(
          "UPDATE mountain_raster_assets SET published=? WHERE mountain_id=? AND asset_id=?",
          target.path("visible").asBoolean(),
          job.mountainId(),
          asset(job));
    }
  }

  private Publication record(String scope, int revision, JsonNode target, String actor) {
    db.update(
        "UPDATE analysis_publications SET revision=?,target=CAST(? AS jsonb),updated_at=now() WHERE scope=?",
        revision,
        target.toString(),
        scope);
    db.update(
        "INSERT INTO analysis_publication_history(scope,revision,target,changed_by) VALUES(?,?,CAST(? AS jsonb),?)",
        scope,
        revision,
        target.toString(),
        actor);
    return new Publication(scope, revision, target);
  }

  private static OffsetDateTime time(AnalysisJobs.Job job, String key) {
    return OffsetDateTime.parse(job.request().path(key).asText());
  }

  private static UUID asset(AnalysisJobs.Job job) {
    return UUID.fromString(job.request().path("asset").path("id").asText());
  }

  private static String scope(AnalysisJobs.Job job) {
    return switch (job.kind()) {
      case "NDVI" -> "NDVI/" + job.mountainId() + "/" + asset(job);
      case "SUNLIGHT" ->
          "SUNLIGHT/" + job.mountainId() + "/" + time(job, "from") + "/" + time(job, "to");
      default -> throw ApiException.badRequest("Expected an analysis job");
    };
  }

  record Publication(String scope, int revision, JsonNode target) {}

  record Summary(long pendingReview, long active, long previousRevisions) {}

  record ListHistory(java.util.List<History> revisions) {}

  record History(int revision, JsonNode target, String changedAt) {}
}
