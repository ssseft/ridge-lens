package org.ridgelens.ndvi.dto;

import java.time.LocalDate;
import java.util.UUID;

public record SegmentNdviResponse(
    UUID assetId,
    LocalDate observedOn,
    String algorithmVersion,
    Double mean,
    Double numericRatio,
    Double validRatio,
    String qualityStatus,
    String status) {}
