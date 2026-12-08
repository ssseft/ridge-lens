package org.ridgelens.mountain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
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

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/ndvi")
  public SegmentNdvi ndvi(
      @PathVariable("mountainId") String mountainId,
      @PathVariable("segmentId") long segmentId,
      @RequestParam("assetId") UUID assetId) {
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
        rows -> {
          if (!rows.next()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "NDVI reference not found");
          }
          String version = rows.getString("algorithm_version");
          Double mean = rows.getObject("mean_ndvi", Double.class);
          String status;
          if (version == null) {
            status = "NOT_COMPUTED";
          } else if (mean != null) {
            status =
                rows.getString("mean_status").equals("provisional") ? "PROVISIONAL" : "VERIFIED";
          } else if (rows.getInt("n_target") == 0) {
            status = "NO_TARGET_PIXELS";
          } else if (rows.getInt("n_inside") == 0) {
            status = "OUTSIDE_RASTER";
          } else if (rows.getInt("n_numeric") == 0) {
            status = "NO_NUMERIC_PIXELS";
          } else {
            status = "NO_QA_PASSED_PIXELS";
          }
          return new SegmentNdvi(
              assetId,
              rows.getObject("observed_on", LocalDate.class),
              version,
              mean,
              rows.getObject("numeric_coverage", Double.class),
              rows.getObject("valid_coverage", Double.class),
              rows.getString("quality_mask_status"),
              status);
        },
        mountainId,
        segmentId,
        assetId);
  }

  public record SegmentNdvi(
      UUID assetId,
      LocalDate observedOn,
      String algorithmVersion,
      Double mean,
      Double numericRatio,
      Double validRatio,
      String qualityStatus,
      String status) {}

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
