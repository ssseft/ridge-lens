package org.ridgelens.environment;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.repository.TrailRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;

class AoiPostgisTest {
  @Test
  void selectsInteriorLinesByMountainWithoutClipping() {
    String url = System.getenv("RIDGELENS_TEST_PG_URL");
    assumeTrue(url != null, "Set RIDGELENS_TEST_PG_URL to run PostGIS integration tests");
    assertTrue(url.matches("jdbc:postgresql://[^/?]+/ridgelens_test"));
    String schema = "aoi_test_" + UUID.randomUUID().toString().replace("-", "");
    String password = System.getenv("RIDGELENS_TEST_PG_PASSWORD");
    var admin = new JdbcTemplate(new DriverManagerDataSource(url, "ridgelens_test", password));
    var jdbc =
        new JdbcTemplate(
            new DriverManagerDataSource(
                url + "?currentSchema=" + schema + ",public", "ridgelens_test", password));
    try {
      Flyway.configure().dataSource(jdbc.getDataSource()).schemas(schema).load().migrate();
      jdbc.update(
          """
          INSERT INTO mountains(id,name,longitude,latitude)
          VALUES ('aoi-mountain','AOI',127,37),('other-mountain','Other',127,37)
          """);
      long inside = trail(jdbc, "aoi-mountain", "inside", "127.001 37.001,127.008 37.001");
      long cross = trail(jdbc, "aoi-mountain", "cross", "126.999 37.004,127.011 37.004");
      trail(jdbc, "aoi-mountain", "point", "126.999 36.999,127 37");
      trail(jdbc, "aoi-mountain", "boundary", "127.003 37,127.009 37");
      trail(jdbc, "aoi-mountain", "hole", "127.004 37.006,127.006 37.006");
      trail(jdbc, "other-mountain", "unrelated", "127.001 37.001,127.008 37.001");

      var repository = new TrailRepository(jdbc, JsonMapper.builder().build());
      var polygon =
          """
          {"type":"Polygon","coordinates":[[[127,37],[127.01,37],[127.01,37.01],[127,37.01],[127,37]],
          [[127.003,37.005],[127.003,37.007],[127.007,37.007],[127.007,37.005],[127.003,37.005]]]}
          """;
      var selected = repository.select("aoi-mountain", null, polygon);
      assertEquals(
          List.of(inside, cross), selected.stream().map(TrailRepository.Selection::id).toList());
      assertEquals(repository.select("aoi-mountain", cross, null).get(0), selected.get(1));
      assertThrows(
          ApiException.class,
          () ->
              repository.select(
                  "aoi-mountain",
                  null,
                  """
          {"type":"Polygon","coordinates":[[[127,37],[127.01,37.01],[127.01,37],[127,37.01],[127,37]]]}
          """));
    } finally {
      admin.execute("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    }
  }

  private static long trail(JdbcTemplate jdbc, String mountain, String name, String coordinates) {
    return jdbc.queryForObject(
        """
        INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
        VALUES (?,'fixture','v1','fixture',?,ST_GeomFromText(?,4326)) RETURNING id
        """,
        Long.class,
        mountain,
        name,
        "LINESTRING(" + coordinates + ")");
  }
}
