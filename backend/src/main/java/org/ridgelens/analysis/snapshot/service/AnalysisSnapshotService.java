package org.ridgelens.analysis.snapshot.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
public class AnalysisSnapshotService {
  private final AnalysisSnapshotRepository repository;
  private final MountainService mountains;
  private final SunlightService sunlight;
  private final WeatherService weather;
  private final JsonMapper json;
  private final Clock clock;

  @Transactional(isolation = Isolation.REPEATABLE_READ)
  public AnalysisSnapshotResponse create(String mountainId, AnalysisSnapshotRequest input) {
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
    return response(requiredSnapshot(id));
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
        cards(),
        row.createdAt());
  }

  private List<AnalysisSnapshotResponse.Card> cards() {
    return List.of(
        new AnalysisSnapshotResponse.Card(
            "SNOW_INSPECTION", "UNAVAILABLE", "POLICY_UNAPPROVED", null),
        new AnalysisSnapshotResponse.Card(
            "LOW_SOLAR_ROUTE", "UNAVAILABLE", "NO_VERIFIED_ROUTES", null),
        new AnalysisSnapshotResponse.Card(
            "HIGH_SOLAR_ROUTE", "UNAVAILABLE", "NO_VERIFIED_ROUTES", null),
        new AnalysisSnapshotResponse.Card(
            "VEGETATION_ROUTE", "UNAVAILABLE", "NO_VERIFIED_ROUTES", null));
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
