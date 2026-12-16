package org.ridgelens.trail.repository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.dto.TrailCollectionResponse.TrailFeature;
import org.ridgelens.trail.dto.TrailCollectionResponse.TrailProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
@RequiredArgsConstructor
public class TrailRepository {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public record Selection(long id, double lengthM) {}

  public List<Selection> select(String mountainId, Long segmentId, String polygon) {
    if (polygon != null) {
      if (!Boolean.TRUE.equals(
          jdbc.queryForObject(
              "SELECT ST_IsValid(ST_GeomFromGeoJSON(?), 0)", Boolean.class, polygon)))
        throw ApiException.badRequest("AOI polygon is invalid");
      return jdbc.query(
          """
          WITH aoi AS (SELECT ST_SetSRID(ST_GeomFromGeoJSON(?), 4326) AS geom)
          SELECT t.id,t.length_m FROM aoi JOIN trail_segments t ON t.geom && aoi.geom
          WHERE t.mountain_id=? AND ST_Relate(t.geom, aoi.geom, '1********')
          ORDER BY t.id
          """,
          (r, i) -> new Selection(r.getLong(1), r.getDouble(2)),
          polygon,
          mountainId);
    }
    String sql = "SELECT id,length_m FROM trail_segments WHERE mountain_id=?";
    return jdbc.query(
        sql + (segmentId == null ? " ORDER BY id" : " AND id=?"),
        (r, i) -> new Selection(r.getLong(1), r.getDouble(2)),
        segmentId == null ? new Object[] {mountainId} : new Object[] {mountainId, segmentId});
  }

  public String analysisSignature(String mountainId) {
    return jdbc.queryForObject(
        """
        SELECT md5(string_agg(id::text || ':' || source_version || ':' || ST_AsEWKB(geom)::text, ',' ORDER BY id))
        FROM trail_segments WHERE mountain_id=?
        """,
        String.class,
        mountainId);
  }

  public List<TrailFeature> find(String mountainId) {
    return jdbc.query(
        """
        SELECT t.id, ST_AsGeoJSON(t.geom, 15, 0) AS geometry, t.name, t.length_m,
               t.difficulty, t.surface, t.source_reference_date
        FROM mountains AS m
        LEFT JOIN trail_segments AS t ON t.mountain_id = m.id
        WHERE m.id = ?
        ORDER BY t.id
        """,
        rows -> {
          if (!rows.next()) {
            return null;
          }
          List<TrailFeature> features = new ArrayList<>();
          do {
            String id = rows.getString("id");
            if (id != null) {
              features.add(
                  new TrailFeature(
                      "Feature",
                      id,
                      json.readTree(rows.getString("geometry")),
                      new TrailProperties(
                          mountainId,
                          rows.getString("name"),
                          rows.getDouble("length_m"),
                          rows.getString("difficulty"),
                          rows.getString("surface"),
                          rows.getObject("source_reference_date", LocalDate.class))));
            }
          } while (rows.next());
          return features;
        },
        mountainId);
  }

  public boolean exists(String mountainId, long segmentId) {
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM trail_segments WHERE mountain_id = ? AND id = ?)",
            Boolean.class,
            mountainId,
            segmentId));
  }

  public String sourceVersion(String mountainId) {
    String source =
        jdbc.query(
            "SELECT id,length_m,source_version,md5(source_version || ST_AsEWKB(geom)::text) AS geometry_signature FROM trail_segments WHERE mountain_id=? ORDER BY id",
            rows -> {
              StringBuilder value = new StringBuilder();
              while (rows.next()) {
                value
                    .append(rows.getLong("id"))
                    .append('|')
                    .append(rows.getString("source_version"))
                    .append('|')
                    .append(rows.getString("geometry_signature"))
                    .append('|')
                    .append(Double.toString(rows.getDouble("length_m")))
                    .append('\n');
              }
              return value.toString();
            },
            mountainId);
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(source.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException exception) {
      throw new IllegalStateException("SHA-256 is unavailable", exception);
    }
  }
}
