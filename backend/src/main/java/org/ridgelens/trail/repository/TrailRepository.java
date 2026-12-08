package org.ridgelens.trail.repository;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.ridgelens.trail.dto.TrailCollectionResponse.TrailFeature;
import org.ridgelens.trail.dto.TrailCollectionResponse.TrailProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class TrailRepository {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public TrailRepository(JdbcTemplate jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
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
}
