package org.ridgelens.stac.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import java.util.function.Function;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.repository.MountainRepository;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.raster.repository.RasterRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;

class StacServiceTest {
  private static final LocalDate DAY = LocalDate.parse("2025-04-26");
  private static final String FEATURE =
      """
    {"id":"a","collection":"sentinel-2-l2a","geometry":{"type":"Polygon","coordinates":[[[126,36],[128,36],[128,38],[126,38],[126,36]]]},"assets":{},"properties":{"datetime":"2025-04-25T15:00:00Z","eo:cloud_cover":0}}
    """;
  private HttpServer server;
  private String endpoint;
  private Function<String, String> reply;
  private final List<String> requests = Collections.synchronizedList(new ArrayList<>());

  private StacService service(JdbcTemplate db) {
    return new StacService(
        db,
        new MountainService(new MountainRepository(db)),
        JsonMapper.builder().build(),
        endpoint,
        "sentinel-2-l2a");
  }

  @BeforeEach
  void start() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    endpoint = "http://127.0.0.1:" + server.getAddress().getPort();
    server.createContext(
        "/search",
        e -> {
          String path = e.getRequestURI().toString();
          requests.add(
              e.getRequestMethod()
                  + " "
                  + path
                  + " "
                  + new String(e.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          String response = reply.apply(path);
          byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
          e.sendResponseHeaders(
              response.startsWith("{") ? 200 : Integer.parseInt(response), bytes.length);
          e.getResponseBody().write(bytes);
          e.close();
        });
    server.start();
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  private StacService.Result fetch() {
    return service(null)
        .fetch(
            new StacService.Page(URI.create(endpoint + "/search"), "POST", "{\"limit\":100}"),
            StacService.window(DAY, DAY, 0),
            0,
            i -> true);
  }

  private String page(String features, String link) {
    return "{\"features\":[" + features + "],\"links\":[" + link + "]}";
  }

  @Test
  void inclusiveKstAndCloud() {
    assertDoesNotThrow(() -> StacService.window(DAY, DAY.plusDays(365), 100));
    assertThrows(ApiException.class, () -> StacService.window(DAY, DAY.plusDays(366), null));
    assertThrows(ApiException.class, () -> StacService.window(DAY, DAY.minusDays(1), null));
    assertThrows(ApiException.class, () -> StacService.window(DAY, DAY, 101));
    reply =
        p ->
            page(
                FEATURE
                    + ","
                    + FEATURE.replace("\"a\"", "\"b\"").replace("25T15", "26T15")
                    + ","
                    + FEATURE.replace("\"a\"", "\"c\"").replace("cover\":0", "cover\":1"),
                "");
    assertEquals(1, fetch().items().size());
  }

  @Test
  void relativeNextMergesPostAndDeduplicates() {
    reply =
        p ->
            p.contains("?")
                ? page(FEATURE + "," + FEATURE.replace("\"a\"", "\"b\""), "")
                : page(
                    FEATURE,
                    """
      {"rel":"next","href":"?cursor=1","method":"POST","merge":true,"body":{"token":"x"}}
      """);
    var result = fetch();
    assertEquals("COMPLETE", result.status());
    assertEquals(2, result.items().size());
    assertEquals("POST /search?cursor=1 {\"limit\":100,\"token\":\"x\"}", requests.get(1));
  }

  @Test
  void partialAndFailures() {
    String next = "{\"rel\":\"next\",\"href\":\"?cursor=1\"}";
    reply = p -> page(FEATURE, next);
    assertEquals("CURSOR", fetch().reason());
    reply = p -> p.contains("?") ? "429" : page(FEATURE, next);
    var result = fetch();
    assertEquals("PARTIAL", result.status());
    assertEquals("HTTP_429", result.reason());
    reply = p -> "403";
    assertEquals("HTTP_403", fetch().reason());
    reply = p -> page("", next.replace("?cursor=1", "https://example.invalid/"));
    assertEquals("INVALID", fetch().reason());
    reply = p -> page("", next.replace("cursor=1", "cursor=" + requests.size()));
    assertEquals("LIMIT", fetch().reason());
  }

  @Test
  void timeoutWithoutRetry() {
    reply =
        p -> {
          try {
            Thread.sleep(12500);
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
          }
          return "403";
        };
    assertEquals("TIMEOUT", fetch().reason());
    assertEquals(1, requests.size());
  }

  @Test
  void isolatedCacheAndMountainScope() throws Exception {
    String url = System.getenv("RIDGELENS_TEST_PG_URL");
    assumeTrue(url != null);
    assertTrue(url.matches("jdbc:postgresql://[^/?]+/ridgelens_test"));
    String schema = "stac_test_" + UUID.randomUUID().toString().replace("-", "");
    String password = System.getenv("RIDGELENS_TEST_PG_PASSWORD");
    var db =
        new JdbcTemplate(
            new DriverManagerDataSource(
                url + "?currentSchema=" + schema + ",public", "ridgelens_test", password));
    try {
      Flyway.configure().dataSource(db.getDataSource()).schemas(schema).load().migrate();
      db.update(
          "INSERT INTO mountains(id,name,longitude,latitude,analysis_area) VALUES ('stac-one','one',127,37,ST_Multi(ST_MakeEnvelope(126,36,127,37,4326))),('stac-two','two',129,39,ST_Multi(ST_MakeEnvelope(129,39,130,40,4326)))");
      var stac = service(db);
      reply = p -> page(FEATURE, "");
      for (String mountain : List.of("stac-one", "stac-one", "stac-two"))
        stac.collect(mountain, DAY, DAY, null);
      assertEquals(1, ((Map<?, ?>) stac.cached("stac-one", DAY, DAY, 10, 0, 0)).get("total"));
      assertEquals(0, ((Map<?, ?>) stac.cached("stac-two", DAY, DAY, 10, 0, null)).get("total"));
      assertEquals(3, requests.size());
      var rasters = new RasterRepository(db);
      var asset = UUID.randomUUID();
      var key =
          HexFormat.of()
              .formatHex(
                  java.security.MessageDigest.getInstance("SHA-256")
                      .digest(
                          "[\"earth-search\",\"sentinel-2-l2a\",\"a\"]"
                              .getBytes(StandardCharsets.UTF_8)));
      db.update(
          """
        INSERT INTO raster_assets(asset_id,dataset_key,version,tile_key,observed_on,source_crs,
          pixel_size_x,pixel_size_y,footprint,storage_key,sha256,quality_status)
        VALUES (?,'NDVI','sentinel2-ndvi-v1-test',?,?,'EPSG:4326',1,1,
          ST_MakeEnvelope(126,36,127,37,4326),'fixture',repeat('a',64),'APPLIED')
        """,
          asset,
          key,
          DAY);
      rasters.link("stac-one", asset, "spring", 2025);
      rasters.link("stac-two", asset, "spring", 2025);
      assertEquals("a", rasters.monitoringSources("stac-one").get(0).itemId());
      assertNull(rasters.monitoringSources("stac-two").get(0).itemId());
    } finally {
      db.execute("DROP SCHEMA " + schema + " CASCADE");
    }
  }
}
