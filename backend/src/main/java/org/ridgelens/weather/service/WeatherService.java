package org.ridgelens.weather.service;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.weather.dto.WeatherReadingResponse;
import org.ridgelens.weather.dto.WeatherResponse;
import org.ridgelens.weather.dto.WeatherResponse.Measure;
import org.ridgelens.weather.model.WeatherSnapshot;
import org.ridgelens.weather.repository.WeatherRepository;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class WeatherService {
  private final WeatherRepository store;

  public WeatherSnapshot snapshot(String mountainId, OffsetDateTime asOf, boolean explicitAsOf) {
    return store.snapshot(mountainId, asOf, explicitAsOf);
  }

  public WeatherResponse weather(
      String mountainId,
      OffsetDateTime from,
      OffsetDateTime to,
      OffsetDateTime cutoff,
      boolean replay) {
    var source = store.source(mountainId);
    boolean historical = !to.isAfter(cutoff);
    String kind = historical ? "observation" : "forecast";
    String code =
        historical
            ? (source.stationId() == null ? null : source.stationId().toString())
            : source.grid().code();
    if (code == null)
      return new WeatherResponse("KMA", kind, null, source, "source_unmapped", null, List.of());
    var readings = store.readings(kind, code, from, to, cutoff, replay);
    var attempt = store.lastAttempt(kind, code, from, to, cutoff);
    String status = readings.isEmpty() ? "not_available" : "ok";
    if (attempt != null && !List.of("ok", "no_data").contains(attempt.status()))
      status = attempt.status();
    return new WeatherResponse(
        "KMA", kind, code, source, status, attempt, summarize(readings, from, to));
  }

  public static List<Measure> summarize(
      List<WeatherReadingResponse> readings, OffsetDateTime from, OffsetDateTime to) {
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
              .sorted(Comparator.comparing(WeatherReadingResponse::validAt))
              .toList();
      if (samples.isEmpty()) {
        measures.add(new Measure(element, null, null, "no_sample_in_window", samples));
        continue;
      }
      var valid = samples.stream().filter(r -> r.value() != null).toList();
      Double value = null;
      String status = "missing";
      if (element.equals("temperature") && !valid.isEmpty()) {
        value = valid.stream().mapToDouble(WeatherReadingResponse::value).average().orElseThrow();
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
}
