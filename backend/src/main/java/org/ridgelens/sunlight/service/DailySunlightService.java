package org.ridgelens.sunlight.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.sunlight.dto.DailySunlightResponse;
import org.ridgelens.sunlight.dto.DailySunlightResponse.DateStatus;
import org.ridgelens.sunlight.dto.DailySunlightResponse.Segment;
import org.ridgelens.sunlight.dto.DailySunlightResponse.Summary;
import org.ridgelens.sunlight.repository.DailySunlightRepository;
import org.ridgelens.sunlight.repository.DailySunlightRepository.Day;
import org.ridgelens.sunlight.repository.DailySunlightRepository.Row;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class DailySunlightService {
  private final MountainService mountains;
  private final DailySunlightRepository repository;

  public List<DateStatus> dates(String mountain) {
    mountains.requireMountain(mountain);
    return repository.days(mountain, null).stream()
        .map(day -> new DateStatus(day.date(), day.status()))
        .toList();
  }

  public DailySunlightResponse detail(String mountain, LocalDate date) {
    mountains.requireMountain(mountain);
    var day =
        repository.days(mountain, date).stream()
            .findFirst()
            .orElse(new Day(date, "UNAVAILABLE", null, null, null));
    var from = date.atStartOfDay(SEOUL).toOffsetDateTime();
    var to = date.plusDays(1).atStartOfDay(SEOUL).toOffsetDateTime();
    String terrain = day.source() == null ? null : day.source().path("terrainVersion").asText();
    return summarize(mountain, day, repository.rows(mountain, from, to, day.analysisId(), terrain));
  }

  static DailySunlightResponse summarize(String mountain, Day day, List<Row> rows) {
    Double daylight = day.source() == null ? null : day.source().path("daylightMinutes").asDouble();
    var segments = new LinkedHashMap<String, Segment>();
    int valid = 0;
    double totalLength = 0;
    double validLength = 0;
    double weightedMinutes = 0;
    for (var row : rows) {
      totalLength += row.length();
      Double minutes = row.minutes();
      String quality = "UNAVAILABLE";
      if (daylight != null && minutes != null && minutes >= 0 && minutes <= daylight) {
        // The complete-day band has NoData wherever any required time sample is missing.
        // A partial buffer has no approved threshold for inclusion in the official average.
        if (Double.valueOf(1).equals(row.coverage())) {
          quality = "READY";
          valid++;
          validLength += row.length();
          weightedMinutes += minutes * row.length();
        } else {
          quality = "PARTIAL";
        }
      }
      if (!quality.equals("READY")) minutes = null;
      segments.put(
          row.id(),
          new Segment(row.length(), minutes, row.coverage(), fraction(minutes, daylight), quality));
    }
    Double mean = validLength > 0 ? weightedMinutes / validLength : null;
    var summary =
        new Summary(
            rows.size(),
            valid,
            totalLength,
            validLength,
            totalLength > 0 ? validLength / totalLength : null,
            mean,
            fraction(mean, daylight));
    String quality = valid == 0 ? "UNAVAILABLE" : valid == rows.size() ? "READY" : "PARTIAL";
    return new DailySunlightResponse(
        mountain,
        day.date(),
        SEOUL.getId(),
        day.status(),
        quality,
        day.analysisId(),
        day.revision(),
        daylight,
        day.analysisId() == null ? "UNAVAILABLE" : "NOT_REGISTERED",
        day.source(),
        summary,
        segments);
  }

  private static Double fraction(Double minutes, Double daylight) {
    return minutes == null || daylight == null || daylight <= 0 ? null : minutes / daylight;
  }
}
