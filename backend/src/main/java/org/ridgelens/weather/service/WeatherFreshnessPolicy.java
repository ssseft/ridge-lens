package org.ridgelens.weather.service;

import java.time.Duration;
import java.time.OffsetDateTime;

public final class WeatherFreshnessPolicy {
  public static final long MAX_AGE_MINUTES = 180;
  private static final Duration MAX_AGE = Duration.ofMinutes(MAX_AGE_MINUTES);

  private WeatherFreshnessPolicy() {}

  public static String classify(OffsetDateTime observedAt, OffsetDateTime asOf) {
    if (observedAt == null || asOf == null || observedAt.isAfter(asOf)) return "UNASSESSED";
    return Duration.between(observedAt, asOf).compareTo(MAX_AGE) <= 0 ? "LATEST" : "STALE";
  }
}
