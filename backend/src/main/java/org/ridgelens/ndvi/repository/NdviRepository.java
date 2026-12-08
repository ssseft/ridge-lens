package org.ridgelens.ndvi.repository;

import java.time.LocalDate;
import java.util.UUID;
import org.ridgelens.ndvi.model.SegmentNdviRow;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class NdviRepository {
  private final JdbcTemplate jdbc;

  public NdviRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public SegmentNdviRow find(String mountainId, long segmentId, UUID assetId) {
    return jdbc.query(
        """
        SELECT a.observed_on, s.algorithm_version, s.mean_ndvi, s.numeric_coverage,
               s.valid_coverage, s.quality_mask_status, s.mean_status, s.n_target, s.n_inside,
               s.n_numeric
        FROM trail_segments t
        JOIN mountain_raster_assets m ON m.mountain_id = t.mountain_id
        JOIN raster_assets a ON a.asset_id = m.asset_id AND a.dataset_key = 'NDVI'
        LEFT JOIN active_segment_ndvi v
               ON v.mountain_id = m.mountain_id AND v.asset_id = m.asset_id
        LEFT JOIN segment_ndvi_stats s
               ON s.segment_id = t.id AND s.asset_id = v.asset_id
              AND s.algorithm_version = v.algorithm_version AND s.config_hash = v.config_hash
        WHERE t.mountain_id = ? AND t.id = ? AND m.asset_id = ?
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
        mountainId,
        segmentId,
        assetId);
  }
}
