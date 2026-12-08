package org.ridgelens.ndvi.model;

import java.time.LocalDate;

public record SegmentNdviRow(
    LocalDate observedOn,
    String algorithmVersion,
    Double mean,
    Double numericRatio,
    Double validRatio,
    String qualityStatus,
    String meanStatus,
    int target,
    int inside,
    int numeric) {}
