package org.ridgelens.analysis.snapshot.repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Repository
@RequiredArgsConstructor
public class AnalysisSnapshotRepository {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public List<TrailRef> trails(String mountainId) {
    return jdbc.query(
        """
        SELECT id,length_m,source_version,md5(source_version || ST_AsEWKB(geom)::text) AS geometry_signature
        FROM trail_segments WHERE mountain_id=? ORDER BY id
        """,
        (row, index) ->
            new TrailRef(
                row.getLong("id"),
                row.getDouble("length_m"),
                row.getString("source_version"),
                row.getString("geometry_signature")),
        mountainId);
  }

  public List<NdviCandidate> ndviCandidates(
      String mountainId,
      String season,
      int targetSeasonYear,
      LocalDate referenceDate,
      LocalDate asOfDate,
      OffsetDateTime asOf,
      UUID requestedAsset,
      boolean historicalAsOf) {
    return jdbc.query(
        """
        SELECT m.asset_id,m.season_year,a.observed_on,a.quality_status,a.version AS raster_version,
               COALESCE(h.revision,0) AS publication_revision,h.changed_at,
               COALESCE(h.target->>'version',v.algorithm_version) AS algorithm_version,
               COALESCE(h.target->>'config',v.config_hash) AS config_hash,
               COALESCE(q.stats_count,0) AS stats_count,
               COALESCE(q.unknown_quality_count,0) AS unknown_quality_count,
               COALESCE(q.quality_mask_status,'NOT_COMPUTED') AS quality_mask_status,
               source.provider AS source_provider,source.collection AS source_collection,
               source.item_id AS source_image_id,
               CASE WHEN h.revision IS NULL THEN 'LEGACY_PUBLICATION' ELSE 'PUBLICATION_HISTORY' END AS publication_source
        FROM mountain_raster_assets m
        JOIN raster_assets a ON a.asset_id=m.asset_id AND a.dataset_key='NDVI'
        LEFT JOIN LATERAL (
          SELECT revision,target,changed_at FROM analysis_publication_history
          WHERE scope='NDVI/' || m.mountain_id || '/' || m.asset_id AND changed_at<=?
          ORDER BY revision DESC LIMIT 1
        ) h ON true
        LEFT JOIN active_segment_ndvi v ON v.mountain_id=m.mountain_id AND v.asset_id=m.asset_id
        LEFT JOIN LATERAL (
          SELECT count(*) AS stats_count,
                 count(*) FILTER (WHERE s.quality_mask_status='unknown') AS unknown_quality_count,
                 CASE
                   WHEN count(*)=0 THEN 'NOT_COMPUTED'
                   WHEN count(*)=count(*) FILTER (WHERE s.quality_mask_status='verified') THEN 'VERIFIED'
                   WHEN count(*)=count(*) FILTER (WHERE s.quality_mask_status='unknown') THEN 'UNKNOWN'
                   ELSE 'MIXED_OR_OTHER'
                 END AS quality_mask_status
          FROM segment_ndvi_stats s
          JOIN trail_segments t ON t.id=s.segment_id AND t.mountain_id=m.mountain_id
          WHERE s.asset_id=m.asset_id
            AND s.algorithm_version=COALESCE(h.target->>'version',v.algorithm_version)
            AND s.config_hash=COALESCE(h.target->>'config',v.config_hash)
        ) q ON true
        LEFT JOIN LATERAL (
          SELECT i.provider,i.collection,i.item_id
          FROM mountain_stac_items mi
          JOIN stac_items i USING(provider,collection,item_id)
          WHERE mi.mountain_id=m.mountain_id
            AND (a.version=i.item_id OR a.version LIKE i.item_id || '-%')
          ORDER BY length(i.item_id) DESC
          LIMIT 1
        ) source ON true
        WHERE m.mountain_id=? AND m.season=? AND m.season_year<=?
          AND a.observed_on<=? AND a.observed_on<=?
          AND (CAST(? AS uuid) IS NULL OR m.asset_id=?)
          AND ((h.revision IS NOT NULL AND h.target->>'visible'='true')
               OR (h.revision IS NULL AND m.published AND NOT ?))
        ORDER BY m.season_year DESC,m.asset_id
        """,
        (row, index) ->
            new NdviCandidate(
                row.getObject("asset_id", UUID.class),
                row.getInt("season_year"),
                row.getObject("observed_on", LocalDate.class),
                row.getString("quality_status"),
                row.getInt("publication_revision"),
                row.getObject("changed_at", OffsetDateTime.class),
                row.getString("algorithm_version"),
                row.getString("config_hash"),
                row.getString("raster_version"),
                row.getLong("stats_count"),
                row.getLong("unknown_quality_count"),
                row.getString("quality_mask_status"),
                row.getString("source_provider"),
                row.getString("source_collection"),
                row.getString("source_image_id"),
                row.getString("publication_source")),
        asOf,
        mountainId,
        season,
        targetSeasonYear,
        referenceDate,
        asOfDate,
        requestedAsset,
        requestedAsset,
        historicalAsOf);
  }

