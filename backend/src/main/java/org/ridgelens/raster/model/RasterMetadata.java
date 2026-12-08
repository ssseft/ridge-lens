package org.ridgelens.raster.model;

import java.time.LocalDate;
import java.util.UUID;

public record RasterMetadata(
    UUID id,
    String dataset,
    String version,
    String tile,
    LocalDate observedOn,
    String crs,
    double pixelSizeX,
    double pixelSizeY,
    Double noData,
    String footprint,
    int epsg,
    String storageKey,
    String sha256,
    String qualityStatus,
    String sourceLabel) {}
