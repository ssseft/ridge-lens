package org.ridgelens.analysis.snapshot.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotRequest;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotResponse;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.NdviCandidate;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.SnapshotInput;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.SnapshotRow;
import org.ridgelens.analysis.snapshot.repository.AnalysisSnapshotRepository.TrailRef;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.sunlight.dto.SunlightWindowResponse;
import org.ridgelens.sunlight.service.SunlightService;
import org.ridgelens.weather.model.WeatherSnapshot;
import org.ridgelens.weather.service.WeatherService;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
public class AnalysisSnapshotService {
  private final AnalysisSnapshotRepository repository;
  private final AnalysisSnapshotRankingService rankingService;
  private final MountainService mountains;
  private final SunlightService sunlight;
  private final WeatherService weather;
  private final JsonMapper json;
  private final Clock clock;
  private final PlatformTransactionManager transactions;

  public AnalysisSnapshotResponse create(String mountainId, AnalysisSnapshotRequest input) {
    TransactionTemplate transaction = new TransactionTemplate(transactions);
    transaction.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    for (int attempt = 1; ; attempt++) {
      try {
        return transaction.execute(status -> createSnapshot(mountainId, input));
      } catch (ConcurrencyFailureException exception) {
        // PostgreSQL can reject the losing concurrent INSERT under REPEATABLE READ.
        if (attempt == 3
            || !(exception.getMostSpecificCause() instanceof SQLException sql)
            || !"40001".equals(sql.getSQLState())) throw exception;
      }
    }
  }

  private AnalysisSnapshotResponse createSnapshot(
      String mountainId, AnalysisSnapshotRequest input) {
    AnalysisSnapshotRequest request =
        input == null
            ? new AnalysisSnapshotRequest(null, null, null, null, null, null, null)
            : input;
    mountains.requireMountain(mountainId);
    OffsetDateTime createdAt = OffsetDateTime.now(clock).withOffsetSameInstant(ZoneOffset.UTC);
    boolean explicitAsOf = request.asOf() != null;
    OffsetDateTime asOf =
        request.asOf() == null ? createdAt : request.asOf().withOffsetSameInstant(ZoneOffset.UTC);
    if (asOf.isAfter(createdAt)) throw ApiException.badRequest("asOf cannot be in the future");

    LocalDate referenceDate =
        request.referenceDate() == null
            ? LocalDate.now(clock.withZone(SEOUL))
            : request.referenceDate();
    var season = SeasonCalendar.forDate(referenceDate, request.season());
    Window window = validateWindow(request);
    List<TrailRef> trails = repository.trails(mountainId);
    String trailVersion = trailVersion(trails);
    NdviSelection ndvi =
        selectNdvi(
            mountainId,
            request.assetId(),
            season,
            referenceDate,
            asOf,
            explicitAsOf,
            trails.size());
    List<Map<String, Object>> sunlightSlots =
        window == null ? List.of() : sunlightSlots(mountainId, window, trails.size(), explicitAsOf);
    WeatherSnapshot weatherSnapshot = weather.snapshot(mountainId, asOf, explicitAsOf);
    Map<String, Object> sourceRefs =
        sourceRefs(trailVersion, trails.size(), explicitAsOf, ndvi, sunlightSlots, weatherSnapshot);
    String status = status(trails.size(), ndvi, sunlightSlots, weatherSnapshot, explicitAsOf);
    String contextHash =
        digest(
            String.join(
                "\n",
                mountainId,
                referenceDate.toString(),
                asOf.toString(),
                Boolean.toString(explicitAsOf),
                season.season(),
                Integer.toString(season.seasonYear()),
                window == null ? "" : window.simulationDate().toString(),
                window == null ? "" : window.from().toString(),
                window == null ? "" : window.to().toString(),
                trailVersion,
                json.writeValueAsString(
                    Map.of("version", "UNAPPROVED", "status", "POLICY_UNAPPROVED")),
                json.writeValueAsString(ndvi.sourceRef()),
                json.writeValueAsString(sunlightSlots),
                json.writeValueAsString(weatherSnapshot)));
    UUID id =
        repository.store(
            new SnapshotInput(
                mountainId,
                referenceDate,
                asOf,
                season.season(),
                season.seasonYear(),
                window == null ? null : window.simulationDate(),
                window == null ? null : window.from(),
                window == null ? null : window.to(),
                contextHash,
                trailVersion,
                json.writeValueAsString(sourceRefs),
                status,
                createdAt));
    return response(requiredSnapshot(id));
  }

