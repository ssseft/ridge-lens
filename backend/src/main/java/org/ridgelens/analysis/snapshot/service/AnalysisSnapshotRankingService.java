package org.ridgelens.analysis.snapshot.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotResponse;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.SnapshotRow;
import org.ridgelens.global.error.ApiException;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
public class AnalysisSnapshotRankingService {
  private static final String METRIC_VERSION = "r04-metrics-v1";
  private static final String POLICY_VERSION = "purpose-indicator-v1";
  private static final List<String> CARD_KINDS =
      List.of("SNOW_INSPECTION", "LOW_SOLAR_ROUTE", "HIGH_SOLAR_ROUTE", "VEGETATION_ROUTE");

  private final AnalysisSnapshotRepository repository;
  private final JsonMapper json;

  public Map<String, Object> rankings(UUID snapshotId, String cardKind, int limit, int offset) {
    SnapshotRow snapshot = requiredSnapshot(snapshotId);
    if (!CARD_KINDS.contains(cardKind)) throw ApiException.badRequest("Unsupported cardKind");
    UUID aggregationId = repository.readyMetricSet(snapshotId);
    if (aggregationId == null) return unavailable(snapshotId, cardKind, "NOT_COMPUTED");
    List<JsonNode> rows = repository.storedMetrics(snapshotId, Integer.MAX_VALUE, 0);
    return rankingResponse(snapshot, aggregationId, cardKind, rows, limit, offset);
  }

  private Map<String, Object> rankingResponse(
      SnapshotRow snapshot,
      UUID aggregationId,
      String cardKind,
      List<JsonNode> rows,
      int limit,
      int offset) {
    Ranking ranking = rank(cardKind, rows, snapshot);
    int end = Math.min(ranking.items().size(), offset + limit);
    List<Map<String, Object>> page =
        offset >= ranking.items().size()
            ? List.of()
            : ranking.items().subList(offset, end).stream().map(Candidate::asMap).toList();
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("snapshotId", snapshot.id());
    result.put("aggregationId", aggregationId);
    result.put("aggregationVersion", METRIC_VERSION);
    result.put("policyVersion", POLICY_VERSION);
    result.put("cardKind", cardKind);
    result.put("targetKind", "SEGMENT");
    result.put("status", ranking.status());
    result.put("reason", ranking.reason());
    result.put("rankingBasis", ranking.basis());
    result.put("direction", ranking.direction());
    result.put("unit", ranking.unit());
    result.put("totalCount", rows.size());
    result.put("eligibleCount", ranking.items().size());
    result.put("excludedCount", rows.size() - ranking.items().size());
    result.put("notEvaluatedCount", 0);
    result.put("exclusionReasons", ranking.exclusionReasons());
    result.put("excludedSegments", ranking.excludedSegments());
    result.put("limit", limit);
    result.put("offset", offset);
    result.put("items", page);
    result.put("compositeScore", null);
    result.put("policyLimitations", ranking.limitations());
    return result;
  }

  public List<AnalysisSnapshotResponse.Card> cards(UUID snapshotId) {
    SnapshotRow snapshot = requiredSnapshot(snapshotId);
    UUID aggregationId = repository.readyMetricSet(snapshotId);
    List<JsonNode> rows =
        aggregationId == null
            ? List.of()
            : repository.storedMetrics(snapshotId, Integer.MAX_VALUE, 0);
    return CARD_KINDS.stream()
        .map(
            kind -> {
              Map<String, Object> summary =
                  aggregationId == null
                      ? unavailable(snapshotId, kind, "NOT_COMPUTED")
                      : rankingResponse(snapshot, aggregationId, kind, rows, 1, 0);
              Object top =
                  ((List<?>) summary.get("items")).isEmpty()
                      ? null
                      : ((List<?>) summary.get("items")).get(0);
              return new AnalysisSnapshotResponse.Card(
                  kind,
                  (String) summary.get("status"),
                  (String) summary.get("reason"),
                  top,
                  ((Number) summary.get("eligibleCount")).intValue(),
                  ((Number) summary.get("totalCount")).intValue(),
                  (String) summary.get("rankingBasis"),
                  POLICY_VERSION,
                  "SEGMENT");
            })
        .toList();
  }

  private Map<String, Object> unavailable(UUID snapshotId, String cardKind, String status) {
    long total = repository.metricCount(snapshotId);
    Map<String, Object> result = new LinkedHashMap<>();
    result.put("snapshotId", snapshotId);
    result.put("aggregationId", "NOT_COMPUTED");
    result.put("aggregationVersion", METRIC_VERSION);
    result.put("policyVersion", POLICY_VERSION);
    result.put("cardKind", cardKind);
    result.put("targetKind", "SEGMENT");
    result.put("status", status);
    result.put("reason", status);
    result.put("rankingBasis", basis(cardKind));
    result.put("direction", direction(cardKind));
    result.put("unit", unit(cardKind));
    result.put("totalCount", total);
    result.put("eligibleCount", 0);
    result.put("excludedCount", 0);
    result.put("notEvaluatedCount", total);
    result.put("exclusionReasons", Map.of());
    result.put("limit", 10);
    result.put("offset", 0);
    result.put("items", List.of());
    result.put("compositeScore", null);
    result.put("policyLimitations", List.of("R04 aggregation is not READY"));
    return result;
  }