  public UUID store(SnapshotInput input) {
    UUID id = UUID.randomUUID();
    int inserted =
        jdbc.update(
            """
            INSERT INTO mountain_analysis_snapshots
              (id,mountain_id,reference_date,as_of,season,target_season_year,simulation_date,
               window_start,window_end,context_hash,trail_version_ref,policy_version,source_refs,status,created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,CAST(? AS jsonb),?,?)
            ON CONFLICT (context_hash) DO NOTHING
            """,
            id,
            input.mountainId(),
            input.referenceDate(),
            input.asOf(),
            input.season(),
            input.targetSeasonYear(),
            input.simulationDate(),
            input.from(),
            input.to(),
            input.contextHash(),
            input.trailVersionRef(),
            input.sourceRefsJson(),
            input.status(),
            input.createdAt());
    if (inserted == 1) {
      jdbc.update(
          """
          INSERT INTO mountain_analysis_segments(snapshot_id,segment_id,length_m,geometry_signature)
          SELECT ?,id,length_m,md5(source_version || ST_AsEWKB(geom)::text)
          FROM trail_segments WHERE mountain_id=? ORDER BY id
          """,
          id,
          input.mountainId());
      jdbc.update("UPDATE mountain_analysis_snapshots SET segments_sealed=true WHERE id=?", id);
    }
    return jdbc.queryForObject(
        "SELECT id FROM mountain_analysis_snapshots WHERE context_hash=?",
        UUID.class,
        input.contextHash());
  }

  public SnapshotRow get(UUID id) {
    return jdbc.query(
        """
        SELECT s.*,m.name AS mountain_name,
          (SELECT count(*) FROM mountain_analysis_segments t WHERE t.snapshot_id=s.id) AS total_segments,
          source_refs::text AS source_refs_text
        FROM mountain_analysis_snapshots s JOIN mountains m ON m.id=s.mountain_id
        WHERE s.id=? AND s.segments_sealed
        """,
        rows -> {
          if (!rows.next()) return null;
          return new SnapshotRow(
              rows.getObject("id", UUID.class),
              rows.getString("mountain_id"),
              rows.getString("mountain_name"),
              rows.getObject("reference_date", LocalDate.class),
              rows.getObject("as_of", OffsetDateTime.class),
              rows.getString("season"),
              rows.getInt("target_season_year"),
              rows.getObject("simulation_date", LocalDate.class),
              rows.getObject("window_start", OffsetDateTime.class),
              rows.getObject("window_end", OffsetDateTime.class),
              rows.getString("status"),
              rows.getString("policy_version"),
              rows.getString("trail_version_ref").trim(),
              json.readTree(rows.getString("source_refs_text")),
              rows.getInt("total_segments"),
              rows.getObject("created_at", OffsetDateTime.class));
        },
        id);
  }

