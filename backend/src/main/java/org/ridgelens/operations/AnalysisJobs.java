package org.ridgelens.operations;

import java.time.Duration;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.global.time.ServiceTime;
import org.ridgelens.trail.repository.TrailRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
class AnalysisJobs {
  private static final int PAGE_SIZE = 10;

  private final JdbcTemplate db;
  private final JsonMapper json;
  private final TrailRepository trails;

  @Transactional
  UUID request(OperationRequest request, String actor) {
    if (request.kind() == null
        || request.mountainId() == null
        || !request.mountainId().matches("[a-z0-9][a-z0-9-]{0,79}"))
      throw ApiException.badRequest("Invalid kind or mountain ID");
    var input = json.createObjectNode().put("settingsVersion", "ridge-default-v1");
    if (request.kind() == OperationRequest.Kind.INTAKE) {
      validateDraft(request.draft());
      input.set("draft", json.valueToTree(request.draft()));
      if (request.assetId() != null) input.set("asset", asset(request.assetId(), null));
    } else {
      String hash = trailHash(request.mountainId());
      if (hash == null) throw ApiException.badRequest("Mountain has no registered trails");
      input.put("trailHash", hash);
      if (request.kind() == OperationRequest.Kind.NDVI) {
        input.set("asset", asset(request.assetId(), request.mountainId()));
        if (Boolean.TRUE.equals(request.automaticPublication()))
          input.put("automaticPublication", true);
      } else {
        if (request.from() == null
            || request.to() == null
            || !request.from().isBefore(request.to())
            || Duration.between(request.from(), request.to()).compareTo(Duration.ofDays(1)) > 0
            || request
                .to()
                .toInstant()
                .isAfter(
                    request
                        .from()
                        .atZoneSameInstant(ServiceTime.SEOUL)
                        .toLocalDate()
                        .plusDays(1)
                        .atStartOfDay(ServiceTime.SEOUL)
                        .toInstant()))
          throw ApiException.badRequest(
              "Sunlight needs an increasing range within one Seoul calendar day");
        input
            .put("from", request.from().withOffsetSameInstant(ZoneOffset.UTC).toString())
            .put("to", request.to().withOffsetSameInstant(ZoneOffset.UTC).toString());
        var tiles =
            db.query(
                """
            SELECT d.file_id,d.source,d.source_version,d.vertical_datum,f.sha256
            FROM mountain_dsm_files d JOIN source_files f ON f.id=d.file_id WHERE d.mountain_id=? ORDER BY d.file_id
            """,
                (r, i) ->
                    json.createObjectNode()
                        .put("fileId", r.getString(1))
                        .put("source", r.getString(2))
                        .put("version", r.getString(3))
                        .put("verticalDatum", r.getString(4))
                        .put("sha256", r.getString(5).trim()),
                request.mountainId());
        if (tiles.isEmpty()) throw ApiException.badRequest("Mountain has no registered DSM tiles");
        input.set("tiles", json.valueToTree(tiles));
        if (Duration.between(request.from(), request.to()).equals(Duration.ofDays(1)))
          input.put("dailyMetadataVersion", 1).put("dailyRasterVersion", 1);
      }
    }
    byte[] hash =
        OperationFiles.digest()
            .digest(
                (request.mountainId() + "/" + request.kind() + "/" + input)
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String key = HexFormat.of().formatHex(hash);
    if (request.kind() == OperationRequest.Kind.SUNLIGHT
        && Duration.between(request.from(), request.to()).equals(Duration.ofDays(1))) {
      db.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", r -> {}, key);
      var completed =
          db.query(
              "SELECT id FROM analysis_jobs WHERE request_key=? AND state='SUCCEEDED' ORDER BY created_at DESC,id DESC LIMIT 1",
              (r, i) -> r.getObject(1, UUID.class),
              key);
      if (!completed.isEmpty()) return completed.get(0);
    }
    var created =
        db.query(
            """
        INSERT INTO analysis_jobs(id,mountain_id,kind,request_key,request,requested_by) VALUES(?,?,?,?,CAST(? AS jsonb),?)
        ON CONFLICT(request_key) WHERE state IN ('QUEUED','RUNNING') DO NOTHING RETURNING id
        """,
            (r, i) -> r.getObject(1, UUID.class),
            UUID.randomUUID(),
            request.mountainId(),
            request.kind().name(),
            key,
            input.toString(),
            actor);
    if (!created.isEmpty()) return created.get(0);
    return db.queryForObject(
        "SELECT id FROM analysis_jobs WHERE request_key=? ORDER BY (state IN ('QUEUED','RUNNING')) DESC,created_at DESC LIMIT 1",
        UUID.class,
        key);
  }

  @Transactional
  UUID requestNdviRefresh(String mountain, NdviRefreshRequest request, String actor) {
    if (mountain == null
        || !mountain.matches("[a-z0-9][a-z0-9-]{0,79}")
        || request == null
        || !"earth-search".equals(request.provider())
        || request.collection() == null
        || request.collection().isBlank()
        || request.collection().length() > 120
        || request.itemId() == null
        || request.itemId().isBlank()
        || request.itemId().length() > 512)
      throw ApiException.badRequest("Invalid NDVI source selection");
    String trailHash = trailHash(mountain);
    if (trailHash == null) throw ApiException.badRequest("Mountain has no registered trails");
    var items =
        db.query(
            """
            SELECT i.item::text FROM stac_items i
            JOIN mountain_stac_items m USING(provider,collection,item_id)
            WHERE m.mountain_id=? AND i.provider=? AND i.collection=? AND i.item_id=?
            """,
            (r, i) -> json.readTree(r.getString(1)),
            mountain,
            request.provider(),
            request.collection(),
            request.itemId());
    if (items.isEmpty()) throw ApiException.notFound("Selected satellite candidate not found");
    JsonNode item = items.get(0);
    for (String band : List.of("red", "nir", "scl")) {
      String href = item.path("assets").path(band).path("href").asText("");
      try {
        var uri = java.net.URI.create(href);
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null)
          throw ApiException.badRequest("Selected candidate has an invalid " + band + " asset URL");
      } catch (IllegalArgumentException exception) {
        throw ApiException.badRequest("Selected candidate has an invalid " + band + " asset URL");
      }
    }
    var input =
        json.createObjectNode()
            .put("settingsVersion", "ndvi-refresh-v2")
            .put("automaticPublication", true)
            .put("trailHash", trailHash);
    input
        .putObject("scene")
        .put("provider", request.provider())
        .put("collection", request.collection())
        .put("itemId", request.itemId());
    String key =
        HexFormat.of()
            .formatHex(
                OperationFiles.digest()
                    .digest(
                        (mountain + "/NDVI_REFRESH/" + input)
                            .getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    var created =
        db.query(
            """
            INSERT INTO analysis_jobs(id,mountain_id,kind,request_key,request,requested_by)
            VALUES(?,?,'NDVI_REFRESH',?,CAST(? AS jsonb),?)
            ON CONFLICT(request_key) WHERE state IN ('QUEUED','RUNNING') DO NOTHING
            RETURNING id
            """,
            (r, i) -> r.getObject(1, UUID.class),
            UUID.randomUUID(),
            mountain,
            key,
            input.toString(),
            actor);
    if (!created.isEmpty()) return created.get(0);
    return db.queryForObject(
        "SELECT id FROM analysis_jobs WHERE request_key=? ORDER BY (state IN ('QUEUED','RUNNING')) DESC,created_at DESC LIMIT 1",
        UUID.class,
        key);
  }

  private JsonNode asset(UUID id, String mountain) {
    var rows =
        db.query(
            """
        SELECT a.asset_id,a.sha256,a.version,a.storage_key,a.quality_status,m.season,m.season_year
        FROM raster_assets a JOIN mountain_raster_assets m USING(asset_id)
        WHERE a.asset_id=? AND a.dataset_key='NDVI' AND (CAST(? AS text) IS NULL OR m.mountain_id=?)
        ORDER BY m.mountain_id LIMIT 1
        """,
            (r, i) ->
                json.createObjectNode()
                    .put("id", r.getString(1))
                    .put("sha256", r.getString(2).trim())
                    .put("version", r.getString(3))
                    .put("storageKey", r.getString(4))
                    .put("quality", r.getString(5))
                    .put("season", r.getString(6))
                    .put("seasonYear", r.getInt(7)),
            id,
            mountain,
            mountain);
    if (rows.isEmpty())
      throw ApiException.badRequest("NDVI asset is not registered for this operation");
    return rows.get(0);
  }

  String trailHash(String mountain) {
    return trails.analysisSignature(mountain);
  }

  private void validateDraft(OperationRequest.Draft d) {
    if (d == null
        || d.name() == null
        || d.name().isBlank()
        || d.name().length() > 120
        || d.longitude() == null
        || d.latitude() == null
        || !(Math.abs(d.longitude()) <= 180 && Math.abs(d.latitude()) <= 90)
        || (d.elevationM() != null && !Double.isFinite(d.elevationM())))
      throw ApiException.badRequest("Invalid mountain draft");
    if (d.trails() != null && !d.trails().isEmpty()) {
      if (d.trailVersion() == null
          || d.trailVersion().isBlank()
          || d.encoding() == null
          || d.bounds() == null
          || d.bounds().size() != 4
          || d.trails().stream()
              .anyMatch(
                  t ->
                      t == null
                          || t.fileId() == null
                          || t.sourceCode() == null
                          || !t.sourceCode().matches("[0-9]{1,20}")))
        throw ApiException.badRequest("Invalid trail source manifest");
    }
    if (d.dsm() != null
        && d.dsm().stream()
            .anyMatch(
                t ->
                    t == null
                        || t.fileId() == null
                        || t.source() == null
                        || t.source().isBlank()
                        || t.version() == null
                        || t.version().isBlank()
                        || t.verticalDatum() == null
                        || t.verticalDatum().isBlank()))
      throw ApiException.badRequest("Invalid DSM source manifest");
  }

  List<Job> list() {
    return db.query("SELECT * FROM analysis_jobs ORDER BY created_at DESC LIMIT 100", this::row);
  }

  Page page(String mountain, String panel, int requestedPage) {
    if (requestedPage < 0) throw ApiException.badRequest("Invalid job page");

    String filter =
        switch (panel) {
          case "jobs" -> "";
          case "sources" -> " AND kind='INTAKE'";
          case "publication" -> " AND kind IN ('NDVI','SUNLIGHT') AND state='SUCCEEDED'";
          default -> throw ApiException.badRequest("Invalid job panel");
        };
    var arguments = new ArrayList<Object>();
    if (mountain != null && !mountain.isBlank()) {
      filter += " AND mountain_id=?";
      arguments.add(mountain);
    }

    String from = " FROM analysis_jobs WHERE true" + filter;
    long total = db.queryForObject("SELECT count(*)" + from, Long.class, arguments.toArray());
    long active =
        db.queryForObject(
            "SELECT count(*)" + from + " AND state IN ('QUEUED','RUNNING')",
            Long.class,
            arguments.toArray());
    int page = total == 0 ? 0 : (int) Math.min(requestedPage, (total - 1) / PAGE_SIZE);
    var pageArguments = new ArrayList<>(arguments);
    pageArguments.add(PAGE_SIZE);
    pageArguments.add((long) page * PAGE_SIZE);
    List<Job> items =
        db.query(
            "SELECT *" + from + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
            this::row,
            pageArguments.toArray());
    return new Page(items, total, page, PAGE_SIZE, active > 0);
  }

  Job get(UUID id, boolean lock) {
    var matches =
        db.query(
            "SELECT * FROM analysis_jobs WHERE id=?" + (lock ? " FOR UPDATE" : ""), this::row, id);
    if (matches.isEmpty()) throw ApiException.notFound("Analysis job not found");
    return matches.get(0);
  }

  List<?> attempts(UUID id) {
    get(id, false);
    return db.queryForList(
        "SELECT attempt,started_at,finished_at,outcome FROM analysis_attempts WHERE job_id=? ORDER BY attempt",
        id);
  }

  @Transactional
  void action(UUID id, String action) {
    Job job = get(id, true);
    if (action.equals("cancel") && List.of("RUNNING", "QUEUED").contains(job.state())) {
      db.update(
          "UPDATE analysis_jobs SET state='CANCELLED',lease_until=NULL,updated_at=now() WHERE id=?",
          id);
      db.update(
          "UPDATE analysis_attempts SET finished_at=now(),outcome='CANCELLED' WHERE job_id=? AND attempt=? AND finished_at IS NULL",
          id,
          job.attempt());
    } else if (action.equals("retry") && List.of("FAILED", "CANCELLED").contains(job.state())) {
      try {
        db.update(
            "UPDATE analysis_jobs SET state='QUEUED',error=NULL,updated_at=now() WHERE id=?", id);
      } catch (org.springframework.dao.DuplicateKeyException e) {
        throw ApiException.conflict("Equivalent job already queued");
      }
    } else throw ApiException.conflict("Job state no longer permits this action");
  }

  private Job row(java.sql.ResultSet r, int i) throws java.sql.SQLException {
    String result = r.getString("result");
    return new Job(
        r.getObject("id", UUID.class),
        r.getString("mountain_id"),
        r.getString("kind"),
        r.getString("state"),
        r.getInt("attempt"),
        r.getString("error"),
        json.readTree(r.getString("request")),
        result == null ? null : json.readTree(result),
        r.getObject("token", UUID.class),
        r.getString("reviewed_at"),
        r.getString("applied_at"));
  }

  record Job(
      UUID id,
      String mountainId,
      String kind,
      String state,
      int attempt,
      String error,
      JsonNode request,
      JsonNode result,
      UUID token,
      String reviewedAt,
      String appliedAt) {}

  record Page(List<Job> items, long total, int page, int pageSize, boolean hasActiveJobs) {}
}