  public AnalysisSnapshotResponse get(UUID id) {
    AnalysisSnapshotResponse base = response(requiredSnapshot(id));
    Map<String, Object> summary = summary(id);
    return new AnalysisSnapshotResponse(
        base.snapshotId(),
        base.mountainId(),
        base.mountainName(),
        base.referenceDate(),
        base.asOf(),
        base.season(),
        base.targetSeasonYear(),
        base.simulationDate(),
        base.from(),
        base.to(),
        base.status(),
        base.policyVersion(),
        base.defaultFocus(),
        new AnalysisSnapshotResponse.Summary(
            base.summary().totalSegments(), (String) summary.get("aggregationStatus")),
        base.sourceRefs(),
        rankingService.cards(id),
        base.createdAt());
  }

  public Map<String, Object> summary(UUID id) {
    SnapshotRow snapshot = requiredSnapshot(id);
    List<tools.jackson.databind.JsonNode> rows = repository.storedMetrics(id, Integer.MAX_VALUE, 0);
    UUID metricSetId = repository.readyMetricSet(id);
    if (metricSetId == null)
      return Map.of(
          "snapshotId",
          id,
          "aggregationId",
          "NOT_COMPUTED",
          "aggregationVersion",
          "r04-metrics-v1",
          "aggregationStatus",
          "NOT_COMPUTED",
          "totalSegments",
          repository.metricCount(id),
          "totalLengthM",
          repository.trailsForSnapshotLength(id),
          "ndvi",
          Map.of("status", "NOT_COMPUTED"),
          "sunlight",
          Map.of("status", "NOT_COMPUTED"),
          "weatherStatus",
          snapshot.sourceRefs().path("weather").path("status").asText("UNAVAILABLE"),
          "terrainStatus",
          "NOT_COMPUTED");
    double totalLength = rows.stream().mapToDouble(row -> number(row, "length_m")).sum();
    double ndviLength = 0,
        verifiedLength = 0,
        verifiedValueLength = 0,
        unknownLength = 0,
        failedLength = 0;
    double ndviWeighted = 0, verifiedWeighted = 0;
    int ndviCount = 0, verifiedCount = 0, unknownCount = 0, failedCount = 0, unavailableCount = 0;
    double sunLength = 0, sunWeighted = 0;
    int sunCount = 0;
    for (tools.jackson.databind.JsonNode row : rows) {
      double length = number(row, "length_m");
      Double ndvi = nullableNumber(row, "mean_ndvi");
      String meanStatus = row.path("mean_status").asText(null);
      String qa = row.path("quality_mask_status").asText(null);
      if (!row.path("mean_status").isNull()) {
        if ("verified".equalsIgnoreCase(qa)) {
          verifiedCount++;
          verifiedLength += length;
        } else if ("unknown".equalsIgnoreCase(qa)) {
          unknownCount++;
          unknownLength += length;
        } else {
          failedCount++;
          failedLength += length;
        }
      }
      if (ndvi != null
          && ndvi >= -1
          && ndvi <= 1
          && ("verified".equalsIgnoreCase(meanStatus)
              || "provisional".equalsIgnoreCase(meanStatus))) {
        ndviCount++;
        ndviLength += length;
        ndviWeighted += ndvi * length;
        if ("verified".equalsIgnoreCase(qa)) {
          verifiedWeighted += ndvi * length;
          verifiedValueLength += length;
        }
      } else {
        unavailableCount++;
      }
      Double sun = nullableNumber(row, "mean_sun_minutes");
      if (sun != null) {
        sunCount++;
        sunLength += length;
        sunWeighted += sun * length;
      }
    }
    Map<String, Object> ndvi = new LinkedHashMap<>();
    ndvi.put("numericSegments", ndviCount);
    ndvi.put("numericLengthM", ndviLength);
    ndvi.put("numericLengthRatio", ratio(ndviLength, totalLength));
    ndvi.put("lengthWeightedMean", mean(ndviWeighted, ndviLength));
    ndvi.put("verifiedSegments", verifiedCount);
    ndvi.put("verifiedLengthM", verifiedLength);
    ndvi.put("verifiedLengthWeightedMean", mean(verifiedWeighted, verifiedValueLength));
    ndvi.put("verifiedValueLengthM", verifiedValueLength);
    ndvi.put("unknownQualitySegments", unknownCount);
    ndvi.put("unknownQualityLengthM", unknownLength);
    ndvi.put("qualityFailedSegments", failedCount);
    ndvi.put("qualityFailedLengthM", failedLength);
    ndvi.put("unavailableSegments", unavailableCount);
    ndvi.put(
        "population",
        "mean_status=verified or provisional and NDVI in [-1,1]; QA groups reported separately");
    Map<String, Object> sunlightSummary = new LinkedHashMap<>();
    sunlightSummary.put("availableSegments", sunCount);
    sunlightSummary.put("availableLengthM", sunLength);
    sunlightSummary.put("availableLengthRatio", ratio(sunLength, totalLength));
    sunlightSummary.put("lengthWeightedMeanMinutes", mean(sunWeighted, sunLength));
    double windowMinutes =
        rows.stream()
            .map(row -> nullableNumber(row, "window_minutes"))
            .filter(java.util.Objects::nonNull)
            .findFirst()
            .orElse(0d);
    sunlightSummary.put(
        "lengthWeightedMeanExposureRatio",
        windowMinutes <= 0 || sunLength <= 0 ? null : sunWeighted / (sunLength * windowMinutes));
    sunlightSummary.put("window", snapshot.sourceRefs().path("sunlight").path("slots"));
    sunlightSummary.put(
        "status",
        sunCount == rows.size() && !rows.isEmpty()
            ? "READY"
            : sunCount > 0 ? "PARTIAL" : "NOT_COMPUTED");
    return Map.of(
        "snapshotId",
        id,
        "aggregationId",
        metricSetId,
        "aggregationVersion",
        "r04-metrics-v1",
        "aggregationStatus",
        "READY",
        "totalSegments",
        rows.size(),
        "totalLengthM",
        totalLength,
        "ndvi",
        ndvi,
        "sunlight",
        sunlightSummary,
        "weatherStatus",
        snapshot.sourceRefs().path("weather").path("status").asText("UNAVAILABLE"),
        "terrainStatus",
        "NOT_COMPUTED");
  }

