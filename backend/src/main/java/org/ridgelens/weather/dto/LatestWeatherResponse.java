package org.ridgelens.weather.dto;

import java.time.OffsetDateTime;
import java.util.List;

public record LatestWeatherResponse(
    String mountainId,
    String provider,
    String status,
    String freshnessStatus,
    OffsetDateTime asOf,
    Station station,
    OffsetDateTime latestObservedAt,
    Long latestAgeMinutes,
    Attempt lastCollection,
    List<String> supportedElements,
    List<Element> elements) {
  public record Station(
      Integer id,
      String name,
      Double elevationM,
      Double distanceM,
      boolean overridden,
      String selectionReason) {}

  public record Attempt(String status, OffsetDateTime attemptedAt) {}

  public record Element(
      String element,
      Double value,
      String unit,
      String sampleStatus,
      OffsetDateTime observedAt,
      OffsetDateTime fetchedAt,
      int accumulationMinutes,
      OffsetDateTime accumulationStart,
      Long ageMinutes,
      String freshnessStatus,
      String rangeLabel) {}
}
