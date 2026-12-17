package org.ridgelens.environment;

import java.time.LocalDate;
import java.util.List;
import org.ridgelens.environment.EnvironmentSelectionRequest.Scope;
import org.ridgelens.ndvi.repository.NdviRepository.PublishedSource;
import org.ridgelens.sunlight.dto.DailySunlightResponse.Raster;
import tools.jackson.databind.JsonNode;

public record EnvironmentSelectionResponse(
    String mountainId,
    Scope scope,
    String contextId,
    String trailSourceVersion,
    List<String> segmentIds,
    List<Segment> segments,
    int selectedSegments,
    double totalLengthM,
    String ndviSourceStatus,
    PublishedSource ndviSource,
    SunlightSource sunlightSource,
    Metric ndvi,
    Metric referenceNdvi,
    Metric sunlight,
    Double sunlightExposureFraction) {

  public record Observation(Double value, Double coverage, String status, Double referenceValue) {
    public Observation(Double value, Double coverage, String status) {
      this(value, coverage, status, null);
    }
  }

  public record Segment(String id, double lengthM, Observation ndvi, Observation sunlight) {}

  public record Metric(
      Double lengthWeightedMean,
      int validSegments,
      double validLengthM,
      Double validLengthRatio,
      String status,
      List<ValueLength> distribution) {}

  public record ValueLength(double value, double lengthM, double fractionOfValidLength) {}

  public record SunlightSource(
      LocalDate simulationDate,
      String timezone,
      String publicationStatus,
      String analysisId,
      Integer publicationRevision,
      Double daylightMinutes,
      JsonNode source,
      String rasterStatus,
      Raster raster) {}
}
