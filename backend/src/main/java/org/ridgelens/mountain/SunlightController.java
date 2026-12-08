package org.ridgelens.mountain;

import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class SunlightController {
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
  private final JdbcTemplate jdbc;

  public SunlightController(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  @GetMapping("/api/mountains/{mountainId}/trails/sunlight")
  public Window window(
      @PathVariable String mountainId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to) {
    if (!from.isBefore(to)) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid sunlight window");
    }
    return jdbc.query(
        """
        WITH trails AS (
            SELECT t.id, md5(t.source_version || ST_AsEWKB(t.geom)::text) AS signature
            FROM trail_segments t WHERE t.mountain_id = ?
        ), matching AS (
            SELECT s.* FROM segment_sunlight s JOIN trails t
              ON s.segment_id = t.id AND s.trail_signature = t.signature
            WHERE s.window_start = ? AND s.window_end = ?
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
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Mountain not found");
          }
          String analysisId = rows.getString("analysis_id");
          String terrainVersion = rows.getString("terrain_version");
          Map<String, Segment> segments = new LinkedHashMap<>();
          if (analysisId != null) {
            do {
              segments.put(
                  rows.getString("segment_id"),
                  new Segment(
                      rows.getObject("mean_sun_minutes", Double.class),
                      rows.getObject("coverage", Double.class)));
            } while (rows.next());
          }
          return new Window(analysisId, terrainVersion, seoul(from), seoul(to), segments);
        },
        mountainId,
        from,
        to,
        mountainId);
  }

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/sunlight")
  public SegmentWindow segment(
      @PathVariable String mountainId,
      @PathVariable long segmentId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to) {
    if (!Boolean.TRUE.equals(
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM trail_segments WHERE mountain_id = ? AND id = ?)",
            Boolean.class,
            mountainId,
            segmentId))) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Trail segment not found");
    }
    Window window = window(mountainId, from, to);
    return new SegmentWindow(
        window.analysisId(),
        window.terrainVersion(),
        window.from(),
        window.to(),
        window.segments().get(Long.toString(segmentId)));
  }

  private static String seoul(OffsetDateTime time) {
    return time.atZoneSameInstant(SEOUL).toOffsetDateTime().toString();
  }

  public record Segment(Double meanSunMinutes, Double coverage) {}

  public record Window(
      String analysisId,
      String terrainVersion,
      String from,
      String to,
      Map<String, Segment> segments) {}

  public record SegmentWindow(
      String analysisId, String terrainVersion, String from, String to, Segment segment) {}
}
