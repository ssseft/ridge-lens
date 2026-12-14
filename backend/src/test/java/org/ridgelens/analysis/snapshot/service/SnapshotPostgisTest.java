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
import org.ridgelens.mountain.repository.MountainRepository;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.weather.repository.WeatherRepository;
import org.ridgelens.weather.service.WeatherService;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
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
    service =
        new AnalysisSnapshotService(
            repository,
            rankings,
            new MountainService(new MountainRepository(jdbc)),
            null,
            new WeatherService(new WeatherRepository(jdbc)),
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
      latest.migrate();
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

  private static AnalysisSnapshotRequest request() {
    return new AnalysisSnapshotRequest(DATE, null, null, null, null, NOW.minusHours(1), null);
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
