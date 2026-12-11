package org.ridgelens.analysis.snapshot.repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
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
        FROM mountain_analysis_snapshots s JOIN mountains m ON m.id=s.mountain_id WHERE s.id=?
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
