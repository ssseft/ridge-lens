package org.ridgelens.operations;

import java.io.IOException;
import java.nio.file.Path;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
class SourceIntake {
  private final JdbcTemplate db;
  private final AnalysisJobs jobs;
  private final OperationResults results;
  private final OperationFiles files;
  private final Path rasterRoot;

  SourceIntake(
      JdbcTemplate db,
      AnalysisJobs jobs,
      OperationResults results,
      OperationFiles files,
      @Value("${RIDGELENS_RASTER_DIR:/var/lib/ridgelens/rasters}") String rasterRoot) {
    this.db = db;
    this.jobs = jobs;
    this.results = results;
    this.files = files;
    this.rasterRoot = Path.of(rasterRoot).toAbsolutePath().normalize();
  }

  @Transactional
  void apply(UUID id) {
    var job = jobs.get(id, true);
    if (!job.kind().equals("INTAKE")) throw ApiException.badRequest("Expected an intake job");
    if (job.appliedAt() != null) return;
    Path dir = results.verify(job, false);
    var report = results.read(dir, "intake.json");
    for (var entry : report.path("inputHashes").properties())
      checkSource(entry.getKey(), entry.getValue().asText());
    var draft = job.request().path("draft");
    db.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(?,0))",
        r -> {},
        "intake/" + job.mountainId());
    boolean exists =
        Boolean.TRUE.equals(
            db.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM mountains WHERE id=?)",
                Boolean.class,
                job.mountainId()));
    if (exists != report.path("mountainExists").asBoolean())
      throw ApiException.conflict("Mountain changed after preview");
    if (!exists) {
      var area = draft.path("analysisArea");
      db.update(
          """
          INSERT INTO mountains(id,name,longitude,latitude,elevation_m,analysis_area,stac_search_area)
          VALUES(?,?,?,?,?,ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(?),4326)),
              ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(?),4326)))
          """,
          job.mountainId(),
          draft.path("name").asText(),
          draft.path("longitude").asDouble(),
          draft.path("latitude").asDouble(),
          draft.path("elevationM").isNumber() ? draft.path("elevationM").asDouble() : null,
          area.isObject() ? area.toString() : null,
          draft.path("stacSearchArea").isObject() ? draft.path("stacSearchArea").toString() : null);
    }
    if (!java.util.Objects.equals(
        jobs.trailHash(job.mountainId()), report.path("trailHash").asText(null)))
      throw ApiException.conflict("Trails changed after preview");
    if (report.path("trailCount").asInt() > 0) {
      if (jobs.trailHash(job.mountainId()) != null)
        throw ApiException.conflict("Mountain already has a trail snapshot");
      JsonNode rows = results.read(dir, "trails.json");
      int inserted =
          db.update(
              """
          INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,
              part_no,source_mountain_name,name,difficulty,surface,source_reference_date,source_attributes,geom)
          SELECT ?,'forest-trails',?,source_mountain_code,source_id,part_no,source_mountain_name,name,difficulty,surface,
                 NULLIF(source_reference_date,'')::date,source_attributes,ST_SetSRID(ST_GeomFromGeoJSON(geometry),4326)
          FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r(source_mountain_code text,source_id text,part_no int,
            source_mountain_name text,name text,difficulty text,surface text,source_reference_date text,source_attributes jsonb,geometry jsonb)
          """,
              job.mountainId(),
              draft.path("trailVersion").asText(),
              rows.toString());
      if (inserted != report.path("trailCount").asInt())
        throw ApiException.conflict("Trail count changed after preview");
      for (JsonNode file : draft.path("trails"))
        db.update(
            "INSERT INTO mountain_trail_files VALUES(?,?,?) ON CONFLICT DO NOTHING",
            job.mountainId(),
            UUID.fromString(file.path("fileId").asText()),
            draft.path("trailVersion").asText());
    }
    for (JsonNode tile : draft.path("dsm"))
      db.update(
          "INSERT INTO mountain_dsm_files VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING",
          job.mountainId(),
          UUID.fromString(tile.path("fileId").asText()),
          tile.path("source").asText(),
          tile.path("version").asText(),
          tile.path("verticalDatum").asText());
    var asset = job.request().path("asset");
    if (asset.isObject()) {
      Path raster = rasterRoot.resolve(asset.path("storageKey").asText()).normalize();
      try {
        if (!raster.startsWith(rasterRoot)
            || !OperationFiles.checksum(raster).equals(asset.path("sha256").asText()))
          throw ApiException.conflict("NDVI source changed after preview");
      } catch (IOException e) {
        throw ApiException.conflict("NDVI source unavailable after preview");
      }
      var coverage = report.path("ndviCoverage");
      if (!coverage.isObject()
          || coverage.path("full").asInt() + coverage.path("partial").asInt() == 0)
        throw ApiException.conflict("NDVI does not cover any registered trail");
      db.update(
          "INSERT INTO mountain_raster_assets(mountain_id,asset_id,season,season_year) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
          job.mountainId(),
          UUID.fromString(asset.path("id").asText()),
          asset.path("season").asText(),
          asset.path("seasonYear").asInt());
    }
    db.update("UPDATE analysis_jobs SET applied_at=now() WHERE id=?", id);
  }

  private void checkSource(String id, String expected) {
    var source = UUID.fromString(id);
    String registered =
        db.queryForObject("SELECT sha256 FROM source_files WHERE id=?", String.class, source);
    try {
      if (!expected.equals(registered)
          || !expected.equals(OperationFiles.checksum(files.path("sources/" + source))))
        throw ApiException.conflict("Source changed after preview");
    } catch (IOException e) {
      throw ApiException.conflict("Source unavailable after preview");
    }
  }
}
