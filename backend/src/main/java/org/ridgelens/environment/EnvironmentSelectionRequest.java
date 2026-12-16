package org.ridgelens.environment;

import java.time.LocalDate;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public record EnvironmentSelectionRequest(
    Scope scope,
    JsonNode segmentId,
    JsonNode aoi,
    UUID ndviAssetId,
    LocalDate simulationDate,
    String contextId) {
  public enum Scope {
    ALL,
    SEGMENT,
    AOI
  }
}
