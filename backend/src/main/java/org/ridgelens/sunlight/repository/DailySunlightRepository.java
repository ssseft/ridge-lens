package org.ridgelens.sunlight.repository;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Repository
@RequiredArgsConstructor
public class DailySunlightRepository {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public record Day(
      LocalDate date,
      String status,
      String analysisId,
      Integer revision,
      JsonNode source,
      JsonNode raster,
      UUID job,
      UUID token) {}

  public record Row(String id, double length, Double minutes, Double coverage) {}

  public List<Day> days(String mountain, LocalDate date) {
    return jdbc.query(
        """
        WITH trails AS (
          SELECT id, source_version, ST_AsEWKB(geom)::text AS ewkb
          FROM trail_segments WHERE mountain_id=?
        ), windows AS (
          SELECT s.window_start AS start_at, s.window_end AS end_at
          FROM trails t JOIN segment_sunlight s ON s.segment_id=t.id
          WHERE s.trail_signature=md5(t.source_version || t.ewkb)
          UNION
          SELECT window_start,window_end FROM active_segment_sunlight WHERE mountain_id=?
        ), days AS (
          SELECT (start_at AT TIME ZONE 'Asia/Seoul')::date AS day,start_at,end_at
          FROM windows WHERE (start_at AT TIME ZONE 'Asia/Seoul')::time = time '00:00'
            AND end_at=start_at + interval '24 hours'
        ), source AS (
          SELECT md5(string_agg(id::text || ':' || source_version || ':' || ewkb, ',' ORDER BY id)) AS signature
          FROM trails
        )
        SELECT d.day, a.analysis_id, p.revision, (p.target->'daily') - 'raster' AS metadata,
          p.target->'daily'->'raster' AS raster, j.id AS job, j.token,
          CASE
            WHEN p.target->'daily' IS NULL THEN 'LEGACY'
            WHEN a.analysis_id IS DISTINCT FROM p.target->>'analysisId'
                OR source.signature IS DISTINCT FROM p.target->'daily'->>'trailSignature'
              THEN 'VERSION_MISMATCH'
            ELSE 'PUBLISHED'
          END AS status
        FROM days d CROSS JOIN source
        LEFT JOIN active_segment_sunlight a ON a.mountain_id=?
          AND a.window_start=d.start_at AND a.window_end=d.end_at
        LEFT JOIN analysis_publications p ON p.scope=concat('SUNLIGHT/', ?, '/',
          to_char(d.start_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"'), '/',
          to_char(d.end_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI"Z"'))
        LEFT JOIN analysis_jobs j ON j.id=CAST(p.target->>'jobId' AS uuid)
          AND j.kind='SUNLIGHT' AND j.state='SUCCEEDED' AND j.mountain_id=a.mountain_id
          AND j.reviewed_at IS NOT NULL
          AND j.result->'files'->>'daily-raster/sunlight.tif'
            = p.target->'daily'->'raster'->>'sha256'
        WHERE (CAST(? AS date) IS NULL OR d.day=?) ORDER BY d.day DESC
        """,
        (r, i) -> {
          var status = r.getString("status");
          boolean published = status.equals("PUBLISHED");
          return new Day(
              r.getObject("day", LocalDate.class),
              status,
              published ? r.getString("analysis_id") : null,
              published ? r.getObject("revision", Integer.class) : null,
              published ? json.readTree(r.getString("metadata")) : null,
              published && r.getString("raster") != null
                  ? json.readTree(r.getString("raster"))
                  : null,
              published ? r.getObject("job", UUID.class) : null,
              published ? r.getObject("token", UUID.class) : null);
        },
        mountain,
        mountain,
        mountain,
        mountain,
        date,
        date);
  }

  public List<Row> rows(
      String mountain,
      OffsetDateTime from,
      OffsetDateTime to,
      String analysisId,
      String terrainVersion,
      List<Long> selectedIds) {
    if (selectedIds != null && selectedIds.isEmpty()) return List.of();
    Object[] parameters =
        selectedIds == null
            ? new Object[] {analysisId, from, to, terrainVersion, mountain}
            : new Object[] {
              analysisId,
              from,
              to,
              terrainVersion,
              mountain,
              new SqlArrayValue("bigint", selectedIds.toArray())
            };
    return jdbc.query(
        """
        SELECT t.id::text,t.length_m,s.mean_sun_minutes,s.coverage
        FROM trail_segments t
        LEFT JOIN segment_sunlight s ON s.segment_id=t.id AND s.analysis_id=?
          AND s.window_start=? AND s.window_end=? AND s.terrain_version=?
          AND s.trail_signature=md5(t.source_version || ST_AsEWKB(t.geom)::text)
        WHERE t.mountain_id=?
        """
            + (selectedIds == null ? "" : " AND t.id=ANY(?)")
            + " ORDER BY t.id",
        (r, i) ->
            new Row(
                r.getString(1),
                r.getDouble(2),
                r.getObject(3, Double.class),
                r.getObject(4, Double.class)),
        parameters);
  }
}
