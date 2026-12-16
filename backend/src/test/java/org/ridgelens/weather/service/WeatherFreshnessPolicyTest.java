package org.ridgelens.weather.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;

class WeatherFreshnessPolicyTest {
  private static final OffsetDateTime AS_OF = OffsetDateTime.parse("2026-12-16T12:00:00+09:00");

  @Test
  void classifiesImmediatelyBeforeAtAndAfterTheApprovedBoundary() {
    assertEquals(
        "LATEST", WeatherFreshnessPolicy.classify(AS_OF.minusMinutes(180).plusSeconds(1), AS_OF));
    assertEquals("LATEST", WeatherFreshnessPolicy.classify(AS_OF.minusMinutes(180), AS_OF));
    assertEquals(
        "STALE", WeatherFreshnessPolicy.classify(AS_OF.minusMinutes(180).minusSeconds(1), AS_OF));
  }

  @Test
  void doesNotAssessMissingOrFutureObservationTimes() {
    assertEquals("UNASSESSED", WeatherFreshnessPolicy.classify(null, AS_OF));
    assertEquals("UNASSESSED", WeatherFreshnessPolicy.classify(AS_OF.plusSeconds(1), AS_OF));
  }
}
