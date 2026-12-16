package org.ridgelens.weather.controller;

import lombok.RequiredArgsConstructor;
import org.ridgelens.weather.dto.LatestWeatherResponse;
import org.ridgelens.weather.service.WeatherService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class LatestWeatherController {
  private final WeatherService service;

  @GetMapping("/api/admin/mountains/{mountainId}/weather/latest")
  public LatestWeatherResponse latest(@PathVariable String mountainId) {
    return service.latest(mountainId);
  }
}
