package org.ridgelens.hike.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.hike.dto.HikeContextResponse;
import org.ridgelens.hike.dto.HikeContextResponse.Vegetation;
import org.ridgelens.hike.dto.HikeContextResponse.Window;
import org.ridgelens.ndvi.service.NdviService;
import org.ridgelens.raster.service.RasterService;
import org.ridgelens.sunlight.service.SunlightService;
import org.ridgelens.weather.dto.WeatherResponse;
import org.ridgelens.weather.service.WeatherService;
import org.springframework.stereotype.Service;

@Service
public class HikeContextService {
  private final WeatherService weatherService;
  private final SunlightService sun;
  private final NdviService ndvi;
  private final RasterService assets;

  public HikeContextService(
      WeatherService weatherService, SunlightService sun, NdviService ndvi, RasterService assets) {
    this.weatherService = weatherService;
    this.sun = sun;
    this.ndvi = ndvi;
    this.assets = assets;
  }

  public HikeContextResponse context(
      String mountainId,
      long segmentId,
      OffsetDateTime from,
      OffsetDateTime to,
      OffsetDateTime asOf,
      UUID assetId,
      String season,
      Integer revision) {
    OffsetDateTime now = OffsetDateTime.now();
    if (!from.isBefore(to)
        || Duration.between(from, to).compareTo(Duration.ofDays(1)) > 0
        || (asOf != null && asOf.isAfter(now))) {
      throw ApiException.badRequest("Invalid hike window or asOf");
    }
    boolean replay = asOf != null;
    OffsetDateTime cutoff = replay ? asOf : now;
    var sunlight = sun.segment(mountainId, segmentId, from, to);
    List<String> reasons = new ArrayList<>();
    if (sunlight.analysisId() == null || sunlight.segment().meanSunMinutes() == null)
      reasons.add("sunlight_unavailable");
    var vegetation =
        assets.list(mountainId, "NDVI").stream()
            .filter(a -> assetId == null || a.assetId().equals(assetId.toString()))
            .filter(a -> season == null || a.season().equals(season))
            .filter(
                a ->
                    !replay
                        || !a.observedOn().isAfter(cutoff.atZoneSameInstant(SEOUL).toLocalDate()))
            .reduce((first, last) -> last)
            .map(
                a ->
                    new Vegetation(
                        a,
                        ndvi.ndvi(
                            mountainId,
                            segmentId,
                            UUID.fromString(a.assetId()),
                            revision == null ? a.revision() : revision)))
            .orElse(null);
    if (assetId != null && vegetation == null && !replay) {
      throw ApiException.notFound("NDVI asset not linked to this selection");
    }
    if (vegetation == null || vegetation.stats().mean() == null)
      reasons.add("vegetation_unavailable");
    WeatherResponse weather = weatherService.weather(mountainId, from, to, cutoff, replay);
    if (!weather.status().equals("ok")) reasons.add("weather_" + weather.status());
    return new HikeContextResponse(
        new Window(seoul(from), seoul(to)),
        seoul(cutoff),
        replay ? "weather_as_of" : (!to.isAfter(now) ? "retrospective" : "planning"),
        vegetation,
        sunlight,
        weather,
        reasons);
  }

  private static OffsetDateTime seoul(OffsetDateTime time) {
    return time.atZoneSameInstant(SEOUL).toOffsetDateTime();
  }
}
