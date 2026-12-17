package org.ridgelens.environment;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.ridgelens.environment.EnvironmentSelectionRequest.Scope;
import org.ridgelens.environment.EnvironmentSelectionResponse.Metric;
import org.ridgelens.environment.EnvironmentSelectionResponse.Observation;
import org.ridgelens.environment.EnvironmentSelectionResponse.Segment;
import org.ridgelens.environment.EnvironmentSelectionResponse.SunlightSource;
import org.ridgelens.environment.EnvironmentSelectionResponse.ValueLength;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.ndvi.repository.NdviRepository;
import org.ridgelens.ndvi.repository.NdviRepository.PublishedSource;
import org.ridgelens.ndvi.repository.NdviRepository.SelectionRow;
import org.ridgelens.sunlight.dto.DailySunlightResponse;
import org.ridgelens.sunlight.service.DailySunlightService;
import org.ridgelens.trail.repository.TrailRepository;
import org.ridgelens.trail.repository.TrailRepository.Selection;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
@RequiredArgsConstructor
class EnvironmentSelectionService {
  private final MountainService mountains;
  private final TrailRepository trails;
  private final NdviRepository ndvi;
  private final DailySunlightService sunlight;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public EnvironmentSelectionResponse select(String mountain, EnvironmentSelectionRequest request) {
    validate(request);
    Long segmentId = request.scope() == Scope.SEGMENT ? segmentId(request.segmentId()) : null;
    String polygon = request.scope() == Scope.AOI ? AoiPolygon.validate(request.aoi()) : null;
    mountains.requireMountain(mountain);
    var selected = trails.select(mountain, segmentId, polygon);
    if (segmentId != null && selected.isEmpty())
      throw ApiException.notFound("Trail segment not found");

    var ids = selected.stream().map(Selection::id).toList();
    var trailVersion = trails.sourceVersion(mountain);
    var ndviSource =
        request.ndviAssetId() == null
            ? null
            : ndvi.selectionSource(
                mountain, request.ndviAssetId(), trails.analysisSignature(mountain));
    boolean seasonMismatch =
        ndviSource != null
            && ((request.ndviSeason() != null && !request.ndviSeason().equals(ndviSource.season()))
                || (request.ndviSeasonYear() != null
                    && request.ndviSeasonYear() != ndviSource.seasonYear()));
    if (seasonMismatch) ndviSource = null;
    String ndviStatus =
        seasonMismatch
            ? "SEASON_MISMATCH"
            : ndviSource != null
                ? ndviSource.status()
                : request.ndviAssetId() == null
                    ? request.ndviSeason() == null ? "NOT_REQUESTED" : "UNAVAILABLE"
                    : "UNAVAILABLE";
    var daily =
        request.simulationDate() == null
            ? null
            : sunlight.detail(mountain, request.simulationDate(), ids);
    var sunSource = sunlightSource(daily);
    String context = context(mountain, trailVersion, request, ndviSource, ndviStatus, sunSource);
    if (request.contextId() != null && !context.equals(request.contextId()))
      throw ApiException.conflict("Environment analysis sources changed");

    var ndviRows =
        ndvi.selectionRows(mountain, ndviSource, ids).stream()
            .collect(Collectors.toMap(SelectionRow::id, Function.identity()));
    var segments =
        selected.stream()
            .map(
                trail -> {
                  String id = Long.toString(trail.id());
                  var sun = daily == null ? null : daily.segments().get(id);
                  return new Segment(
                      id,
                      trail.lengthM(),
                      ndviObservation(ndviRows.get(trail.id()), ndviStatus),
                      sun == null
                          ? new Observation(null, null, "UNAVAILABLE")
                          : new Observation(
                              sun.dailySunMinutes(), sun.coverage(), sun.qualityStatus()));
                })
            .toList();
    double length = segments.stream().mapToDouble(Segment::lengthM).reduce(0d, Double::sum);
    return new EnvironmentSelectionResponse(
        mountain,
        request.scope(),
        context,
        trailVersion,
        segments.stream().map(Segment::id).toList(),
        segments,
        segments.size(),
        length,
        ndviStatus,
        ndviSource,
        sunSource,
        summarize(segments, Segment::ndvi, length),
        "REFERENCE_ONLY".equals(ndviStatus)
            ? summarize(segments, Segment::ndvi, length, true)
            : null,
        summarize(segments, Segment::sunlight, length),
        daily == null ? null : daily.summary().exposureFraction());
  }