  public Map<String, Object> segments(UUID id, int limit, int offset) {
    SnapshotRow snapshot = requiredSnapshot(id);
    List<tools.jackson.databind.JsonNode> rows = repository.storedMetrics(id, limit, offset);
    long count = repository.storedMetricCount(id);
    return Map.of(
        "snapshotId", id,
        "aggregationStatus", count == 0 ? "NOT_COMPUTED" : "READY",
        "total", count,
        "limit", limit,
        "offset", offset,
        "segments", rows,
        "sourceRefs", snapshot.sourceRefs());
  }

  public Map<String, Object> segment(UUID id, long segmentId) {
    requiredSnapshot(id);
    var row = repository.storedMetric(id, segmentId);
    if (row == null) throw ApiException.notFound("Segment is not part of this analysis snapshot");
    return Map.of("snapshotId", id, "segment", row);
  }

  @Transactional
  public Map<String, Object> aggregate(UUID id) {
    requiredSnapshot(id);
    UUID metricSetId = repository.createMetricSet(id);
    return Map.of(
        "snapshotId",
        id,
        "aggregationId",
        metricSetId,
        "aggregationVersion",
        "r04-metrics-v1",
        "aggregationStatus",
        "READY");
  }

  private SnapshotRow requiredSnapshot(UUID id) {
    SnapshotRow row = repository.get(id);
    if (row == null) throw ApiException.notFound("Analysis snapshot not found");
    return row;
  }

