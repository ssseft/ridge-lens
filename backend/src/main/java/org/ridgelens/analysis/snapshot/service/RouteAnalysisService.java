package org.ridgelens.analysis.snapshot.service;

import static org.ridgelens.analysis.snapshot.service.AnalysisSnapshotService.digest;
import static org.ridgelens.analysis.snapshot.service.AnalysisSnapshotService.trailVersion;

import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.route.RouteService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class RouteAnalysisService {
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
  private static final String VERSION = "r08-route-v1";
  private final JdbcTemplate db;
  private final JsonMapper json;
  private final AnalysisSnapshotRepository snapshots;
  private final RouteService routes;

  public enum Card {
    VEGETATION_ROUTE,
    LOW_SOLAR_ROUTE,
    HIGH_SOLAR_ROUTE
  }

  public enum Sort {
    ASC,
    DESC
  }

  public record Conditions(
      UUID groupId, OffsetDateTime departureAt, Double speedKmh, String contextId) {}

  public record Group(
      UUID groupId,
      String label,
      String startNode,
      String endNode,
      String accessCondition,
      String topologyVersion) {}

  public record Context(
      String contextId,
      UUID snapshotId,
      String mountainId,
      Group group,
      UUID aggregationId,
      String trailVersionRef,
      OffsetDateTime departureAt,
      Double speedKmh,
      java.time.LocalDate simulationDate,
      JsonNode sourceRefs,
      String algorithmVersion) {}

  public record Result(
      UUID routeId,
      int routeVersion,
      String name,
      double distanceM,
      RouteExposure.Ndvi ndvi,
      Double movementMinutes,
      RouteExposure.Sunlight sunlight,
      Double meanSlopeDegrees) {}

  public record Candidate(UUID routeId, int routeVersion, double value, int rank) {}

  public record Comparison(
      String status,
      String reason,
      String unit,
      int totalCount,
      int eligibleCount,
      int excludedCount,
      Candidate topCandidate,
      List<Candidate> rankings) {}

  public record Listing(
      Context context,
      String status,
      int retiredCount,
      int total,
      java.util.Map<Card, Comparison> cards,
      List<Result> routes) {}

  public record Detail(Context context, Result route, JsonNode members) {}

  private record MemberRow(
      UUID id,
      int version,
      String name,
      String status,
      String segmentId,
      double length,
      JsonNode metrics) {}

  public Listing list(UUID snapshotId, Conditions params, Card card, Sort sort) {
    var listing = evaluate(snapshotId, params, null);
    if (card == null) {
      if (sort != null) throw ApiException.badRequest("SORT_REQUIRES_CARD");
      return listing;
    }
    var selected = listing.cards().get(card);
    var order = new LinkedHashMap<UUID, Result>();
    listing.routes().forEach(result -> order.put(result.routeId(), result));
    var ranked = new ArrayList<Candidate>(selected.rankings());
    if (sort != null)
      ranked.sort(
          sort == Sort.ASC
              ? Comparator.comparingDouble(Candidate::value)
              : Comparator.comparingDouble(Candidate::value).reversed());
    var result = new ArrayList<Result>();
    for (Candidate candidate : ranked) result.add(order.remove(candidate.routeId()));
    result.addAll(order.values());
    return new Listing(
        listing.context(),
        listing.status(),
        listing.retiredCount(),
        listing.total(),
        java.util.Map.of(card, selected),
        result);
  }

  public Detail detail(UUID snapshotId, Conditions params, UUID routeId, Integer expectedVersion) {
    var listing = evaluate(snapshotId, params, routeId);
    var result =
        listing.routes().stream()
            .filter(r -> r.routeId().equals(routeId))
            .findFirst()
            .orElseThrow(() -> ApiException.conflict(listing.status()));
    if (expectedVersion != null && expectedVersion != result.routeVersion())
      throw ApiException.conflict("ROUTE_VERSION_MISMATCH");
    JsonNode geometry =
        db.queryForObject(
            """
        SELECT jsonb_build_object('type','FeatureCollection','features',jsonb_agg(
          jsonb_build_object('type','Feature','geometry',ST_AsGeoJSON(geom,17)::jsonb,
            'properties',jsonb_build_object('seq',seq,'segmentId',segment_id::text,'direction',direction,
             'lengthM',length_m,'sourceVersion',source_version,
             'entryNode',ST_AsHEXEWKB(ST_StartPoint(geom)),'exitNode',ST_AsHEXEWKB(ST_EndPoint(geom))))
          ORDER BY seq))::text
        FROM trail_route_segments WHERE route_id=?
        """,
            (row, i) -> json.readTree(row.getString(1)),
            routeId);
    return new Detail(listing.context(), result, geometry);
  }

  private Listing evaluate(UUID id, Conditions params, UUID routeId) {
    if (params.speedKmh() != null
        && (!Double.isFinite(params.speedKmh()) || params.speedKmh() <= 0))
      throw ApiException.badRequest("INVALID_SPEED");
    var snapshot = snapshots.get(id);
    if (snapshot == null) throw ApiException.notFound("Analysis snapshot not found");
    var aggregation = snapshots.readyMetricSet(id);
    var mountain = snapshot.mountainId();
    var topology = routes.topology(mountain);
    var departure =
        params.departureAt() == null
            ? null
            : params.departureAt().atZoneSameInstant(SEOUL).toOffsetDateTime();
    var group =
        db.query(
            """
        SELECT id,label,start_node,end_node,access_condition,topology_version FROM trail_route_groups
        WHERE mountain_id=? AND id=COALESCE(?,(SELECT group_id FROM trail_routes WHERE id=?),
          (SELECT id FROM trail_route_groups WHERE mountain_id=? AND topology_version=? AND is_default))
        """,
            rows ->
                rows.next()
                    ? new Group(
                        rows.getObject("id", UUID.class),
                        rows.getString("label"),
                        rows.getString("start_node"),
                        rows.getString("end_node"),
                        rows.getString("access_condition"),
                        rows.getString("topology_version"))
                    : null,
            mountain,
            params.groupId(),
            routeId,
            mountain,
            topology);
    if (group == null && (params.groupId() != null || routeId != null))
      throw ApiException.notFound();
    var members =
        group == null
            ? List.<MemberRow>of()
            : db.query(
                """
        WITH candidates AS MATERIALIZED (
          SELECT r.*,CASE WHEN ? AND r.status='VERIFIED' AND NOT trail_route_path_valid(r.id)
            THEN 'INVALID_PATH' ELSE r.status END AS effective
          FROM trail_routes r WHERE r.group_id=? AND (r.status IN ('VERIFIED','RETIRED') OR r.id=?)
        )
        SELECT r.id,r.route_version,r.name,r.effective,s.segment_id::text,s.length_m,m.metrics::text
        FROM candidates r LEFT JOIN trail_route_segments s ON s.route_id=r.id
        LEFT JOIN mountain_analysis_metric_segments m ON m.metric_set_id=? AND m.segment_id=s.segment_id
        ORDER BY r.id,s.seq
        """,
                (row, i) ->
                    new MemberRow(
                        row.getObject(1, UUID.class),
                        row.getInt(2),
                        row.getString(3),
                        row.getString(4),
                        row.getString(5),
                        row.getDouble(6),
                        row.getString(7) == null ? null : json.readTree(row.getString(7))),
                topology.equals(group.topologyVersion()),
                group.groupId(),
                routeId,
                aggregation);
    var byRoute = new LinkedHashMap<UUID, List<MemberRow>>();
    for (var row : members) byRoute.computeIfAbsent(row.id(), key -> new ArrayList<>()).add(row);
    var verified =
        byRoute.values().stream().filter(rows -> "VERIFIED".equals(rows.get(0).status())).toList();
    int retired =
        (int)
            byRoute.values().stream()
                .filter(rows -> "RETIRED".equals(rows.get(0).status()))
                .count();
    if (routeId != null && !byRoute.containsKey(routeId)) throw ApiException.notFound();

    String status =
        group == null
            ? "NO_COMPARISON_GROUP"
            : !topology.equals(group.topologyVersion())
                ? "STALE_TOPOLOGY"
                : !snapshot.trailVersionRef().equals(trailVersion(snapshots.trails(mountain)))
                    ? "SNAPSHOT_TRAIL_MISMATCH"
                    : verified.isEmpty()
                        ? "NO_VERIFIED_ROUTES"
                        : verified.size() == 1 ? "INSUFFICIENT_ROUTES" : "COMPARABLE";
    var versions =
        verified.stream().map(rows -> rows.get(0).id() + ":" + rows.get(0).version()).toList();
    String key =
        digest(
            json.writeValueAsString(
                java.util.Arrays.asList(
                    VERSION,
                    id,
                    aggregation,
                    group == null ? null : group.groupId(),
                    topology,
                    status,
                    departure == null ? null : departure.toString(),
                    params.speedKmh(),
                    versions)));
    if (params.contextId() != null && !key.equals(params.contextId()))
      throw ApiException.conflict("COMPARISON_CONTEXT_CHANGED");
    if (routeId != null && !"VERIFIED".equals(byRoute.get(routeId).get(0).status())) {
      throw ApiException.conflict("ROUTE_" + byRoute.get(routeId).get(0).status());
    }
    var context =
        new Context(
            key,
            id,
            mountain,
            group,
            aggregation,
            snapshot.trailVersionRef(),
            departure,
            params.speedKmh(),
            snapshot.simulationDate(),
            snapshot.sourceRefs(),
            VERSION);

    String solarBlock =
        departure == null
            ? "DEPARTURE_REQUIRED"
            : snapshot.simulationDate() == null
                ? "NO_PINNED_SIMULATION"
                : !departure.toLocalDate().equals(snapshot.simulationDate())
                    ? "SIMULATION_DATE_MISMATCH"
                    : null;
    var results = new ArrayList<Result>();
    if ("COMPARABLE".equals(status) || "INSUFFICIENT_ROUTES".equals(status)) {
      for (var rows : verified) {
        var header = rows.get(0);
        var values =
            RouteExposure.calculate(
                rows.stream()
                    .map(
                        row ->
                            new RouteExposure.Segment(row.segmentId(), row.length(), row.metrics()))
                    .toList(),
                departure,
                params.speedKmh(),
                solarBlock);
        results.add(
            new Result(
                header.id(),
                header.version(),
                header.name(),
                values.distanceM(),
                values.ndvi(),
                values.movementMinutes(),
                values.sunlight(),
                null));
      }
    }
    var cards = new EnumMap<Card, Comparison>(Card.class);
    for (Card card : Card.values())
      cards.put(card, rank(card, results, verified.size(), status, aggregation));
    return new Listing(context, status, retired, verified.size(), cards, List.copyOf(results));
  }

  private static Comparison rank(
      Card card, List<Result> results, int total, String status, UUID aggregation) {
    boolean vegetation = card == Card.VEGETATION_ROUTE;
    var eligible =
        results.stream()
            .filter(
                r ->
                    vegetation
                        ? "READY".equals(r.ndvi().status())
                        : r.sunlight().exposureRatio() != null)
            .toList();
    String reason =
        !"COMPARABLE".equals(status)
            ? status
            : aggregation == null
                ? "METRICS_NOT_COMPUTED"
                : eligible.size() < 2 ? "INSUFFICIENT_ELIGIBLE_ROUTES" : null;
    String unit = vegetation ? "NDVI" : "ratio";
    if (reason != null)
      return new Comparison(
          "UNAVAILABLE",
          reason,
          unit,
          total,
          eligible.size(),
          total - eligible.size(),
          null,
          List.of());
    var ordered = new ArrayList<>(eligible);
    java.util.function.ToDoubleFunction<Result> value =
        r -> vegetation ? r.ndvi().mean() : r.sunlight().exposureRatio();
    var order = Comparator.comparingDouble(value);
    if (card != Card.LOW_SOLAR_ROUTE) order = order.reversed();
    ordered.sort(order.thenComparing(Result::routeId));
    var values = ordered.stream().map(value::applyAsDouble).toList();
    var ranks = AnalysisSnapshotRankingService.competitionRanks(values);
    var rankings = new ArrayList<Candidate>();
    for (int i = 0; i < ordered.size(); i++) {
      var r = ordered.get(i);
      rankings.add(new Candidate(r.routeId(), r.routeVersion(), values.get(i), ranks.get(i)));
    }
    return new Comparison(
        vegetation ? "READY" : "REFERENCE_ONLY",
        null,
        unit,
        total,
        eligible.size(),
        total - eligible.size(),
        rankings.get(0),
        List.copyOf(rankings));
  }
}
