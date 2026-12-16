package org.ridgelens.analysis.snapshot.service;

import java.time.LocalDate;
import org.ridgelens.global.error.ApiException;

public final class SeasonCalendar {
  private SeasonCalendar() {}

  public static SeasonContext forDate(LocalDate date, String requestedSeason) {
    String season = requestedSeason == null ? seasonAt(date) : requestedSeason;
    if (!java.util.Set.of("spring", "summer", "autumn", "winter").contains(season))
      throw ApiException.badRequest("Invalid season");
    int year = date.getYear() + (season.equals("winter") && date.getMonthValue() == 12 ? 1 : 0);
    return new SeasonContext(season, year);
  }

  public static SeasonContext forCurrentDate(java.time.Clock clock) {
    LocalDate today = LocalDate.now(clock.withZone(org.ridgelens.global.time.ServiceTime.SEOUL));
    return forDate(today, null);
  }

  private static String seasonAt(LocalDate date) {
    return switch (date.getMonthValue()) {
      case 3, 4, 5 -> "spring";
      case 6, 7, 8 -> "summer";
      case 9, 10, 11 -> "autumn";
      default -> "winter";
    };
  }

  public record SeasonContext(String season, int seasonYear) {}
}