  private AnalysisSnapshotResponse response(SnapshotRow row) {
    String defaultFocus =
        switch (row.season()) {
          case "winter" -> "SNOW_INSPECTION";
          case "summer" -> "LOW_SOLAR_ROUTE";
          default -> null;
        };
    return new AnalysisSnapshotResponse(
        row.id(),
        row.mountainId(),
        row.mountainName(),
        row.referenceDate(),
        row.asOf(),
        row.season(),
        row.targetSeasonYear(),
        row.simulationDate(),
        row.from() == null ? null : row.from().atZoneSameInstant(SEOUL).toOffsetDateTime(),
        row.to() == null ? null : row.to().atZoneSameInstant(SEOUL).toOffsetDateTime(),
        row.status(),
        row.policyVersion(),
        defaultFocus,
        new AnalysisSnapshotResponse.Summary(row.totalSegments(), "NOT_COMPUTED_R04"),
        row.sourceRefs(),
        rankingService.cards(row.id()),
        row.createdAt());
  }

  private NdviSelection selectNdvi(
      String mountainId,
      UUID requestedAsset,
      SeasonCalendar.SeasonContext season,
      LocalDate referenceDate,
      OffsetDateTime asOf,
      boolean explicitAsOf,
      int expectedSegmentCount) {
    List<NdviCandidate> candidates =
        repository.ndviCandidates(
            mountainId,
            season.season(),
            season.seasonYear(),
            referenceDate,
            asOf.atZoneSameInstant(SEOUL).toLocalDate(),
            asOf,
            requestedAsset,
            explicitAsOf);
    if (requestedAsset != null && candidates.isEmpty())
      throw ApiException.notFound(
          "Published NDVI asset is not available for this season and reference date");
    NdviSelection choice = selectCandidate(candidates, season.seasonYear());
    if (choice.candidate() == null) return choice;
    NdviCandidate candidate = choice.candidate();
    String qualityState;
    if ("UNKNOWN".equalsIgnoreCase(candidate.qualityStatus())
        || candidate.unknownQualityCount() > 0
        || !"APPLIED".equalsIgnoreCase(candidate.qualityStatus())) {
      qualityState = "QUALITY_UNVERIFIED";
    } else if (candidate.statsCount() != expectedSegmentCount) {
      qualityState = "INCOMPLETE";
    } else {
      qualityState = candidate.qualityMaskStatus();
    }
    Map<String, Object> sourceImage =
        candidate.sourceImageId() == null
            ? Map.of("status", "UNAVAILABLE", "reason", "SOURCE_IMAGE_ID_NOT_RECORDED")
            : Map.of(
                "status", "AVAILABLE",
                "provider", candidate.sourceProvider(),
                "collection", candidate.sourceCollection(),
                "itemId", candidate.sourceImageId());
    Map<String, Object> ref =
        Map.ofEntries(
            Map.entry("status", "AVAILABLE"),
            Map.entry("assetId", candidate.assetId().toString()),
            Map.entry("rasterVersion", candidate.rasterVersion()),
            Map.entry("sourceImage", sourceImage),
            Map.entry("observedOn", candidate.observedOn().toString()),
            Map.entry("sourceSeason", season.season()),
            Map.entry("sourceSeasonYear", candidate.sourceSeasonYear()),
            Map.entry("targetSeason", season.season()),
            Map.entry("targetSeasonYear", season.seasonYear()),
            Map.entry("ageDays", ChronoUnit.DAYS.between(candidate.observedOn(), referenceDate)),
            Map.entry("fallback", candidate.sourceSeasonYear() != season.seasonYear()),
            Map.entry(
                "selectionTier",
                candidate.sourceSeasonYear() == season.seasonYear()
                    ? "SAME_SEASON_YEAR"
                    : "PREVIOUS_SAME_SEASON_YEAR"),
            Map.entry("selectionReason", "UNIQUE_PUBLISHED_ASSET_FOR_SAME_SEASON"),
            Map.entry("qualityStatus", candidate.qualityStatus()),
            Map.entry("quality", qualityState),
            Map.entry("qualityMaskStatus", candidate.qualityMaskStatus()),
            Map.entry("statsSegmentCount", candidate.statsCount()),
            Map.entry("statsExpectedSegmentCount", expectedSegmentCount),
            Map.entry("unknownQualitySegmentCount", candidate.unknownQualityCount()),
            Map.entry("publicationRevision", candidate.publicationRevision()),
            Map.entry("publicationSource", candidate.publicationSource()),
            Map.entry(
                "publishedAt",
                candidate.publishedAt() == null
                    ? "LEGACY_UNKNOWN"
                    : candidate.publishedAt().toString()),
            Map.entry(
                "algorithmVersion",
                candidate.algorithmVersion() == null
                    ? "NOT_COMPUTED"
                    : candidate.algorithmVersion()),
            Map.entry(
                "configHash",
                candidate.configHash() == null ? "NOT_COMPUTED" : candidate.configHash()));
    return new NdviSelection("AVAILABLE", null, candidate, ref);
  }