  public List<Map<String, Object>> metrics(UUID snapshotId, int limit, int offset) {
    return jdbc.queryForList(
        """
        WITH snapshot AS (
          SELECT s.id,s.mountain_id,s.source_refs,
                 s.source_refs->'ndvi'->>'assetId' AS asset_id,
                 s.source_refs->'ndvi'->>'algorithmVersion' AS algorithm_version,
                 s.source_refs->'ndvi'->>'configHash' AS config_hash
          FROM mountain_analysis_snapshots s WHERE s.id=?
        )
        SELECT ms.segment_id::text AS segment_id,ms.length_m,
          n.mean_ndvi,n.n_target,n.n_inside,n.n_numeric,n.n_valid,n.numeric_coverage,n.valid_coverage,
          n.mean_status,n.quality_mask_status,a.observed_on,
          sn.source_refs->'ndvi' AS ndvi_source,
          sun.mean_sun_minutes,sun.coverage,sun.window_start,sun.window_end,sun.window_minutes,
          sn.source_refs->'sunlight' AS sunlight_source,
          route_sun.slots AS route_sunlight_slots
        FROM snapshot sn
        JOIN mountain_analysis_segments ms ON ms.snapshot_id=sn.id
        LEFT JOIN segment_ndvi_stats n ON n.segment_id=ms.segment_id
          AND n.asset_id=CAST(sn.asset_id AS uuid)
          AND n.algorithm_version=sn.algorithm_version AND n.config_hash=sn.config_hash
        LEFT JOIN raster_assets a ON a.asset_id=CAST(sn.asset_id AS uuid)
        LEFT JOIN LATERAL (
          SELECT x.mean_sun_minutes,x.coverage,x.window_start,x.window_end,
                 EXTRACT(EPOCH FROM x.window_end-x.window_start)/60 AS window_minutes
          FROM jsonb_array_elements(COALESCE(sn.source_refs->'sunlight'->'slots','[]'::jsonb)) slot
          JOIN segment_sunlight x ON x.analysis_id=slot->>'analysisId'
            AND x.segment_id=ms.segment_id
            AND x.window_start=(slot->>'from')::timestamptz
            AND x.window_end=(slot->>'to')::timestamptz
          WHERE slot->>'status'='AVAILABLE'
            AND jsonb_array_length(COALESCE(sn.source_refs->'sunlight'->'slots','[]'::jsonb))=1
          ORDER BY x.window_start LIMIT 1
        ) sun ON true
        LEFT JOIN LATERAL (
          SELECT jsonb_agg(jsonb_build_object(
            'from',x.window_start,'to',x.window_end,'analysisId',x.analysis_id,
            'terrainVersion',x.terrain_version,'meanMinutes',x.mean_sun_minutes)
            ORDER BY x.window_start)::text AS slots
          FROM jsonb_array_elements(COALESCE(sn.source_refs->'sunlight'->'slots','[]'::jsonb)) slot
          JOIN segment_sunlight x ON x.analysis_id=slot->>'analysisId'
            AND x.segment_id=ms.segment_id AND x.trail_signature=ms.geometry_signature
            AND x.terrain_version=slot->>'terrainVersion'
            AND x.window_start=(slot->>'from')::timestamptz
            AND x.window_end=(slot->>'to')::timestamptz
          JOIN active_segment_sunlight p ON p.mountain_id=sn.mountain_id
            AND p.analysis_id=x.analysis_id AND p.window_start=x.window_start AND p.window_end=x.window_end
          WHERE slot->>'status'='AVAILABLE' AND x.coverage=1
            AND x.window_end=x.window_start + interval '1 hour'
            AND x.mean_sun_minutes BETWEEN 0 AND 60
        ) route_sun ON true
        ORDER BY ms.segment_id LIMIT ? OFFSET ?
        """,
        snapshotId,
        limit,
        offset);
  }

  public long metricCount(UUID snapshotId) {
    Long count =
        jdbc.queryForObject(
            "SELECT count(*) FROM mountain_analysis_segments WHERE snapshot_id=?",
            Long.class,
            snapshotId);
    return count == null ? 0 : count;
  }

