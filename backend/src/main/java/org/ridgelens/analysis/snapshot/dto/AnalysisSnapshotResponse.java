package org.ridgelens.analysis.snapshot.dto;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;

public record AnalysisSnapshotResponse(
    UUID snapshotId,
    String mountainId,
    String mountainName,
    LocalDate referenceDate,
    OffsetDateTime asOf,
    String season,
    int targetSeasonYear,
    LocalDate simulationDate,
    OffsetDateTime from,
    OffsetDateTime to,
    String status,
    String policyVersion,
    String defaultFocus,
    Summary summary,
    JsonNode sourceRefs,
    List<Card> cards,
    OffsetDateTime createdAt) {
  public record Summary(int totalSegments, String metricStatus) {}

  public record Card(
      String kind,
      String status,
      String reason,
      Object topCandidate,
      int eligibleCount,
      int totalCount,
      String rankingBasis,
      String policyVersion,
      String targetKind) {}
}
