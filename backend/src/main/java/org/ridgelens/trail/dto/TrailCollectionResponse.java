package org.ridgelens.trail.dto;

import java.time.LocalDate;
import java.util.List;
import tools.jackson.databind.JsonNode;

public record TrailCollectionResponse(
    String type, String sourceVersion, List<TrailFeature> features) {
  public record TrailFeature(
      String type, String id, JsonNode geometry, TrailProperties properties) {}

  public record TrailProperties(
      String mountainId,
      String name,
      double lengthM,
      String difficulty,
      String surface,
      LocalDate sourceReferenceDate) {}
}
