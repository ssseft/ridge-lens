package org.ridgelens.sunlight.dto;

import java.time.LocalDate;
import java.util.Map;
import tools.jackson.databind.JsonNode;

public record DailySunlightResponse(
    String mountainId,
    LocalDate simulationDate,
    String timezone,
    String publicationStatus,
    String qualityStatus,
    String analysisId,
    Integer publicationRevision,
    Double daylightMinutes,
    String rasterStatus,
    Raster raster,
    JsonNode source,
    Summary summary,
    Map<String, Segment> segments) {

  public record DateStatus(LocalDate simulationDate, String publicationStatus) {}

  public record Raster(String contentUrl, JsonNode metadata) {}

  public record RasterView(
      String mountainId,
      LocalDate simulationDate,
      String publicationStatus,
      String analysisId,
      Integer publicationRevision,
      String rasterStatus,
      Raster raster,
      JsonNode source) {}

  public record Summary(
      int totalSegments,
      int validSegments,
      double totalLengthM,
      double validLengthM,
      Double validLengthRatio,
      Double meanSunMinutes,
      Double exposureFraction) {}

  public record Segment(
      double lengthM,
      Double dailySunMinutes,
      Double coverage,
      Double exposureFraction,
      String qualityStatus) {}
}