  private Ranking rank(String cardKind, List<JsonNode> rows, SnapshotRow snapshot) {
    JsonNode sourceRefs = snapshot.sourceRefs();
    Map<String, Integer> excluded = new LinkedHashMap<>();
    List<Map<String, String>> excludedSegments = new ArrayList<>();
    List<Candidate> candidates = new ArrayList<>();
    String limitation = null;
    String reason = null;
    if ("SNOW_INSPECTION".equals(cardKind)) {
      String weatherStatus = sourceRefs.path("weather").path("status").asText("UNKNOWN");
      return new Ranking(
          "BLOCKED",
          "SNOW_EVIDENCE_" + weatherStatus.toUpperCase(),
          basis(cardKind),
          direction(cardKind),
          unit(cardKind),
          candidates,
          Map.of("SNOW_EVIDENCE_UNAVAILABLE", rows.size()),
          rows.stream()
              .map(
                  row ->
                      Map.of(
                          "segmentId",
                          row.path("segment_id").asText(),
                          "reasonCode",
                          "SNOW_EVIDENCE_UNAVAILABLE"))
              .toList(),
          List.of("D13 snow confirmation period is unapproved", "No snow evidence is pinned"));
    }
    if ("LOW_SOLAR_ROUTE".equals(cardKind) || "HIGH_SOLAR_ROUTE".equals(cardKind)) {
      JsonNode slots = sourceRefs.path("sunlight").path("slots");
      if (!slots.isArray()
          || slots.size() != 1
          || !"AVAILABLE".equals(slots.get(0).path("status").asText())) {
        reason = "SINGLE_PINNED_TIME_WINDOW_UNAVAILABLE";
      } else {
        limitation = "D06/D10 are unapproved; results rank only the snapshot's pinned time window";
      }
    }

    for (JsonNode row : rows) {
      String segmentId = row.path("segment_id").asText();
      Double value = null;
      String excludedReason = null;
      if ("VEGETATION_ROUTE".equals(cardKind)) {
        Double ndvi = number(row, "mean_ndvi");
        if (!"VERIFIED".equalsIgnoreCase(row.path("quality_mask_status").asText())) {
          excludedReason = "QA_NOT_VERIFIED";
        } else if (!"verified".equalsIgnoreCase(row.path("mean_status").asText())) {
          excludedReason =
              row.path("mean_status").isMissingNode() || row.path("mean_status").isNull()
                  ? "NDVI_NOT_COMPUTED"
                  : "NDVI_MEAN_NOT_VERIFIED";
        } else if (ndvi == null || ndvi < -1 || ndvi > 1) {
          excludedReason = "NDVI_VALUE_INVALID_OR_MISSING";
        } else {
          value = ndvi;
        }
      } else if (reason != null) {
        excludedReason = reason;
      } else {
        Double minutes = number(row, "mean_sun_minutes");
        Double window = number(row, "window_minutes");
        if (minutes == null || window == null || window <= 0 || minutes < 0 || minutes > window) {
          excludedReason = "SUNLIGHT_VALUE_MISSING_OR_INVALID";
        } else {
          value = minutes / window;
        }
      }
      if (excludedReason != null) {
        excluded.merge(excludedReason, 1, Integer::sum);
        excludedSegments.add(Map.of("segmentId", segmentId, "reasonCode", excludedReason));
      } else {
        candidates.add(
            new Candidate(
                segmentId,
                number(row, "length_m"),
                value,
                null,
                evidence(cardKind, row, snapshot)));
      }
    }
    Comparator<Candidate> order = Comparator.comparing(Candidate::value);
    if ("HIGH_SOLAR_ROUTE".equals(cardKind) || "VEGETATION_ROUTE".equals(cardKind))
      order = order.reversed();
    candidates.sort(
        order.thenComparing(candidate -> new java.math.BigInteger(candidate.segmentId())));
    List<Candidate> ranked = new ArrayList<>(candidates.size());
    List<Integer> ranks = competitionRanks(candidates.stream().map(Candidate::value).toList());
    for (int i = 0; i < candidates.size(); i++) {
      Candidate candidate = candidates.get(i);
      double normalized = candidate.value() == 0d ? 0d : candidate.value();
      ranked.add(
          new Candidate(
              candidate.segmentId(),
              candidate.lengthM(),
              normalized,
              ranks.get(i),
              candidate.evidence()));
    }
    String status =
        ranked.isEmpty() ? "UNAVAILABLE" : limitation == null ? "READY" : "REFERENCE_ONLY";
    if (ranked.isEmpty() && reason == null)
      reason =
          excluded.containsKey("QA_NOT_VERIFIED") ? "NO_VERIFIED_NDVI" : "NO_ELIGIBLE_SEGMENTS";
    return new Ranking(
        status,
        reason,
        basis(cardKind),
        direction(cardKind),
        unit(cardKind),
        ranked,
        excluded,
        excludedSegments,
        limitation == null ? List.of("No composite score is defined") : List.of(limitation));
  }

