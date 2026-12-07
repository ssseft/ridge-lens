package org.ridgelens.mountain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
public class TrailController {
  private final JdbcTemplate jdbc;
  private final JsonMapper json;

  public TrailController(JdbcTemplate jdbc, JsonMapper json) {
    this.jdbc = jdbc;
    this.json = json;
  }

  @GetMapping(value = "/api/mountains/{mountainId}/trails", produces = "application/geo+json")
  public TrailCollection list(@PathVariable("mountainId") String mountainId) {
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
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Mountain not found");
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
          return new TrailCollection("FeatureCollection", features);
        },
        mountainId);
  }

  public record TrailCollection(String type, List<TrailFeature> features) {}

  public record TrailFeature(
      String type, String id, JsonNode geometry, TrailProperties properties) {}

  public record TrailProperties(
      String mountainId,
      String name,
      double lengthM,
      String difficulty,
      String surface,
      LocalDate sourceReferenceDate) {}
}
