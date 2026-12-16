package org.ridgelens.analysis.snapshot.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class SeasonCalendarTest {
  @Test
  void winterUsesFollowingSeasonYearAndSpringStartsOnMarchFirst() {
    assertEquals(
        new SeasonCalendar.SeasonContext("winter", 2027),
        SeasonCalendar.forDate(LocalDate.parse("2026-12-01"), null));
    assertEquals(
        new SeasonCalendar.SeasonContext("winter", 2027),
        SeasonCalendar.forDate(LocalDate.parse("2027-02-28"), null));
    assertEquals(
        new SeasonCalendar.SeasonContext("spring", 2027),
        SeasonCalendar.forDate(LocalDate.parse("2027-03-01"), null));
    assertEquals(
        new SeasonCalendar.SeasonContext("winter", 2028),
        SeasonCalendar.forDate(LocalDate.parse("2028-02-29"), null));
  }

  @Test
  void currentSeasonUsesKoreanDateAtUtcBoundary() {
    var clock = Clock.fixed(Instant.parse("2026-12-31T15:30:00Z"), ZoneOffset.UTC);
    assertEquals(
        new SeasonCalendar.SeasonContext("winter", 2027), SeasonCalendar.forCurrentDate(clock));
  }
}
