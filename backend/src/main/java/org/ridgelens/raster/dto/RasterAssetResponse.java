package org.ridgelens.raster.dto;

import java.time.LocalDate;

public record RasterAssetResponse(
    String assetId,
    LocalDate observedOn,
    String season,
    int seasonYear,
    String source,
    String qualityStatus,
    String url,
    int revision) {}
