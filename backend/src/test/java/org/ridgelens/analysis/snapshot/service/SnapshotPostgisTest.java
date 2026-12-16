package org.ridgelens.analysis.snapshot.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotRequest;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.SnapshotInput;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.repository.MountainRepository;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.route.RouteService;
import org.ridgelens.route.RouteService.Draft;
import org.ridgelens.route.RouteService.Member;
import org.ridgelens.route.RouteService.Review;
import org.ridgelens.weather.repository.WeatherRepository;
import org.ridgelens.weather.service.WeatherService;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionException;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

class SnapshotPostgisTest {
  private static final LocalDate DATE = LocalDate.parse("2025-01-15");
  private static final OffsetDateTime NOW = OffsetDateTime.parse("2025-01-15T12:00:00Z");
  private static final String SCHEMA =
      "snapshot_test_" + UUID.randomUUID().toString().replace("-", "");
  private static JdbcTemplate admin;
  private static JdbcTemplate jdbc;
  private static TransactionTemplate tx;
  private static AnalysisSnapshotRepository repository;
  private static AnalysisSnapshotService service;
  private static AnalysisSnapshotRankingService rankings;

  @BeforeAll
  static void setup() {
    String url = System.getenv("RIDGELENS_TEST_PG_URL");
    assumeTrue(url != null, "Set RIDGELENS_TEST_PG_URL to run PostGIS integration tests");
    assertTrue(url.matches("jdbc:postgresql://[^/?]+/ridgelens_test"));
    var source =
        new DriverManagerDataSource(
            url, "ridgelens_test", System.getenv("RIDGELENS_TEST_PG_PASSWORD"));
    admin = new JdbcTemplate(source);
    assertEquals("ridgelens_test", admin.queryForObject("SELECT current_database()", String.class));
    jdbc =
        new JdbcTemplate(
            new DriverManagerDataSource(
                url + "?currentSchema=" + SCHEMA + ",public",
                source.getUsername(),
                source.getPassword()));
    Flyway.configure().dataSource(jdbc.getDataSource()).schemas(SCHEMA).load().migrate();
    var manager = new DataSourceTransactionManager(jdbc.getDataSource());
    tx = new TransactionTemplate(manager);
    var json = JsonMapper.builder().build();
    repository = new AnalysisSnapshotRepository(jdbc, json);
    rankings = new AnalysisSnapshotRankingService(repository, json);
    var mountains = new MountainService(new MountainRepository(jdbc));
    service =
        new AnalysisSnapshotService(
            repository,
            rankings,
            mountains,
            null,
            new WeatherService(
                new WeatherRepository(jdbc),
                mountains,
                Clock.fixed(NOW.toInstant(), ZoneOffset.UTC)),
            json,
            Clock.fixed(NOW.toInstant(), ZoneOffset.UTC),
            manager);
  }

  @AfterAll
  static void cleanup() {
    if (admin != null) admin.execute("DROP SCHEMA IF EXISTS " + SCHEMA + " CASCADE");
  }

