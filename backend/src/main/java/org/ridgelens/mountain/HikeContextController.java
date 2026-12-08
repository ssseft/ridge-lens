package org.ridgelens.mountain;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class HikeContextController {
  private final WeatherStore store;
  private final SunlightController sun;
  private final TrailController trails;
  private final RasterAssetController assets;

  HikeContextController(
      WeatherStore store,
      SunlightController sun,
      TrailController trails,
      RasterAssetController assets) {
    this.store = store;
    this.sun = sun;
    this.trails = trails;
    this.assets = assets;
  }

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/context")
  Context context(
      @PathVariable String mountainId,
      @PathVariable long segmentId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to,
      @RequestParam(required = false) OffsetDateTime asOf,
      @RequestParam(required = false) UUID assetId,
      @RequestParam(required = false) String season) {
    OffsetDateTime now = OffsetDateTime.now();
    if (!from.isBefore(to)
        || Duration.between(from, to).compareTo(Duration.ofDays(1)) > 0
        || (asOf != null && asOf.isAfter(now))) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid hike window or asOf");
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
                        || !a.observedOn()
                            .isAfter(cutoff.atZoneSameInstant(KmaWeather.SEOUL).toLocalDate()))
            .reduce((first, last) -> last)
            .map(
                a ->
                    new Vegetation(
                        a, trails.ndvi(mountainId, segmentId, UUID.fromString(a.assetId()))))
            .orElse(null);
    if (assetId != null && vegetation == null && !replay) {
      throw new ResponseStatusException(
          HttpStatus.NOT_FOUND, "NDVI asset not linked to this selection");
    }
    if (vegetation == null || vegetation.stats().mean() == null)
      reasons.add("vegetation_unavailable");
    Weather weather = weather(store.source(mountainId), from, to, cutoff, replay);
    if (!weather.status().equals("ok")) reasons.add("weather_" + weather.status());
    return new Context(
        new Window(seoul(from), seoul(to)),
        seoul(cutoff),
        replay ? "weather_as_of" : (!to.isAfter(now) ? "retrospective" : "planning"),
        vegetation,
        sunlight,
        weather,
        reasons);
  }

  private Weather weather(
      WeatherStore.Source source,
      OffsetDateTime from,
      OffsetDateTime to,
      OffsetDateTime cutoff,
      boolean replay) {
    boolean historical = !to.isAfter(cutoff);
    String kind = historical ? "observation" : "forecast";
    String code =
        historical
            ? (source.stationId() == null ? null : source.stationId().toString())
            : source.grid().code();
    if (code == null)
      return new Weather("KMA", kind, null, source, "source_unmapped", null, List.of());
    var readings = store.readings(kind, code, from, to, cutoff, replay);
    var attempt = store.lastAttempt(kind, code, from, to, cutoff);
    String status = readings.isEmpty() ? "not_available" : "ok";
    if (attempt != null && !List.of("ok", "no_data").contains(attempt.status()))
      status = attempt.status();
    return new Weather("KMA", kind, code, source, status, attempt, summarize(readings, from, to));
  }

  static List<Measure> summarize(
      List<WeatherStore.Reading> readings, OffsetDateTime from, OffsetDateTime to) {
    List<Measure> measures = new ArrayList<>();
    for (String element : List.of("temperature", "rain", "fresh_snow", "snow_depth")) {
      var samples =
          readings.stream()
              .filter(r -> r.element().equals(element))
              .filter(
                  r ->
                      r.durationMinutes() == 0
                          ? r.validAt().isBefore(to)
                          : r.validAt().isAfter(from)
                              && !r.validAt().minusMinutes(r.durationMinutes()).isBefore(from))
              .sorted(Comparator.comparing(WeatherStore.Reading::validAt))
              .toList();
      if (samples.isEmpty()) {
        measures.add(new Measure(element, null, null, "no_sample_in_window", samples));
        continue;
      }
      var valid = samples.stream().filter(r -> r.value() != null).toList();
      Double value = null;
      String status = "missing";
      if (element.equals("temperature") && !valid.isEmpty()) {
        value = valid.stream().mapToDouble(WeatherStore.Reading::value).average().orElseThrow();
        status = "sample_mean";
      } else if (element.equals("snow_depth") && !valid.isEmpty()) {
        value = valid.get(valid.size() - 1).value();
        status = "latest_in_window";
      } else if (samples.get(0).durationMinutes() > 0) {
        OffsetDateTime cursor = from;
        double total = 0;
        for (var sample : valid) {
          if (!cursor.isEqual(sample.validAt().minusMinutes(sample.durationMinutes()))) break;
          total += sample.value();
          cursor = sample.validAt();
        }
        if (cursor.isEqual(to)) {
          value = total;
          status = "window_total";
        } else {
          status =
              samples.stream().anyMatch(r -> r.status().equals("range"))
                  ? "range"
                  : "incomplete_window";
        }
      }
      measures.add(new Measure(element, value, samples.get(0).unit(), status, samples));
    }
    return measures;
  }

  private static OffsetDateTime seoul(OffsetDateTime time) {
    return time.atZoneSameInstant(KmaWeather.SEOUL).toOffsetDateTime();
  }

  record Measure(
      String element,
      Double value,
      String unit,
      String status,
      List<WeatherStore.Reading> samples) {}

  record Weather(
      String provider,
      String kind,
      String sourceCode,
      WeatherStore.Source source,
      String status,
      WeatherStore.Attempt lastAttempt,
      List<Measure> measures) {}

  record Window(OffsetDateTime from, OffsetDateTime to) {}

  record Vegetation(RasterAssetController.RasterAsset asset, TrailController.SegmentNdvi stats) {}

  record Context(
      Window hikeWindow,
      OffsetDateTime asOf,
      String mode,
      Vegetation vegetation,
      SunlightController.SegmentWindow sunlight,
      Weather weather,
      List<String> qualityReasons) {}
}