  private static void validate(EnvironmentSelectionRequest request) {
    if (request == null || request.scope() == null)
      throw ApiException.badRequest("Selection scope is required");
    boolean hasAoi = request.aoi() != null && !request.aoi().isNull();
    boolean hasSegment = request.segmentId() != null && !request.segmentId().isNull();
    if (hasAoi != (request.scope() == Scope.AOI)
        || hasSegment != (request.scope() == Scope.SEGMENT))
      throw ApiException.badRequest("Provide only the geometry or ID for the selected scope");
    if (request.simulationDate() != null
        && (request.simulationDate().getYear() < 1 || request.simulationDate().getYear() > 9999))
      throw ApiException.badRequest("Invalid simulation date");
    if (request.ndviSeason() != null
        && !List.of("spring", "summer", "autumn", "winter").contains(request.ndviSeason()))
      throw ApiException.badRequest("Invalid NDVI season");
    if ((request.ndviSeason() == null) != (request.ndviSeasonYear() == null))
      throw ApiException.badRequest("NDVI season and season year must be selected together");
    if (request.ndviSeasonYear() != null
        && (request.ndviSeasonYear() < 1 || request.ndviSeasonYear() > 9999))
      throw ApiException.badRequest("Invalid NDVI season year");
  }

  private static long segmentId(JsonNode id) {
    if (id.isTextual() && id.asText().matches("[1-9][0-9]{0,18}")) {
      try {
        return Long.parseLong(id.asText());
      } catch (NumberFormatException e) {
        throw ApiException.badRequest("Invalid segment ID");
      }
    }
    throw ApiException.badRequest("Invalid segment ID");
  }

  static Observation ndviObservation(SelectionRow row, String sourceStatus) {
    if (row == null)
      return new Observation(
          null, null, "READY".equals(sourceStatus) ? "UNAVAILABLE" : sourceStatus);
    Double value = row.mean();
    if (value == null || value < -1 || value > 1 || !Double.isFinite(value))
      return new Observation(null, row.coverage(), "UNAVAILABLE");
    if ("REFERENCE_ONLY".equals(sourceStatus)
        && "unknown".equals(row.quality())
        && "provisional".equals(row.meanStatus()))
      return new Observation(null, null, "REFERENCE_ONLY", value);
    if ("READY".equals(sourceStatus)
        && "verified".equalsIgnoreCase(row.quality())
        && "verified".equalsIgnoreCase(row.meanStatus()))
      return new Observation(value, row.coverage(), "READY");
    return new Observation(null, row.coverage(), "REFERENCE_ONLY");
  }

  static Metric summarize(
      List<Segment> segments, Function<Segment, Observation> measure, double totalLength) {
    return summarize(segments, measure, totalLength, false);
  }

  static Metric summarize(
      List<Segment> segments,
      Function<Segment, Observation> measure,
      double totalLength,
      boolean reference) {
    double valid = 0;
    double weighted = 0;
    int count = 0;
    Map<Double, Double> distribution = new TreeMap<>();
    for (var segment : segments) {
      var observation = measure.apply(segment);
      var value = reference ? observation.referenceValue() : observation.value();
      if (value == null) continue;
      double length = segment.lengthM();
      valid += length;
      weighted += length * value;
      count++;
      distribution.merge(value == 0 ? 0d : value, length, Double::sum);
    }
    double validLength = valid;
    var values =
        distribution.entrySet().stream()
            .map(
                entry ->
                    new ValueLength(
                        entry.getKey(), entry.getValue(), entry.getValue() / validLength))
            .toList();
    return new Metric(
        valid > 0 ? weighted / valid : null,
        count,
        valid,
        totalLength > 0 ? valid / totalLength : null,
        count == 0
            ? "UNAVAILABLE"
            : reference ? "REFERENCE_ONLY" : count == segments.size() ? "READY" : "PARTIAL",
        values);
  }

  private static SunlightSource sunlightSource(DailySunlightResponse daily) {
    return daily == null
        ? null
        : new SunlightSource(
            daily.simulationDate(),
            daily.timezone(),
            daily.publicationStatus(),
            daily.analysisId(),
            daily.publicationRevision(),
            daily.daylightMinutes(),
            daily.source(),
            daily.rasterStatus(),
            daily.raster());
  }

  private static String context(
      String mountain,
      String trailVersion,
      EnvironmentSelectionRequest request,
      PublishedSource ndvi,
      String ndviStatus,
      SunlightSource sun) {
    var data =
        String.join(
            "/",
            mountain,
            trailVersion,
            Objects.toString(request.ndviAssetId(), ""),
            Objects.toString(request.ndviSeason(), ""),
            Objects.toString(request.ndviSeasonYear(), ""),
            ndviStatus,
            ndvi == null ? "" : Integer.toString(ndvi.publicationRevision()),
            ndvi == null ? "" : Objects.toString(ndvi.algorithmVersion(), ""),
            ndvi == null ? "" : Objects.toString(ndvi.configHash(), ""),
            ndvi == null ? "" : ndvi.sha256(),
            Objects.toString(request.simulationDate(), ""),
            sun == null ? "" : sun.publicationStatus(),
            sun == null ? "" : Objects.toString(sun.analysisId(), ""),
            sun == null ? "" : Objects.toString(sun.publicationRevision(), ""));
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}
