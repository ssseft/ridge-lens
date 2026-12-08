package org.ridgelens.hike.dto;

import java.time.OffsetDateTime;
import java.util.List;
import org.ridgelens.ndvi.dto.SegmentNdviResponse;
import org.ridgelens.raster.dto.RasterAssetResponse;
import org.ridgelens.sunlight.dto.SegmentSunlightResponse;
import org.ridgelens.weather.dto.WeatherResponse;

public record HikeContextResponse(
    Window hikeWindow,
    OffsetDateTime asOf,
    String mode,
    Vegetation vegetation,
    SegmentSunlightResponse sunlight,
    WeatherResponse weather,
    List<String> qualityReasons) {
  public record Window(OffsetDateTime from, OffsetDateTime to) {}

  public record Vegetation(RasterAssetResponse asset, SegmentNdviResponse stats) {}
}
