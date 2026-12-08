package org.ridgelens.weather.dto;

import java.util.List;
import org.ridgelens.weather.model.MountainWeatherSource;

public record WeatherResponse(
    String provider,
    String kind,
    String sourceCode,
    MountainWeatherSource source,
    String status,
    WeatherAttemptResponse lastAttempt,
    List<Measure> measures) {
  public record Measure(
      String element,
      Double value,
      String unit,
      String status,
      List<WeatherReadingResponse> samples) {}
}
