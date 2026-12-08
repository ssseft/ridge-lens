package org.ridgelens.sunlight.repository;

import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.Map;
import org.ridgelens.sunlight.dto.SunlightSegmentResponse;
import org.ridgelens.sunlight.model.SunlightResult;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class SunlightRepository {
  private final JdbcTemplate jdbc;

  public SunlightRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public SunlightResult find(String mountainId, OffsetDateTime from, OffsetDateTime to) {
    return jdbc.query(
        """
        WITH trails AS (
            SELECT t.id, md5(t.source_version || ST_AsEWKB(t.geom)::text) AS signature
            FROM trail_segments t WHERE t.mountain_id = ?
        ), matching AS (
            SELECT s.* FROM segment_sunlight s JOIN trails t
              ON s.segment_id = t.id AND s.trail_signature = t.signature
            LEFT JOIN active_segment_sunlight p ON p.mountain_id = ?
              AND p.window_start = s.window_start AND p.window_end = s.window_end
            WHERE s.window_start = ? AND s.window_end = ?
              AND (p.mountain_id IS NULL OR s.analysis_id = p.analysis_id)
        ), candidate AS (
            SELECT analysis_id FROM matching GROUP BY analysis_id
            HAVING count(*) = (SELECT count(*) FROM trails)
            ORDER BY max(created_at) DESC, analysis_id DESC LIMIT 1
        )
        SELECT m.id, s.analysis_id, s.terrain_version, s.segment_id, s.mean_sun_minutes, s.coverage
        FROM mountains m LEFT JOIN matching s ON s.analysis_id = (SELECT analysis_id FROM candidate)
        WHERE m.id = ?
        ORDER BY s.segment_id
        """,
        rows -> {
          if (!rows.next()) {
            return null;
          }
          String analysisId = rows.getString("analysis_id");
          String terrainVersion = rows.getString("terrain_version");
          Map<String, SunlightSegmentResponse> segments = new LinkedHashMap<>();
          if (analysisId != null) {
            do {
              segments.put(
                  rows.getString("segment_id"),
                  new SunlightSegmentResponse(
                      rows.getObject("mean_sun_minutes", Double.class),
                      rows.getObject("coverage", Double.class)));
            } while (rows.next());
          }
          return new SunlightResult(analysisId, terrainVersion, segments);
        },
        mountainId,
        mountainId,
        from,
        to,
        mountainId);
  }
}
