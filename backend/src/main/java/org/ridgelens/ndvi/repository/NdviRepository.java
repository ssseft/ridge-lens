package org.ridgelens.ndvi.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.ndvi.model.SegmentNdviRow;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class NdviRepository {
  private final JdbcTemplate jdbc;

  public record PublishedSource(
      UUID assetId,
      LocalDate observedOn,
      String sourceVersion,
      String sha256,
      UUID analysisId,
      String season,
      int seasonYear,
      int publicationRevision,
      String algorithmVersion,
      String configHash,
      String quality,
      String status) {}

  public record SelectionRow(
      long id, Double mean, Double coverage, String quality, String meanStatus) {}

  public PublishedSource selectionSource(String mountain, UUID asset, String trailSignature) {
    return jdbc.query(
        """
        SELECT a.asset_id,a.observed_on,a.version,trim(a.sha256) AS sha256,
               j.id AS analysis_id,m.season,m.season_year,
               coalesce(p.revision,0) AS revision,v.algorithm_version,trim(v.config_hash) AS config_hash,
               a.quality_status,CASE
                 WHEN j.id IS NULL THEN 'REFERENCE_ONLY'
                 WHEN v.algorithm_version IS NULL OR v.config_hash IS NULL OR
                      j.request->>'trailHash' IS DISTINCT FROM ? OR
                      j.request->'asset'->>'sha256' IS DISTINCT FROM trim(a.sha256) OR
                      (upper(a.quality_status)='UNKNOWN' AND
                       j.request->'asset'->>'quality' IS DISTINCT FROM 'UNKNOWN') OR
                      v.algorithm_version IS DISTINCT FROM p.target->>'version' OR
                      trim(v.config_hash) IS DISTINCT FROM p.target->>'config' THEN 'VERSION_MISMATCH'
                 WHEN upper(a.quality_status)<>'APPLIED' THEN 'REFERENCE_ONLY'
                 ELSE 'READY'
               END AS status
        FROM mountain_raster_assets m JOIN raster_assets a USING (asset_id)
        LEFT JOIN active_segment_ndvi v USING (mountain_id,asset_id)
        LEFT JOIN analysis_publications p ON p.scope='NDVI/' || m.mountain_id || '/' || m.asset_id
        LEFT JOIN analysis_jobs j ON j.id=CAST(p.target->>'jobId' AS uuid)
          AND j.kind='NDVI' AND j.mountain_id=m.mountain_id AND j.state='SUCCEEDED'
          AND j.reviewed_at IS NOT NULL AND j.request->'asset'->>'id'=m.asset_id::text
          AND p.target->>'visible'='true'
        WHERE m.mountain_id=? AND m.asset_id=? AND a.dataset_key='NDVI' AND m.published
        """,
        rows ->
            rows.next()
                ? new PublishedSource(
                    rows.getObject("asset_id", UUID.class),
                    rows.getObject("observed_on", LocalDate.class),
                    rows.getString("version"),
                    rows.getString("sha256"),
                    rows.getObject("analysis_id", UUID.class),
                    rows.getString("season"),
                    rows.getInt("season_year"),
                    rows.getInt("revision"),
                    rows.getString("algorithm_version"),
                    rows.getString("config_hash"),
                    rows.getString("quality_status"),
                    rows.getString("status"))
                : null,
        trailSignature,
        mountain,
        asset);
  }

  public List<SelectionRow> selectionRows(String mountain, PublishedSource source, List<Long> ids) {
    if (source == null || source.analysisId() == null || ids.isEmpty()) return List.of();
    if (!source.status().equals("READY")
        && !(source.status().equals("REFERENCE_ONLY") && "UNKNOWN".equals(source.quality())))
      return List.of();
    return jdbc.query(
        """
        SELECT s.segment_id,s.mean_ndvi,s.valid_coverage,s.quality_mask_status,s.mean_status
        FROM segment_ndvi_stats s JOIN trail_segments t ON t.id=s.segment_id
        WHERE t.mountain_id=? AND s.segment_id=ANY(?) AND s.asset_id=?
          AND s.algorithm_version=? AND s.config_hash=?
        """,
        (r, i) ->
            new SelectionRow(
                r.getLong("segment_id"),
                r.getObject("mean_ndvi", Double.class),
                r.getObject("valid_coverage", Double.class),
                r.getString("quality_mask_status"),
                r.getString("mean_status")),
        mountain,
        new SqlArrayValue("bigint", ids.toArray()),
        source.assetId(),
        source.algorithmVersion(),
        source.configHash());
  }

  public SegmentNdviRow find(String mountainId, long segmentId, UUID assetId, Integer revision) {
    return jdbc.query(
        """
        SELECT a.observed_on, s.algorithm_version, s.mean_ndvi, s.numeric_coverage,
               s.valid_coverage, s.quality_mask_status, s.mean_status, s.n_target, s.n_inside,
               s.n_numeric
        FROM trail_segments t CROSS JOIN (SELECT CAST(? AS integer) AS revision) req
        JOIN mountain_raster_assets m ON m.mountain_id = t.mountain_id
        JOIN raster_assets a ON a.asset_id = m.asset_id AND a.dataset_key = 'NDVI'
        LEFT JOIN active_segment_ndvi v
               ON v.mountain_id = m.mountain_id AND v.asset_id = m.asset_id
        LEFT JOIN analysis_publication_history h
               ON h.scope = 'NDVI/' || m.mountain_id || '/' || m.asset_id AND h.revision = req.revision
        LEFT JOIN segment_ndvi_stats s
               ON s.segment_id = t.id AND s.asset_id = m.asset_id
              AND s.algorithm_version = CASE WHEN h.revision IS NULL THEN v.algorithm_version ELSE h.target->>'version' END
              AND s.config_hash = CASE WHEN h.revision IS NULL THEN v.config_hash ELSE h.target->>'config' END
        WHERE t.mountain_id = ? AND t.id = ? AND m.asset_id = ? AND m.published
          AND (req.revision IS NULL OR (req.revision = 0 AND h.revision IS NULL) OR h.target->>'visible' = 'true')
        """,
        rows ->
            rows.next()
                ? new SegmentNdviRow(
                    rows.getObject("observed_on", LocalDate.class),
                    rows.getString("algorithm_version"),
                    rows.getObject("mean_ndvi", Double.class),
                    rows.getObject("numeric_coverage", Double.class),
                    rows.getObject("valid_coverage", Double.class),
                    rows.getString("quality_mask_status"),
                    rows.getString("mean_status"),
                    rows.getInt("n_target"),
                    rows.getInt("n_inside"),
                    rows.getInt("n_numeric"))
                : null,
        revision,
        mountainId,
        segmentId,
        assetId);
  }
}
