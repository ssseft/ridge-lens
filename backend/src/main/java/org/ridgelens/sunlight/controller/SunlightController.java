package org.ridgelens.sunlight.controller;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.sunlight.dto.DailySunlightResponse;
import org.ridgelens.sunlight.dto.DailySunlightResponse.DateStatus;
import org.ridgelens.sunlight.dto.SegmentSunlightResponse;
import org.ridgelens.sunlight.dto.SunlightWindowResponse;
import org.ridgelens.sunlight.service.DailySunlightService;
import org.ridgelens.sunlight.service.SunlightService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class SunlightController {
  private final SunlightService service;
  private final DailySunlightService daily;

  @GetMapping("/api/admin/mountains/{mountainId}/daily-sunlight/dates")
  public List<DateStatus> dates(@PathVariable String mountainId) {
    return daily.dates(mountainId);
  }

  @GetMapping("/api/admin/mountains/{mountainId}/daily-sunlight")
  public DailySunlightResponse daily(
      @PathVariable String mountainId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return daily.detail(mountainId, date);
  }

  @GetMapping("/api/mountains/{mountainId}/trails/sunlight")
  public SunlightWindowResponse window(
      @PathVariable String mountainId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to) {
    return service.window(mountainId, from, to);
  }

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/sunlight")
  public SegmentSunlightResponse segment(
      @PathVariable String mountainId,
      @PathVariable long segmentId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to) {
    return service.segment(mountainId, segmentId, from, to);
  }
}
