package org.ridgelens.operations;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

record OperationRequest(
    Kind kind,
    String mountainId,
    UUID assetId,
    OffsetDateTime from,
    OffsetDateTime to,
    Draft draft,
    Boolean automaticPublication) {
  enum Kind {
    INTAKE,
    NDVI,
    SUNLIGHT
  }

  record Draft(
      String name,
      Double longitude,
      Double latitude,
      Double elevationM,
      JsonNode analysisArea,
      JsonNode stacSearchArea,
      String trailVersion,
      String encoding,
      List<Double> bounds,
      List<TrailFile> trails,
      List<DsmFile> dsm) {}

  record TrailFile(UUID fileId, String sourceCode) {}

  record DsmFile(UUID fileId, String source, String version, String verticalDatum) {}
}
