package org.ridgelens.weather.model;

import java.time.OffsetDateTime;

public record WeatherSnapshot(
    String status,
    String sourceMappingStatus,
    Integer stationId,
    String forecastGrid,
    Reading observation,
    Reading forecast,
    Attempt observationAttempt,
    Attempt forecastAttempt) {
  public record Reading(
      String sampleId,
      OffsetDateTime issuedAt,
      OffsetDateTime validAt,
      OffsetDateTime collectedAt) {}

  public record Attempt(String status, OffsetDateTime attemptedAt) {}
}