  static NdviSelection selectCandidate(List<NdviCandidate> candidates, int targetSeasonYear) {
    if (candidates.isEmpty())
      return new NdviSelection(
          "UNAVAILABLE", "NO_PUBLISHED_SAME_SEASON_AS_OF_REFERENCE_DATE", null, null);
    List<NdviCandidate> targetYearCandidates =
        candidates.stream()
            .filter(candidate -> candidate.sourceSeasonYear() == targetSeasonYear)
            .toList();
    if (targetYearCandidates.size() > 1
        || (targetYearCandidates.isEmpty() && candidates.size() != 1))
      return new NdviSelection("UNAVAILABLE", "REPRESENTATIVE_SELECTION_AMBIGUOUS", null, null);
    NdviCandidate candidate =
        targetYearCandidates.isEmpty() ? candidates.get(0) : targetYearCandidates.get(0);
    return new NdviSelection("AVAILABLE", null, candidate, null);
  }

  private List<Map<String, Object>> sunlightSlots(
      String mountainId, Window window, int trailCount, boolean explicitAsOf) {
    List<Map<String, Object>> slots = new ArrayList<>();
    for (OffsetDateTime start = window.from();
        start.isBefore(window.to());
        start = start.plusHours(1)) {
      OffsetDateTime end = start.plusHours(1);
      SunlightWindowResponse result = explicitAsOf ? null : sunlight.window(mountainId, start, end);
      String slotStatus =
          explicitAsOf
              ? "HISTORICAL_STATE_UNAVAILABLE"
              : result.analysisId() == null
                  ? "NOT_COMPUTED"
                  : result.segments().size() == trailCount ? "AVAILABLE" : "PARTIAL";
      Map<String, Object> slot = new LinkedHashMap<>();
      slot.put("from", start.toString());
      slot.put("to", end.toString());
      slot.put("status", slotStatus);
      slot.put("analysisId", result == null ? null : result.analysisId());
      slot.put("terrainVersion", result == null ? null : result.terrainVersion());
      slot.put("segmentCount", result == null ? 0 : result.segments().size());
      if (explicitAsOf) slot.put("reason", "SUNLIGHT_PUBLICATION_HISTORY_UNAVAILABLE");
      slots.add(slot);
    }
    return slots;
  }

  private Map<String, Object> sourceRefs(
      String trailVersion,
      int trailCount,
      boolean explicitAsOf,
      NdviSelection ndvi,
      List<Map<String, Object>> sunlightSlots,
      WeatherSnapshot weatherSnapshot) {
    Map<String, Object> result = new LinkedHashMap<>();
    Map<String, Object> trails = new LinkedHashMap<>();
    trails.put("version", trailVersion);
    trails.put("segmentCount", trailCount);
    trails.put("status", explicitAsOf ? "CURRENT_ONLY" : (trailCount == 0 ? "EMPTY" : "READY"));
    if (explicitAsOf) trails.put("reason", "TRAIL_VERSION_HISTORY_UNAVAILABLE");
    result.put("trails", trails);
    result.put(
        "ndvi",
        ndvi.sourceRef() == null
            ? Map.of("status", ndvi.status(), "reason", ndvi.reason())
            : ndvi.sourceRef());
    Map<String, Object> sunlightRef = new LinkedHashMap<>();
    sunlightRef.put(
        "status",
        explicitAsOf
            ? "CURRENT_ONLY"
            : sunlightSlots.isEmpty() ? "POLICY_UNAPPROVED" : slotStatus(sunlightSlots));
    if (explicitAsOf) sunlightRef.put("reason", "SUNLIGHT_PUBLICATION_HISTORY_UNAVAILABLE");
    sunlightRef.put(
        "simulationDate",
        sunlightSlots.isEmpty()
            ? null
            : sunlightSlots.get(0).get("from").toString().substring(0, 10));
    sunlightRef.put("slotsExpected", sunlightSlots.size());
    sunlightRef.put(
        "slotsAvailable",
        sunlightSlots.stream().filter(slot -> slot.get("status").equals("AVAILABLE")).count());
    sunlightRef.put("slots", sunlightSlots);
    result.put("sunlight", sunlightRef);
    result.put("weather", weatherSnapshot);
    result.put("policy", Map.of("version", "UNAPPROVED", "status", "POLICY_UNAPPROVED"));
    return result;
  }

