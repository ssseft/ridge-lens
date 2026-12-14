package org.ridgelens.analysis.snapshot.dto;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

public record AnalysisSnapshotRequest(
    LocalDate referenceDate,
    String season,
    LocalDate simulationDate,
    OffsetDateTime from,
    OffsetDateTime to,
    OffsetDateTime asOf,
    UUID assetId) {}