  @Test
  void createsAndReusesSnapshotAndRejectsAllSegmentMutations() {
    String mountain = mountain();
    long member = trail(mountain, 1);
    var request = request();
    var first = service.create(mountain, request);
    assertEquals(1, first.summary().totalSegments());
    assertEquals(first.snapshotId(), service.create(mountain, request).snapshotId());
    long extra = trail(mountain, 2);
    UUID id = first.snapshotId();
    assertThrows(DataAccessException.class, () -> addSegment(id, extra));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE mountain_analysis_segments SET length_m=1 WHERE snapshot_id=? AND segment_id=?",
                id,
                member));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "DELETE FROM mountain_analysis_segments WHERE snapshot_id=? AND segment_id=?",
                id,
                member));
  }

  @Test
  void concurrentIdenticalCreationReturnsSameId() throws Exception {
    String mountain = mountain();
    trail(mountain, 1);
    var start = new CountDownLatch(1);
    var executor = Executors.newFixedThreadPool(2);
    try {
      var first =
          executor.submit(
              () -> {
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return service.create(mountain, request()).snapshotId();
              });
      var second =
          executor.submit(
              () -> {
                assertTrue(start.await(10, TimeUnit.SECONDS));
                return service.create(mountain, request()).snapshotId();
              });
      start.countDown();
      assertEquals(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS));
      assertEquals(
          1,
          jdbc.queryForObject(
              "SELECT count(*) FROM mountain_analysis_snapshots WHERE mountain_id=?",
              Integer.class,
              mountain));
    } finally {
      executor.shutdownNow();
    }
  }

  @Test
  void failedSealRollsBackParentAndSegments() {
    String mountain = mountain();
    trail(mountain, 1);
    assertThrows(DataAccessException.class, () -> store(mountain, 2, null));
    assertNoSnapshots(mountain);
  }

  @Test
  void unsealedSnapshotCannotAggregateOrCommit() {
    String mountain = mountain();
    UUID id = UUID.randomUUID();
    assertThrows(
        DataAccessException.class,
        () ->
            tx.executeWithoutResult(
                status -> {
                  insertOpenSnapshot(mountain, id);
                  assertNull(repository.get(id));
                  repository.createMetricSet(id);
                }));
    assertThrows(
        TransactionException.class,
        () -> tx.executeWithoutResult(status -> insertOpenSnapshot(mountain, id)));
    assertNoSnapshots(mountain);
  }

  @Test
  void aggregatesEverySegmentAndPreservesReadyValues() {
    String mountain = mountain();
    long first = trail(mountain, 1), second = trail(mountain, 3), missing = trail(mountain, 2);
    UUID asset = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO raster_assets(asset_id,dataset_key,version,tile_key,observed_on,source_crs,
            pixel_size_x,pixel_size_y,footprint,storage_key,sha256,quality_status)
        VALUES(?,'NDVI',?,'fixture',?,'EPSG:4326',1,1,ST_MakeEnvelope(126,36,128,38,4326),?,repeat('a',64),'APPLIED')
        """,
        asset,
        asset.toString(),
        DATE,
        asset.toString());
    ndvi(asset, first, 0.2);
    ndvi(asset, second, 0.6);
    UUID id = store(mountain, 3, asset);
    UUID set = aggregate(id);
    assertEquals(3, repository.storedMetricCount(id));
    assertEquals("READY", service.summary(id).get("aggregationStatus"));
    assertEquals(
        0.5,
        (Double) ((Map<?, ?>) service.summary(id).get("ndvi")).get("lengthWeightedMean"),
        0.000001);
    assertTrue(repository.storedMetric(id, missing).path("mean_ndvi").isNull());
    assertNull(((Map<?, ?>) service.summary(id).get("sunlight")).get("lengthWeightedMeanMinutes"));
    jdbc.update("UPDATE segment_ndvi_stats SET mean_ndvi=0 WHERE asset_id=?", asset);
    assertEquals(set, aggregate(id));
    assertEquals(0.2, repository.storedMetric(id, first).path("mean_ndvi").asDouble());

    long extra = trail(mountain, 4);
    UUID building = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO mountain_analysis_metric_sets(id,snapshot_id,aggregation_version,status)
        VALUES(?,?,'fixture','BUILDING')
        """,
        building,
        id);
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                """
        INSERT INTO mountain_analysis_metric_segments VALUES(?,?,?,1,'{}')
        """,
                building,
                id,
                extra));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE mountain_analysis_metric_sets SET status='READY' WHERE id=?", building));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE mountain_analysis_metric_segments SET metrics='{}' WHERE metric_set_id=?",
                set));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "DELETE FROM mountain_analysis_metric_segments WHERE metric_set_id=?", set));
    assertThrows(
        DataAccessException.class,
        () -> jdbc.update("DELETE FROM mountain_analysis_metric_sets WHERE id=?", set));
  }

  @Test
  void rankingUsesVerifiedValuesAndWholePopulationAcrossPages() {
    String mountain = mountain();
    List<Long> ids =
        List.of(
            trail(mountain, 1),
            trail(mountain, 2),
            trail(mountain, 3),
            trail(mountain, 4),
            trail(mountain, 5));
    UUID id = store(mountain, 5, null);
    UUID set = UUID.randomUUID();
    tx.executeWithoutResult(
        status -> {
          jdbc.update(
              "INSERT INTO mountain_analysis_metric_sets(id,snapshot_id,aggregation_version,status) VALUES(?,?,'r04-metrics-v1','BUILDING')",
              set,
              id);
          for (int i = 0; i < ids.size(); i++) {
            jdbc.update(
                """
            INSERT INTO mountain_analysis_metric_segments VALUES(?,?,?,1,jsonb_build_object(
                'segment_id',?::text,'length_m',1,'mean_status','verified',
                'quality_mask_status',?::text,'mean_ndvi',?::double precision,
                'mean_sun_minutes',30,'window_minutes',60))
            """,
                set,
                id,
                ids.get(i),
                ids.get(i),
                i == 3 ? "unknown" : "verified",
                List.of(0.7, 0.7, 0.4, 0.9, 1.1).get(i));
          }
          jdbc.update("UPDATE mountain_analysis_metric_sets SET status='READY' WHERE id=?", set);
        });
    var first = rankings.rankings(id, "VEGETATION_ROUTE", 2, 0);
    var second = rankings.rankings(id, "VEGETATION_ROUTE", 2, 2);
    assertEquals("READY", first.get("status"));
    assertEquals(3, first.get("eligibleCount"));
    assertEquals(5, second.get("totalCount"));
    assertEquals(
        Map.of("QA_NOT_VERIFIED", 1, "NDVI_VALUE_INVALID_OR_MISSING", 1),
        first.get("exclusionReasons"));
    assertEquals(List.of(1, 1), ranks(first));
    assertEquals(List.of(3), ranks(second));
    assertEquals("BLOCKED", rankings.rankings(id, "SNOW_INSPECTION", 10, 0).get("status"));
    assertEquals("REFERENCE_ONLY", rankings.rankings(id, "LOW_SOLAR_ROUTE", 10, 0).get("status"));
  }

  private static List<?> ranks(Map<String, Object> page) {
    return ((List<?>) page.get("items"))
        .stream().map(item -> ((Map<?, ?>) item).get("rank")).toList();
  }

  @Test
  void upgradesV16OnlyAfterMatchingReadySegmentIds() {
    String legacySchema = SCHEMA + "_v16";
    var source = (DriverManagerDataSource) admin.getDataSource();
    var legacy =
        new DriverManagerDataSource(
            source.getUrl() + "?currentSchema=" + legacySchema + ",public",
            source.getUsername(),
            source.getPassword());
    var migration = Flyway.configure().dataSource(legacy).schemas(legacySchema);
    migration.target("16").load().migrate();
    var db = new JdbcTemplate(legacy);
    UUID id = UUID.randomUUID();
    UUID set = UUID.randomUUID();
    try {
      long segment =
          db.queryForObject(
              """
          INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
          VALUES('gwanaksan','fixture','v1','fixture','1',ST_GeomFromText('LINESTRING(127 37,127.001 37)',4326))
          RETURNING id
          """,
              Long.class);
      db.update(
          """
          INSERT INTO mountain_analysis_snapshots(id,mountain_id,reference_date,as_of,season,
              target_season_year,context_hash,trail_version_ref,source_refs,status,created_at)
          VALUES(?,'gwanaksan',?,?,'winter',2025,repeat('a',64),repeat('b',64),
              '{"trails":{"segmentCount":1}}','PARTIAL',?)
          """,
          id,
          DATE,
          NOW,
          NOW);
      db.update(
          """
          INSERT INTO mountain_analysis_segments(snapshot_id,segment_id,length_m,geometry_signature)
          VALUES(?,?,1,repeat('a',32))
          """,
          id,
          segment);
      db.update(
          """
          INSERT INTO mountain_analysis_metric_sets(id,snapshot_id,aggregation_version,status)
          VALUES(?,?,'fixture-bad','READY')
          """,
          set,
          id);
      var latest = migration.target("latest").load();
      FlywayException failure = assertThrows(FlywayException.class, latest::migrate);
      assertTrue(failure.getMessage().contains(set.toString()));
      assertEquals(
          0,
          db.queryForObject(
              """
          SELECT count(*) FROM information_schema.columns WHERE table_schema=?
          AND table_name='mountain_analysis_snapshots' AND column_name='segments_sealed'
          """,
              Integer.class,
              legacySchema));
      assertEquals(
          "READY",
          db.queryForObject(
              "SELECT status FROM mountain_analysis_metric_sets WHERE id=?", String.class, set));

      // Roll back the synthetic inconsistency by using a separate valid metric set fixture.
      db.execute(
          "ALTER TABLE mountain_analysis_metric_sets DISABLE TRIGGER mountain_analysis_metric_sets_immutable");
      db.update("UPDATE mountain_analysis_metric_sets SET status='BUILDING' WHERE id=?", set);
      db.execute(
          "ALTER TABLE mountain_analysis_metric_sets ENABLE TRIGGER mountain_analysis_metric_sets_immutable");
      db.update(
          "INSERT INTO mountain_analysis_metric_segments VALUES(?,?,?,1,'{}')", set, id, segment);
      db.update("UPDATE mountain_analysis_metric_sets SET status='READY' WHERE id=?", set);
      migration.target("17").load().migrate();
      migration.target("18").load().migrate();
      UUID group =
          db.queryForObject(
              """
          INSERT INTO trail_route_groups(mountain_id,topology_version,start_node,end_node,access_condition,label)
          SELECT mountain_id,'legacy',ST_AsHEXEWKB(ST_StartPoint(geom)),ST_AsHEXEWKB(ST_EndPoint(geom)),
                 'fixture','fixture' FROM trail_segments WHERE id=? RETURNING id
          """,
              UUID.class,
              segment);
      UUID route =
          db.queryForObject(
              """
          INSERT INTO trail_routes(group_id,name,route_version,source_refs,status,created_by,reviewed_by,reviewed_at)
          VALUES(?,'fixture',1,'fixture','VERIFIED','admin','admin',?) RETURNING id
          """,
              UUID.class,
              group,
              NOW);
      db.update(
          """
          INSERT INTO trail_route_segments
          SELECT ?,1,id,'FORWARD',source_version,geom,length_m FROM trail_segments WHERE id=?
          """,
          route,
          segment);
      String memberBefore =
          db.queryForObject(
              "SELECT to_jsonb(s)::text FROM trail_route_segments s WHERE route_id=?",
              String.class,
              route);
      migration.target("19").load().migrate();
      latest.migrate();
      latest.validate();
      assertEquals(
          7,
          db.queryForObject(
              """
              SELECT count(*) FROM pg_trigger t
              JOIN pg_class c ON c.oid=t.tgrelid
              JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE NOT t.tgisinternal AND tgname LIKE '%no_truncate' AND n.nspname=?
              """,
              Integer.class, legacySchema));
      assertEquals(
          memberBefore,
          db.queryForObject(
              "SELECT to_jsonb(s)::text FROM trail_route_segments s WHERE route_id=?",
              String.class,
              route));
      assertThrows(
          DataAccessException.class,
          () ->
              db.update(
                  "UPDATE trail_route_segments SET length_m=length_m+1 WHERE route_id=?", route));
      assertTrue(
          db.queryForObject(
              "SELECT segments_sealed FROM mountain_analysis_snapshots WHERE id=?",
              Boolean.class,
              id));
      assertEquals(
          segment,
          db.queryForObject(
              "SELECT segment_id FROM mountain_analysis_metric_segments WHERE metric_set_id=?",
              Long.class,
              set));
    } finally {
      admin.execute("DROP SCHEMA " + legacySchema + " CASCADE");
    }
  }

  @Test
  void rejectsTruncateCascadeAndMultiTableTruncateOfSnapshotAndRouteData() {
    var statements =
        List.of(
            "TRUNCATE mountain_analysis_metric_segments",
            "TRUNCATE mountain_analysis_snapshots CASCADE",
            "TRUNCATE mountain_analysis_snapshots, mountain_analysis_metric_sets",
            "TRUNCATE trail_route_groups, trail_routes, trail_route_segments");
    for (String statement : statements) {
      assertThrows(
          DataAccessException.class,
          () -> tx.executeWithoutResult(status -> jdbc.execute(statement)),
          statement);
    }
  }

  @Test
  void rejectsSameDirectedPathWhenItIsSplitAcrossDifferentSegments() throws Exception {
    String mountain = "gwanaksan";
    var routes = new RouteService(jdbc, JsonMapper.builder().build());
    jdbc.update(
        """
        INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
        VALUES (?, 'route-equivalence', 'v1', 'fixture', 'a', ST_GeomFromText('LINESTRING(127 37,127.001 37)',4326)),
               (?, 'route-equivalence', 'v1', 'fixture', 'b', ST_GeomFromText('LINESTRING(127.001 37,127.002 37)',4326)),
               (?, 'route-equivalence', 'v1', 'fixture', 'branch', ST_GeomFromText('LINESTRING(127.001 37,127.0015 37.001,127.002 37)',4326)),
               (?, 'route-equivalence', 'v1', 'fixture', 'whole', ST_GeomFromText('LINESTRING(127 37,127.0005 37,127.002 37)',4326))
        """,
        mountain,
        mountain,
        mountain,
        mountain);
    var network = routes.list(mountain);
    var aId =
        jdbc.queryForObject(
            "SELECT id::text FROM trail_segments WHERE mountain_id=? AND source_id='a'",
            String.class,
            mountain);
    var bId =
        jdbc.queryForObject(
            "SELECT id::text FROM trail_segments WHERE mountain_id=? AND source_id='b'",
            String.class,
            mountain);
    var startNode =
        network.endpoints().stream()
            .filter(n -> n.segmentId().equals(aId))
            .findFirst()
            .orElseThrow()
            .startNode();
    var endNode =
        network.endpoints().stream()
            .filter(n -> n.segmentId().equals(bId))
            .findFirst()
            .orElseThrow()
            .endNode();
    var pieces =
        jdbc.query(
            """
            SELECT id::text FROM trail_segments WHERE mountain_id=? AND source_dataset='route-equivalence'
            ORDER BY CASE source_id WHEN 'a' THEN 1 WHEN 'b' THEN 2 WHEN 'whole' THEN 3 ELSE 4 END
            """,
            (rs, row) -> rs.getString(1),
            mountain);
    String a = pieces.get(0);
    String b = pieces.get(1);
    String whole = pieces.get(2);
    UUID first =
        tx.execute(
            s ->
                routes.register(
                    mountain,
                    new Draft(
                        network.topologyVersion(),
                        null,
                        "first",
                        "open",
                        startNode,
                        endNode,
                        "route-equivalence",
                        1,
                        "fixture",
                        List.of(new Member(1, a, "FORWARD"), new Member(2, b, "FORWARD"))),
                    "admin"));
    UUID group =
        jdbc.queryForObject("SELECT group_id FROM trail_routes WHERE id=?", UUID.class, first);
    UUID split =
        tx.execute(
            s ->
                routes.register(
                    mountain,
                    new Draft(
                        network.topologyVersion(),
                        group,
                        null,
                        "open",
                        startNode,
                        endNode,
                        "split",
                        1,
                        "fixture",
                        List.of(new Member(1, whole, "FORWARD"))),
                    "admin"));

    assertTrue(
        jdbc.queryForObject("SELECT trail_route_paths_equal(?,?)", Boolean.class, first, split));
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    var pool = Executors.newFixedThreadPool(2);
    try {
      var review = new Review(network.topologyVersion(), true, true);
      var results =
          List.of(first, split).stream()
              .map(
                  id ->
                      pool.submit(
                          () -> {
                            ready.countDown();
                            if (!start.await(5, TimeUnit.SECONDS)) return false;
                            try {
                              tx.executeWithoutResult(
                                  s -> routes.verify(mountain, id, review, "admin"));
                              return true;
                            } catch (ApiException | DataAccessException e) {
                              return false;
                            }
                          }))
              .toList();
      assertTrue(ready.await(5, TimeUnit.SECONDS));
      start.countDown();
      long verified = 0;
      for (var result : results) if (result.get(10, TimeUnit.SECONDS)) verified++;
      assertEquals(1, verified);
    } finally {
      pool.shutdownNow();
    }
    assertEquals(
        1,
        jdbc.queryForObject(
            "SELECT count(*) FROM trail_routes WHERE id IN (?,?) AND status='VERIFIED'",
            Integer.class,
            first,
            split));
    assertEquals(
        1,
        jdbc.queryForObject(
            "SELECT count(*) FROM trail_routes WHERE id IN (?,?) AND status='DRAFT'",
            Integer.class,
            first,
            split));
    UUID direct =
        tx.execute(
            s ->
                routes.register(
                    mountain,
                    new Draft(
                        network.topologyVersion(),
                        group,
                        null,
                        "open",
                        startNode,
                        endNode,
                        "direct-sql",
                        1,
                        "fixture",
                        List.of(new Member(1, whole, "FORWARD"))),
                    "admin"));
    assertThrows(
        DataAccessException.class,
        () ->
            tx.executeWithoutResult(
                s ->
                    jdbc.update(
                        "UPDATE trail_routes SET status='VERIFIED',reviewed_by='admin',reviewed_at=now() WHERE id=?",
                        direct)));
    assertEquals(
        "DRAFT",
        jdbc.queryForObject("SELECT status FROM trail_routes WHERE id=?", String.class, direct));

    UUID partial =
        tx.execute(
            s ->
                routes.register(
                    mountain,
                    new Draft(
                        network.topologyVersion(),
                        group,
                        null,
                        "open",
                        startNode,
                        endNode,
                        "partial",
                        1,
                        "fixture",
                        List.of(
                            new Member(1, a, "FORWARD"), new Member(2, pieces.get(3), "FORWARD"))),
                    "admin"));
    assertFalse(
        jdbc.queryForObject("SELECT trail_route_paths_equal(?,?)", Boolean.class, first, partial));
    tx.executeWithoutResult(
        s ->
            routes.verify(
                mountain, partial, new Review(network.topologyVersion(), true, false), "admin"));

    UUID reverseGroupRoute =
        tx.execute(
            s ->
                routes.register(
                    mountain,
                    new Draft(
                        network.topologyVersion(),
                        null,
                        "reverse-group",
                        "open",
                        endNode,
                        startNode,
                        "reverse",
                        1,
                        "fixture",
                        List.of(new Member(1, b, "REVERSE"), new Member(2, a, "REVERSE"))),
                    "admin"));
    assertFalse(
        jdbc.queryForObject(
            "SELECT trail_route_paths_equal(?,?)", Boolean.class, first, reverseGroupRoute));
    tx.executeWithoutResult(
        s ->
            routes.verify(
                mountain,
                reverseGroupRoute,
                new Review(network.topologyVersion(), true, false),
                "admin"));
    assertEquals(
        1,
        jdbc.queryForObject(
            "SELECT count(*) FROM trail_routes WHERE id=? AND group_id<>? AND status='VERIFIED'",
            Integer.class,
            reverseGroupRoute,
            group));
  }

  private static AnalysisSnapshotRequest request() {
    return new AnalysisSnapshotRequest(DATE, null, null, null, null, NOW.minusHours(1), null);
  }

  @Test
  void routeReviewRequiresExactOrderedWholeSegments() {
    var routes = new RouteService(jdbc, JsonMapper.builder().build());
    String m = mountain();
    assertTrue(routes.list(m).groups().isEmpty());
    for (int[] edge : new int[][] {{0, 100}, {100, 300}, {300, 350}, {101, 300}, {0, 300}}) {
      jdbc.update(
          """
        INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
        SELECT ?,'fixture','v1','fixture',?,ST_MakeLine(
        ST_Project(p,?,0)::geometry,ST_Project(p,?,0)::geometry)
        FROM (SELECT ST_SetSRID(ST_Point(127,37),4326)::geography p) origin
        """,
          m,
          UUID.randomUUID().toString(),
          edge[0],
          edge[1]);
    }
    jdbc.update(
        """
        UPDATE trail_segments SET geom=ST_AddPoint(geom,ST_SetSRID(ST_Point(127.001,37.001),4326),1)
        WHERE id=(SELECT max(id) FROM trail_segments WHERE mountain_id=?)
        """,
        m);
    var network = routes.list(m);
    var v = network.topologyVersion();
    var e = network.endpoints();
    String a = e.get(0).startNode(), b = e.get(0).endNode(), c = e.get(1).endNode();
    var ab = new Member(1, e.get(0).segmentId(), "FORWARD");
    var bc = new Member(2, e.get(1).segmentId(), "FORWARD");
    var dc = new Member(3, e.get(2).segmentId(), "REVERSE");
    var ba = new Member(1, ab.segmentId(), "REVERSE");
    for (var path :
        List.of(
            List.of(ab, bc, dc),
            List.of(ab, new Member(2, e.get(3).segmentId(), "FORWARD")),
            List.of(ab, new Member(3, bc.segmentId(), "FORWARD")),
            List.of(ab, ab),
            List.of(ba, bc),
            List.of(ab, new Member(2, Long.toString(trail(mountain(), 1)), "FORWARD")))) {
      var bad = new Draft(v, null, "fixture", "open", a, c, "test", 1, "fixture", path);
      assertThrows(ApiException.class, () -> tx.execute(s -> routes.register(m, bad, "admin")));
    }
    assertTrue(routes.list(m).groups().isEmpty());
    var draft = new Draft(v, null, "fixture", "open", a, c, "test", 1, "fixture", List.of(ab, bc));
    var id = tx.execute(s -> routes.register(m, draft, "admin"));
    var group = routes.list(m).groups().get(0);
    assertEquals("NO_VERIFIED_ROUTES", group.path("comparisonStatus").asString());
    assertEquals(300, group.at("/routes/0/lengthM").asDouble(), 1e-6);
    var gid = UUID.fromString(group.path("groupId").asString());
    assertThrows(
        ApiException.class,
        () ->
            tx.execute(
                s ->
                    routes.register(
                        m,
                        new Draft(v, gid, null, "open", b, a, "other", 1, "fixture", List.of(ba)),
                        "admin")));
    assertThrows(
        ApiException.class,
        () ->
            tx.executeWithoutResult(
                s -> routes.verify(m, id, new Review(v, false, true), "admin")));
    tx.executeWithoutResult(s -> routes.verify(m, id, new Review(v, true, true), "admin"));
    assertEquals(
        "INSUFFICIENT_ROUTES", routes.list(m).groups().get(0).path("comparisonStatus").asString());
    var direct =
        new Draft(
            v,
            gid,
            null,
            "open",
            a,
            c,
            "direct",
            1,
            "fixture",
            List.of(new Member(1, e.get(4).segmentId(), "FORWARD")));
    var other = tx.execute(s -> routes.register(m, direct, "admin"));
    var review = new Review(v, true, false);
    tx.executeWithoutResult(s -> routes.verify(m, other, review, "admin"));
    assertEquals("COMPARABLE", routes.list(m).groups().get(0).path("comparisonStatus").asString());
    var duplicate = new Draft(v, gid, null, "open", a, c, "copy", 1, "fixture", direct.members());
    var copy = tx.execute(s -> routes.register(m, duplicate, "admin"));
    assertThrows(
        ApiException.class,
        () -> tx.executeWithoutResult(s -> routes.verify(m, copy, review, "admin")));
    var revised = new Draft(v, gid, null, "open", a, c, "direct", 2, "fixture", direct.members());
    var next = tx.execute(s -> routes.register(m, revised, "admin"));
    tx.executeWithoutResult(s -> routes.verify(m, next, review, "admin"));
    var updated = routes.list(m).groups().get(0);
    assertEquals("RETIRED", updated.at("/routes/1/status").asString());
    assertEquals("VERIFIED", updated.at("/routes/2/status").asString());
    var reverse = new Draft(v, null, "reverse", "open", b, a, "reverse", 1, "fixture", List.of(ba));
    tx.execute(s -> routes.register(m, reverse, "admin"));
    trail(m, 2);
    assertThrows(ApiException.class, () -> tx.execute(s -> routes.register(m, draft, "admin")));
    for (var stale : routes.list(m).groups()) {
      assertEquals("STALE", stale.at("/routes/0/status").asString());
      assertEquals("NO_VERIFIED_ROUTES", stale.path("comparisonStatus").asString());
      assertFalse(stale.path("isDefault").asBoolean());
    }
  }

  @Test
  void databaseFreezesReviewedRoutesAndTheirComparisonContext() throws Exception {
    var routes = new RouteService(jdbc, JsonMapper.builder().build());
    String m = mountain();
    trail(m, 1);
    trail(m, 2);
    var catalog = routes.list(m);
    var e = catalog.endpoints().get(0);
    var spare = catalog.endpoints().get(1);
    var version = catalog.topologyVersion();
    var member = new Member(1, e.segmentId(), "FORWARD");
    var draft =
        new Draft(
            version,
            null,
            "fixture",
            "open",
            e.startNode(),
            e.endNode(),
            "fixture",
            1,
            "fixture",
            List.of(member));
    var id = tx.execute(s -> routes.register(m, draft, "admin"));
    var group = UUID.fromString(routes.list(m).groups().get(0).path("groupId").asString());
    String addMember =
        """
        INSERT INTO trail_route_segments SELECT ?,?,id,'FORWARD',source_version,geom,length_m
        FROM trail_segments WHERE id::text=?
        """;
    assertEquals(1, jdbc.update("UPDATE trail_route_segments SET seq=2 WHERE route_id=?", id));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                """
        UPDATE trail_routes SET status='VERIFIED',reviewed_by='admin',reviewed_at=now() WHERE id=?
        """,
                id));
    assertEquals(1, jdbc.update("DELETE FROM trail_route_segments WHERE route_id=?", id));
    assertEquals(1, jdbc.update(addMember, id, 1, e.segmentId()));
    var repeatable =
        new TransactionTemplate(new DataSourceTransactionManager(jdbc.getDataSource()));
    repeatable.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    var snapshotRead = new CountDownLatch(1);
    var draftEdited = new CountDownLatch(1);
    var executor = Executors.newSingleThreadExecutor();
    try {
      var concurrentReview =
          executor.submit(
              () ->
                  assertThrows(
                      ApiException.class,
                      () ->
                          repeatable.executeWithoutResult(
                              s -> {
                                routes.list(m);
                                snapshotRead.countDown();
                                try {
                                  assertTrue(draftEdited.await(10, TimeUnit.SECONDS));
                                } catch (InterruptedException ex) {
                                  Thread.currentThread().interrupt();
                                  throw new AssertionError(ex);
                                }
                                routes.verify(m, id, new Review(version, true, true), "admin");
                              })));
      assertTrue(snapshotRead.await(10, TimeUnit.SECONDS));
      assertEquals(1, jdbc.update("UPDATE trail_route_segments SET seq=2 WHERE route_id=?", id));
      draftEdited.countDown();
      assertEquals(409, concurrentReview.get(20, TimeUnit.SECONDS).getStatusCode().value());
    } finally {
      draftEdited.countDown();
      executor.shutdownNow();
    }
    assertFalse(routes.list(m).groups().get(0).path("isDefault").asBoolean());
    assertEquals(
        "DRAFT",
        jdbc.queryForObject("SELECT status FROM trail_routes WHERE id=?", String.class, id));
    assertEquals(1, jdbc.update("UPDATE trail_route_segments SET seq=1 WHERE route_id=?", id));
    tx.executeWithoutResult(s -> routes.verify(m, id, new Review(version, true, true), "admin"));
    var next =
        tx.execute(
            s ->
                routes.register(
                    m,
                    new Draft(
                        version,
                        group,
                        null,
                        "open",
                        e.startNode(),
                        e.endNode(),
                        "fixture",
                        2,
                        "fixture",
                        List.of(member)),
                    "admin"));
    assertThrows(DataAccessException.class, () -> jdbc.update(addMember, id, 2, spare.segmentId()));
    assertThrows(
        DataAccessException.class,
        () -> jdbc.update("UPDATE trail_route_segments SET route_id=? WHERE route_id=?", next, id));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE trail_route_segments SET route_id=?,seq=2 WHERE route_id=?", id, next));
    for (String sql :
        List.of(
            "UPDATE trail_route_segments SET length_m=length_m+1 WHERE route_id=?",
            "UPDATE trail_route_segments SET seq=2 WHERE route_id=?",
            "UPDATE trail_route_segments SET direction='REVERSE' WHERE route_id=?",
            "UPDATE trail_route_segments SET source_version='v2' WHERE route_id=?",
            "UPDATE trail_route_segments SET geom=ST_Reverse(geom) WHERE route_id=?",
            "DELETE FROM trail_route_segments WHERE route_id=?",
            "UPDATE trail_routes SET status='DRAFT' WHERE id=?",
            "UPDATE trail_routes SET route_version=3 WHERE id=?",
            "UPDATE trail_routes SET source_refs='changed' WHERE id=?",
            "UPDATE trail_routes SET status='RETIRED',name='changed' WHERE id=?",
            "DELETE FROM trail_routes WHERE id=?")) {
      var failure = assertThrows(DataAccessException.class, () -> jdbc.update(sql, id), sql);
      assertTrue(failure.getMostSpecificCause().getMessage().contains("route"), sql);
    }
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE trail_route_groups SET access_condition='changed' WHERE id=?", group));
    assertThrows(
        DataAccessException.class,
        () ->
            jdbc.update(
                "UPDATE trail_route_groups SET topology_version='changed' WHERE id=?", group));
    assertThrows(DataAccessException.class, () -> jdbc.execute("TRUNCATE trail_route_segments"));
    assertThrows(
        DataAccessException.class,
        () ->
            tx.executeWithoutResult(
                s -> {
                  jdbc.execute("CREATE TEMP TABLE trail_routes(id uuid PRIMARY KEY,status text)");
                  jdbc.update("INSERT INTO pg_temp.trail_routes VALUES(?,'DRAFT')", id);
                  jdbc.update(
                      "UPDATE "
                          + SCHEMA
                          + ".trail_route_segments SET length_m=length_m+1 WHERE route_id=?",
                      id);
                }));
    String members =
        jdbc.queryForObject(
            "SELECT to_jsonb(s)::text FROM trail_route_segments s WHERE route_id=?",
            String.class,
            id);
    tx.executeWithoutResult(s -> routes.verify(m, next, new Review(version, true, false), "admin"));
    assertEquals(
        "RETIRED",
        jdbc.queryForObject("SELECT status FROM trail_routes WHERE id=?", String.class, id));
    assertThrows(
        DataAccessException.class,
        () -> jdbc.update("DELETE FROM trail_route_segments WHERE route_id=?", id));
    assertThrows(
        DataAccessException.class,
        () -> jdbc.update("UPDATE trail_routes SET status='VERIFIED' WHERE id=?", id));
    assertEquals(
        members,
        jdbc.queryForObject(
            "SELECT to_jsonb(s)::text FROM trail_route_segments s WHERE route_id=?",
            String.class,
            id));
  }

  @Test
  void comparesVerifiedRoutesUsingOnlyFrozenNdviAndPublishedSlots() {
    var json = JsonMapper.builder().build();
    var routes = new RouteService(jdbc, json);
    var analysis = new RouteAnalysisService(jdbc, json, repository, routes);
    String m = mountain();
    jdbc.update(
        """
        WITH origin AS (SELECT ST_SetSRID(ST_Point(127,37),4326)::geography p),
        nodes AS (SELECT p::geometry a,ST_Project(p,1000,0)::geometry b,
          ST_Project(p,3000,0)::geometry c,ST_Project(p,1100,0.1)::geometry d FROM origin)
        INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
        SELECT ?,'fixture','v1','fixture',s.name,s.geom FROM nodes
        CROSS JOIN LATERAL (VALUES ('A',ST_MakeLine(a,b)),('B',ST_MakeLine(b,c)),
          ('C',ST_MakeLine(ARRAY[a,d,c]))) s(name,geom) ORDER BY s.name
        """,
        m);
    var network = routes.list(m);
    var a = network.endpoints().get(0);
    var b = network.endpoints().get(1);
    var c = network.endpoints().get(2);
    var topology = network.topologyVersion();
    var first =
        new Draft(
            topology,
            null,
            "fixture",
            "open",
            a.startNode(),
            b.endNode(),
            "A",
            1,
            "fixture",
            List.of(
                new Member(1, a.segmentId(), "FORWARD"), new Member(2, b.segmentId(), "FORWARD")));
    UUID main = tx.execute(s -> routes.register(m, first, "admin"));
    UUID group = UUID.fromString(routes.list(m).groups().get(0).path("groupId").asText());
    UUID alternative =
        tx.execute(
            s ->
                routes.register(
                    m,
                    new Draft(
                        topology,
                        group,
                        null,
                        "open",
                        a.startNode(),
                        b.endNode(),
                        "B",
                        1,
                        "fixture",
                        List.of(new Member(1, c.segmentId(), "FORWARD"))),
                    "admin"));
    tx.executeWithoutResult(s -> routes.verify(m, main, new Review(topology, true, true), "admin"));
    var departure = OffsetDateTime.parse("2025-01-15T09:50:00+09:00");
    var start = departure.withMinute(0);
    var end = start.plusHours(2);
    var params = new RouteAnalysisService.Conditions(null, departure, 3d, null);
    UUID asset = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO raster_assets(asset_id,dataset_key,version,tile_key,observed_on,source_crs,
          pixel_size_x,pixel_size_y,footprint,storage_key,sha256,quality_status)
        VALUES(?,'NDVI',?,'fixture',?,'EPSG:4326',1,1,ST_MakeEnvelope(126,36,128,38,4326),?,repeat('a',64),'APPLIED')
        """,
        asset,
        asset.toString(),
        DATE,
        asset.toString());
    long ai = Long.parseLong(a.segmentId()),
        bi = Long.parseLong(b.segmentId()),
        ci = Long.parseLong(c.segmentId());
    ndvi(asset, ai, .2);
    ndvi(asset, bi, .8);
    ndvi(asset, ci, .4);
    var slots = new java.util.ArrayList<Map<String, Object>>();
    for (int h = 0; h < 2; h++) {
      var from = start.plusHours(h);
      var to = from.plusHours(1);
      slots.add(
          Map.of(
              "from",
              from.toString(),
              "to",
              to.toString(),
              "status",
              "AVAILABLE",
              "analysisId",
              "fixture",
              "terrainVersion",
              "fixture-terrain"));
      jdbc.update("INSERT INTO active_segment_sunlight VALUES(?,?,?,'fixture')", m, from, to);
      jdbc.update(
          """
          INSERT INTO segment_sunlight(analysis_id,segment_id,window_start,window_end,mean_sun_minutes,
                                      coverage,terrain_version,trail_signature)
          SELECT 'fixture',id,?,?,CASE source_id WHEN 'A' THEN CAST(? AS integer)
          WHEN 'B' THEN 30 ELSE 12 END,1,'fixture-terrain',md5(source_version||ST_AsEWKB(geom)::text)
          FROM trail_segments WHERE mountain_id=?
          """,
          from,
          to,
          h == 0 ? 12 : 36,
          m);
    }
    var refs =
        Map.of(
            "trails",
            Map.of("segmentCount", 3),
            "sunlight",
            Map.of("slots", slots),
            "ndvi",
            Map.of("assetId", asset, "algorithmVersion", "fixture", "configHash", "a".repeat(64)));
    var signature = AnalysisSnapshotService.trailVersion(repository.trails(m));
    java.util.function.Function<String, UUID> snapshot =
        version ->
            tx.execute(
                s ->
                    repository.store(
                        new SnapshotInput(
                            m,
                            DATE,
                            NOW,
                            "winter",
                            2025,
                            DATE,
                            start,
                            end,
                            UUID.randomUUID().toString(),
                            version,
                            json.writeValueAsString(refs),
                            "PARTIAL",
                            NOW)));
    UUID id = snapshot.apply(signature);
    assertEquals("INSUFFICIENT_ROUTES", analysis.list(id, params, null, null).status());
    assertNull(analysis.detail(id, params, main, 1).route().ndvi().mean());
    tx.executeWithoutResult(
        s -> routes.verify(m, alternative, new Review(topology, true, false), "admin"));
    aggregate(id);
    var listing = analysis.list(id, params, null, null);
    assertEquals("COMPARABLE", listing.status());
    var frozen =
        new RouteAnalysisService.Conditions(group, departure, 3d, listing.context().contextId());
    var detail = analysis.detail(id, frozen, main, 1);
    var result = detail.route();
    assertEquals(3000, result.distanceM(), 1e-6);
    assertEquals(.6, result.ndvi().mean(), 1e-9);
    assertEquals(1, result.ndvi().validLengthRatio());
    assertEquals(60, result.movementMinutes(), 1e-8);
    assertEquals(28, result.sunlight().exposureMinutes(), 1e-8);
    assertEquals(28d / 60, result.sunlight().exposureRatio(), 1e-9);
    assertEquals("REFERENCE_ONLY", result.sunlight().status());
    assertEquals(b.segmentId(), detail.members().at("/features/1/properties/segmentId").asText());
    assertEquals(
        2, listing.cards().get(RouteAnalysisService.Card.HIGH_SOLAR_ROUTE).eligibleCount());
    assertEquals(
        main,
        listing.cards().get(RouteAnalysisService.Card.HIGH_SOLAR_ROUTE).topCandidate().routeId());
    assertEquals(
        alternative,
        listing.cards().get(RouteAnalysisService.Card.LOW_SOLAR_ROUTE).topCandidate().routeId());
    assertEquals(
        main,
        listing.cards().get(RouteAnalysisService.Card.VEGETATION_ROUTE).topCandidate().routeId());
    assertEquals(
        409,
        assertThrows(ApiException.class, () -> analysis.detail(id, frozen, main, 2))
            .getStatusCode()
            .value());
    assertThrows(
        ApiException.class,
        () ->
            analysis.detail(
                id,
                new RouteAnalysisService.Conditions(
                    group, departure, 4d, listing.context().contextId()),
                main,
                1));
    var noSpeed =
        analysis
            .detail(id, new RouteAnalysisService.Conditions(group, departure, null, null), main, 1)
            .route();
    assertNull(noSpeed.movementMinutes());
    assertNull(noSpeed.sunlight().exposureMinutes());
    assertEquals(.6, noSpeed.ndvi().mean(), 1e-9);
    assertEquals(
        "SNAPSHOT_TRAIL_MISMATCH",
        analysis.list(snapshot.apply("a".repeat(64)), params, null, null).status());

    jdbc.update(
        """
        UPDATE segment_ndvi_stats SET quality_mask_status='unknown',mean_status='unverified'
        WHERE asset_id=? AND segment_id=?
        """,
        asset,
        bi);
    jdbc.update(
        "UPDATE segment_sunlight SET coverage=.5 WHERE segment_id=? AND window_start=?",
        ai,
        start.plusHours(1));
    UUID partial = snapshot.apply(signature);
    aggregate(partial);
    var missing = analysis.detail(partial, params, main, null).route();
    assertEquals(.2, missing.ndvi().mean(), 1e-9);
    assertEquals(1d / 3, missing.ndvi().validLengthRatio(), 1e-9);
    assertEquals(2000, missing.ndvi().unknownQualityLengthM(), 1e-6);
    assertEquals("REFERENCE_ONLY", missing.ndvi().status());
    assertNull(missing.sunlight().exposureMinutes());
    assertEquals(50, missing.sunlight().knownMinutes(), 1e-8);
    assertEquals(10, missing.sunlight().unknownMinutes(), 1e-8);
    assertNull(
        analysis
            .list(partial, params, null, null)
            .cards()
            .get(RouteAnalysisService.Card.VEGETATION_ROUTE)
            .topCandidate());
    assertEquals(
        28, analysis.detail(id, frozen, main, 1).route().sunlight().exposureMinutes(), 1e-8);
    assertEquals(.6, analysis.detail(id, frozen, main, 1).route().ndvi().mean(), 1e-9);

    UUID replacement =
        tx.execute(
            s ->
                routes.register(
                    m,
                    new Draft(
                        topology,
                        group,
                        null,
                        "open",
                        a.startNode(),
                        b.endNode(),
                        "A",
                        2,
                        "fixture",
                        first.members()),
                    "admin"));
    tx.executeWithoutResult(
        s -> routes.verify(m, replacement, new Review(topology, true, false), "admin"));
    assertThrows(ApiException.class, () -> analysis.detail(id, params, main, 1));
    assertThrows(ApiException.class, () -> analysis.list(id, frozen, null, null));
    trail(m, 9);
    var stale =
        analysis.list(
            id, new RouteAnalysisService.Conditions(group, departure, 3d, null), null, null);
    assertEquals("STALE_TOPOLOGY", stale.status());
    assertTrue(stale.routes().isEmpty());
  }

  private static String mountain() {
    String id = "fixture-" + UUID.randomUUID();
    jdbc.update("INSERT INTO mountains(id,name,longitude,latitude) VALUES(?,?,127,37)", id, id);
    return id;
  }

  private static long trail(String mountain, int size) {
    return jdbc.queryForObject(
        """
        INSERT INTO trail_segments(mountain_id,source_dataset,source_version,source_mountain_code,source_id,geom)
        VALUES(?,'fixture','v1','fixture',?,ST_SetSRID(ST_MakeLine(ST_MakePoint(127,37),ST_MakePoint(127+?*0.001,37)),4326))
        RETURNING id
        """,
        Long.class,
        mountain,
        UUID.randomUUID().toString(),
        size);
  }

  private static UUID store(String mountain, int count, UUID asset) {
    var json = JsonMapper.builder().build();
    var refs =
        Map.of(
            "trails",
            Map.of("segmentCount", count),
            "sunlight",
            Map.of("slots", List.of(Map.of("status", "AVAILABLE"))),
            "ndvi",
            asset == null
                ? Map.of()
                : Map.of(
                    "assetId", asset, "algorithmVersion", "fixture", "configHash", "a".repeat(64)));
    return tx.execute(
        status ->
            repository.store(
                new SnapshotInput(
                    mountain,
                    DATE,
                    NOW,
                    "winter",
                    2025,
                    null,
                    null,
                    null,
                    UUID.randomUUID().toString(),
                    "a".repeat(64),
                    json.writeValueAsString(refs),
                    "PARTIAL",
                    NOW)));
  }

  private static UUID aggregate(UUID id) {
    return tx.execute(status -> (UUID) service.aggregate(id).get("aggregationId"));
  }

  private static void ndvi(UUID asset, long segment, double value) {
    jdbc.update(
        """
        INSERT INTO segment_ndvi_stats(segment_id,asset_id,algorithm_version,config_hash,n_target,
            n_inside,n_numeric,n_valid,mean_ndvi,quality_mask_status,mean_status)
        VALUES(?,?,'fixture',repeat('a',64),1,1,1,1,?,'verified','verified')
        """,
        segment,
        asset,
        value);
  }

  private static void insertOpenSnapshot(String mountain, UUID id) {
    jdbc.update(
        """
        INSERT INTO mountain_analysis_snapshots(id,mountain_id,reference_date,as_of,season,
            target_season_year,context_hash,trail_version_ref,source_refs,status,created_at)
        VALUES(?,?,?,?,'winter',2025,?,repeat('a',64),'{"trails":{"segmentCount":0}}','PARTIAL',?)
        """,
        id,
        mountain,
        DATE,
        NOW,
        id.toString(),
        NOW);
  }

  private static void addSegment(UUID id, long segment) {
    jdbc.update(
        "INSERT INTO mountain_analysis_segments(snapshot_id,segment_id,length_m,geometry_signature) VALUES(?,?,1,repeat('a',32))",
        id,
        segment);
  }

  private static void assertNoSnapshots(String mountain) {
    assertEquals(
        0,
        jdbc.queryForObject(
            "SELECT count(*) FROM mountain_analysis_snapshots WHERE mountain_id=?",
            Integer.class,
            mountain));
  }
}
