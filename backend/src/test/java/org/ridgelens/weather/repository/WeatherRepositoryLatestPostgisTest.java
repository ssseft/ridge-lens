package org.ridgelens.weather.repository;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.OffsetDateTime;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

class WeatherRepositoryLatestPostgisTest {
  private static final String SCHEMA =
      "weather_latest_test_" + UUID.randomUUID().toString().replace("-", "");
  private static JdbcTemplate admin;
  private static JdbcTemplate jdbc;

  @BeforeAll
  static void setup() {
    String url = System.getenv("RIDGELENS_TEST_PG_URL");
    assumeTrue(url != null, "Set RIDGELENS_TEST_PG_URL to run PostGIS integration tests");
    assertTrueTestDatabase(url);
    String password = System.getenv("RIDGELENS_TEST_PG_PASSWORD");
    admin = new JdbcTemplate(new DriverManagerDataSource(url, "ridgelens_test", password));
    jdbc =
        new JdbcTemplate(
            new DriverManagerDataSource(
                url + "?currentSchema=" + SCHEMA + ",public", "ridgelens_test", password));
    Flyway.configure().dataSource(jdbc.getDataSource()).schemas(SCHEMA).load().migrate();
    jdbc.update(
        "INSERT INTO mountains(id,name,longitude,latitude) VALUES('weather-test','test',127,37)");
    jdbc.update(
        "INSERT INTO mountain_weather_station(mountain_id,station_id,selection_reason) VALUES('weather-test',108,'fixture')");
    sample("observation", "temperature", "2026-12-16T08:00:00Z", -1.5, "°C", 0, "numeric");
    sample("observation", "temperature", "2026-12-16T09:00:00Z", -2.0, "°C", 0, "numeric");
    sample("observation", "temperature", "2026-12-16T10:00:00Z", -3.0, "°C", 0, "numeric");
    sample("observation", "rain", "2026-12-16T09:00:00Z", 0.0, "mm", 180, "numeric");
    sample("observation", "fresh_snow", "2026-12-16T09:00:00Z", null, "cm", 180, "missing");
    sample("forecast", "temperature", "2026-12-16T09:00:00Z", 4.0, "°C", 0, "numeric");
  }

  @AfterAll
  static void cleanup() {
    if (admin != null) admin.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
  }

  @Test
  void returnsLatestStoredObservationPerElementAndExcludesFutureAndForecast() {
    var asOf = OffsetDateTime.parse("2026-12-16T09:30:00Z");
    var rows = new WeatherRepository(jdbc).latestObservations("108", asOf);
    Map<String, org.ridgelens.weather.dto.WeatherReadingResponse> byElement =
        rows.stream()
            .collect(
                Collectors.toMap(
                    org.ridgelens.weather.dto.WeatherReadingResponse::element,
                    Function.identity()));
    assertEquals(-2.0, byElement.get("temperature").value());
    assertEquals(asOf.minusMinutes(30), byElement.get("temperature").validAt());
    assertEquals(0.0, byElement.get("rain").value());
    assertEquals(180, byElement.get("rain").durationMinutes());
    assertNull(byElement.get("fresh_snow").value());
    assertEquals("missing", byElement.get("fresh_snow").status());
    assertEquals(3, rows.size());
  }

  private static void sample(
      String kind,
      String element,
      String validAt,
      Double value,
      String unit,
      int minutes,
      String status) {
    var at = OffsetDateTime.parse(validAt);
    jdbc.update(
        """
        INSERT INTO weather_sample(provider,kind,source_code,element,issued_at,valid_at,
          collected_at,value,unit,duration_minutes,status,raw_record)
        VALUES('KMA',?,'108',?,?,?,?, ?,?,?,?,'{}')
        """,
        kind,
        element,
        at,
        at,
        at.plusMinutes(1),
        value,
        unit,
        minutes,
        status);
  }

  private static void assertTrueTestDatabase(String url) {
    if (!url.matches("jdbc:postgresql://[^/?]+/ridgelens_test"))
      throw new IllegalArgumentException("PostGIS integration tests require ridgelens_test");
  }
}