  public UUID createMetricSet(UUID snapshotId) {
    UUID requested = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO mountain_analysis_metric_sets(id,snapshot_id,aggregation_version,status) VALUES(?,?,?,'BUILDING') ON CONFLICT(snapshot_id,aggregation_version) DO NOTHING",
        requested,
        snapshotId,
        "r04-metrics-v1");
    UUID id =
        jdbc.queryForObject(
            "SELECT id FROM mountain_analysis_metric_sets WHERE snapshot_id=? AND aggregation_version=? FOR UPDATE",
            UUID.class,
            snapshotId,
            "r04-metrics-v1");
    String status =
        jdbc.queryForObject(
            "SELECT status FROM mountain_analysis_metric_sets WHERE id=?", String.class, id);
    if ("READY".equals(status)) return id;
    List<Map<String, Object>> rows = metrics(snapshotId, Integer.MAX_VALUE, 0);
    jdbc.batchUpdate(
        "INSERT INTO mountain_analysis_metric_segments(metric_set_id,snapshot_id,segment_id,length_m,metrics) VALUES(?,?,CAST(? AS bigint),?,CAST(? AS jsonb))",
        rows,
        200,
        (statement, row) -> {
          statement.setObject(1, id);
          statement.setObject(2, snapshotId);
          statement.setString(3, row.get("segment_id").toString());
          statement.setDouble(4, ((Number) row.get("length_m")).doubleValue());
          if (row.get("route_sunlight_slots") instanceof String slots)
            row.put("route_sunlight_slots", json.readTree(slots));
          statement.setString(5, json.writeValueAsString(row));
        });
    Long storedCount =
        jdbc.queryForObject(
            "SELECT count(*) FROM mountain_analysis_metric_segments WHERE metric_set_id=?",
            Long.class,
            id);
    long expectedCount = metricCount(snapshotId);
    if (storedCount == null || storedCount != expectedCount)
      throw new IllegalStateException("Metric set is incomplete");
    jdbc.update("UPDATE mountain_analysis_metric_sets SET status='READY' WHERE id=?", id);
    return id;
  }

  public List<JsonNode> storedMetrics(UUID snapshotId, int limit, int offset) {
    return jdbc.query(
        "SELECT m.metrics::text FROM mountain_analysis_metric_sets s JOIN mountain_analysis_metric_segments m ON m.metric_set_id=s.id WHERE s.snapshot_id=? AND s.aggregation_version='r04-metrics-v1' AND s.status='READY' ORDER BY m.segment_id LIMIT ? OFFSET ?",
        (row, index) -> json.readTree(row.getString(1)),
        snapshotId,
        limit,
        offset);
  }

  public JsonNode storedMetric(UUID snapshotId, long segmentId) {
    return jdbc.query(
        "SELECT m.metrics::text FROM mountain_analysis_metric_sets s JOIN mountain_analysis_metric_segments m ON m.metric_set_id=s.id WHERE s.snapshot_id=? AND s.aggregation_version='r04-metrics-v1' AND s.status='READY' AND m.segment_id=?",
        rows -> rows.next() ? json.readTree(rows.getString(1)) : null,
        snapshotId,
        segmentId);
  }

  public UUID readyMetricSet(UUID snapshotId) {
    return jdbc.query(
        "SELECT id FROM mountain_analysis_metric_sets WHERE snapshot_id=? AND aggregation_version='r04-metrics-v1' AND status='READY'",
        rows -> rows.next() ? rows.getObject(1, UUID.class) : null,
        snapshotId);
  }

  public long storedMetricCount(UUID snapshotId) {
    Long count =
        jdbc.queryForObject(
            "SELECT count(*) FROM mountain_analysis_metric_segments m JOIN mountain_analysis_metric_sets s ON s.id=m.metric_set_id WHERE s.snapshot_id=? AND s.status='READY'",
            Long.class,
            snapshotId);
    return count == null ? 0 : count;
  }

  public double trailsForSnapshotLength(UUID snapshotId) {
    Double length =
        jdbc.queryForObject(
            "SELECT COALESCE(sum(length_m),0) FROM mountain_analysis_segments WHERE snapshot_id=?",
            Double.class,
            snapshotId);
    return length == null ? 0 : length;
  }

  public record TrailRef(long id, double lengthM, String sourceVersion, String geometrySignature) {}

  public record NdviCandidate(
      UUID assetId,
      int sourceSeasonYear,
      LocalDate observedOn,
      String qualityStatus,
      int publicationRevision,
      OffsetDateTime publishedAt,
      String algorithmVersion,
      String configHash,
      String rasterVersion,
      long statsCount,
      long unknownQualityCount,
      String qualityMaskStatus,
      String sourceProvider,
      String sourceCollection,
      String sourceImageId,
      String publicationSource) {}

  public record SnapshotInput(
      String mountainId,
      LocalDate referenceDate,
      OffsetDateTime asOf,
      String season,
      int targetSeasonYear,
      LocalDate simulationDate,
      OffsetDateTime from,
      OffsetDateTime to,
      String contextHash,
      String trailVersionRef,
      String sourceRefsJson,
      String status,
      OffsetDateTime createdAt) {}

  public record SnapshotRow(
      UUID id,
      String mountainId,
      String mountainName,
      LocalDate referenceDate,
      OffsetDateTime asOf,
      String season,
      int targetSeasonYear,
      LocalDate simulationDate,
      OffsetDateTime from,
      OffsetDateTime to,
      String status,
      String policyVersion,
      String trailVersionRef,
      JsonNode sourceRefs,
      int totalSegments,
      OffsetDateTime createdAt) {}
}
