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
    String contextId,
    String ndviSeason,
    Integer ndviSeasonYear) {
  public enum Scope {
    ALL,
    SEGMENT,
    AOI
  }
}