  private Map<String, Object> evidence(String cardKind, JsonNode row, SnapshotRow snapshot) {
    if ("VEGETATION_ROUTE".equals(cardKind)) {
      JsonNode source = source(row, "ndvi_source");
      return Map.of(
          "observedOn", source.path("observedOn").asText(row.path("observed_on").asText("")),
          "assetId", source.path("assetId").asText(""),
          "publicationRevision", source.path("publicationRevision").asInt(0),
          "sourceSeasonYear", source.path("sourceSeasonYear").asInt(0),
          "targetSeasonYear", source.path("targetSeasonYear").asInt(0),
          "fallback", source.path("fallback").asBoolean(false),
          "algorithmVersion", source.path("algorithmVersion").asText(""),
          "configHash", source.path("configHash").asText(""),
          "qualityMaskStatus", row.path("quality_mask_status").asText("UNKNOWN"));
    }
    JsonNode source = source(row, "sunlight_source").path("slots").path(0);
    Map<String, Object> evidence = new LinkedHashMap<>();
    evidence.put("analysisId", source.path("analysisId").asText(""));
    evidence.put(
        "simulationDate",
        snapshot.simulationDate() == null ? "" : snapshot.simulationDate().toString());
    evidence.put("windowStart", source.path("from").asText(row.path("window_start").asText("")));
    evidence.put("windowEnd", source.path("to").asText(row.path("window_end").asText("")));
    evidence.put("terrainVersion", source.path("terrainVersion").asText(""));
    evidence.put("trailVersion", snapshot.trailVersionRef());
    evidence.put("coverage", number(row, "coverage"));
    evidence.put("meanSunMinutes", number(row, "mean_sun_minutes"));
    evidence.put("windowMinutes", number(row, "window_minutes"));
    return evidence;
  }

  static List<Integer> competitionRanks(List<Double> sortedValues) {
    List<Integer> ranks = new ArrayList<>(sortedValues.size());
    Double previous = null;
    int previousRank = 0;
    for (int i = 0; i < sortedValues.size(); i++) {
      double value = sortedValues.get(i) == 0d ? 0d : sortedValues.get(i);
      int rank = previous != null && Double.compare(value, previous) == 0 ? previousRank : i + 1;
      ranks.add(rank);
      previous = value;
      previousRank = rank;
    }
    return ranks;
  }

  private JsonNode source(JsonNode row, String field) {
    JsonNode source = row.path(field);
    JsonNode value = source.path("value");
    if (!value.isTextual()) return source;
    try {
      return json.readTree(value.asString());
    } catch (RuntimeException exception) {
      return source;
    }
  }

  private SnapshotRow requiredSnapshot(UUID id) {
    SnapshotRow row = repository.get(id);
    if (row == null) throw ApiException.notFound("Analysis snapshot not found");
    return row;
  }

  private static Double number(JsonNode row, String field) {
    JsonNode value = row.path(field);
    return value.isNumber() && Double.isFinite(value.asDouble()) ? value.asDouble() : null;
  }

  private static String basis(String kind) {
    return switch (kind) {
      case "VEGETATION_ROUTE" -> "NDVI_DESC";
      case "LOW_SOLAR_ROUTE", "SNOW_INSPECTION" -> "POTENTIAL_SUN_FRACTION_ASC";
      default -> "POTENTIAL_SUN_FRACTION_DESC";
    };
  }

  private static String direction(String kind) {
    return "HIGH_SOLAR_ROUTE".equals(kind) || "VEGETATION_ROUTE".equals(kind) ? "DESC" : "ASC";
  }

  private static String unit(String kind) {
    return "VEGETATION_ROUTE".equals(kind) ? "NDVI" : "ratio";
  }

  private record Candidate(
      String segmentId, Double lengthM, Double value, Integer rank, Map<String, Object> evidence) {
    Map<String, Object> asMap() {
      return Map.of(
          "segmentId", segmentId,
          "lengthM", lengthM,
          "value", value,
          "rank", rank,
          "evidence", evidence);
    }
  }

  private record Ranking(
      String status,
      String reason,
      String basis,
      String direction,
      String unit,
      List<Candidate> items,
      Map<String, Integer> exclusionReasons,
      List<Map<String, String>> excludedSegments,
      List<String> limitations) {}
}