  private String status(
      int trailCount,
      NdviSelection ndvi,
      List<Map<String, Object>> slots,
      WeatherSnapshot weatherSnapshot,
      boolean explicitAsOf) {
    if (trailCount == 0) return "UNAVAILABLE";
    boolean sunlightReady =
        !slots.isEmpty() && slots.stream().allMatch(slot -> slot.get("status").equals("AVAILABLE"));
    boolean ndviQualityComplete =
        ndvi.candidate() != null
            && "VERIFIED".equals(ndvi.candidate().qualityMaskStatus())
            && ndvi.candidate().statsCount() == trailCount
            && ndvi.candidate().unknownQualityCount() == 0
            && "APPLIED".equalsIgnoreCase(ndvi.candidate().qualityStatus());
    if (ndviQualityComplete
        && sunlightReady
        && weatherSnapshot.status().equals("available")
        && !explicitAsOf) return "READY";
    return "PARTIAL";
  }

  private static String slotStatus(List<Map<String, Object>> slots) {
    long ready = slots.stream().filter(slot -> slot.get("status").equals("AVAILABLE")).count();
    if (ready == slots.size()) return "READY";
    if (ready == 0) return "NOT_COMPUTED";
    return "PARTIAL";
  }

  private static double number(tools.jackson.databind.JsonNode node, String field) {
    return node.path(field).isNumber() ? node.path(field).doubleValue() : 0;
  }

  private static Double nullableNumber(tools.jackson.databind.JsonNode node, String field) {
    return node.path(field).isNumber() ? node.path(field).doubleValue() : null;
  }

  private static Double mean(double weighted, double length) {
    return length <= 0 ? null : weighted / length;
  }

  private static Double ratio(double numerator, double denominator) {
    return denominator <= 0 ? null : numerator / denominator;
  }

  private static Window validateWindow(AnalysisSnapshotRequest request) {
    boolean simulation = request.simulationDate() != null;
    boolean from = request.from() != null;
    boolean to = request.to() != null;
    if (!(simulation == from && from == to))
      throw ApiException.badRequest("simulationDate, from and to must be supplied together");
    if (!simulation) return null;
    OffsetDateTime start = request.from().atZoneSameInstant(SEOUL).toOffsetDateTime();
    OffsetDateTime end = request.to().atZoneSameInstant(SEOUL).toOffsetDateTime();
    if (start.getMinute() != 0
        || start.getSecond() != 0
        || start.getNano() != 0
        || end.getMinute() != 0
        || end.getSecond() != 0
        || end.getNano() != 0
        || !start.isBefore(end)
        || Duration.between(start, end).toHours() < 1
        || Duration.between(start, end).toHours() > 24
        || !Duration.between(start, end)
            .equals(Duration.ofHours(Duration.between(start, end).toHours()))
        || !start.toLocalDate().equals(request.simulationDate())
        || !end.minusNanos(1).toLocalDate().equals(request.simulationDate()))
      throw ApiException.badRequest("Invalid simulation date or hourly window");
    return new Window(request.simulationDate(), start, end);
  }

  private static String trailVersion(List<TrailRef> trails) {
    StringBuilder value = new StringBuilder();
    for (TrailRef trail : trails) {
      value
          .append(trail.id())
          .append('|')
          .append(trail.sourceVersion())
          .append('|')
          .append(trail.geometrySignature())
          .append('|')
          .append(Double.toString(trail.lengthM()))
          .append('\n');
    }
    return digest(value.toString());
  }

  private static String digest(String value) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.NoSuchAlgorithmException exception) {
      throw new IllegalStateException(exception);
    }
  }

  private record Window(LocalDate simulationDate, OffsetDateTime from, OffsetDateTime to) {}

  record NdviSelection(
      String status, String reason, NdviCandidate candidate, Map<String, Object> sourceRef) {}
}
