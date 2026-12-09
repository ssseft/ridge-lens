package org.ridgelens.raster.model;

import java.time.LocalDate;

public record RasterAssetRow(
    String assetId,
    LocalDate observedOn,
    String season,
    int seasonYear,
    String source,
    String qualityStatus,
    int revision) {}
