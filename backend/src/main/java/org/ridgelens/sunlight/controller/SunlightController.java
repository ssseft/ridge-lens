package org.ridgelens.sunlight.controller;

import java.io.IOException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.raster.controller.RasterContent;
import org.ridgelens.sunlight.dto.DailySunlightResponse;
import org.ridgelens.sunlight.dto.DailySunlightResponse.DateStatus;
import org.ridgelens.sunlight.dto.DailySunlightResponse.RasterView;
import org.ridgelens.sunlight.dto.SegmentSunlightResponse;
import org.ridgelens.sunlight.dto.SunlightWindowResponse;
import org.ridgelens.sunlight.service.DailySunlightService;
import org.ridgelens.sunlight.service.SunlightService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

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

  @GetMapping("/api/admin/mountains/{mountainId}/daily-sunlight/raster")
  public RasterView raster(
      @PathVariable String mountainId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return daily.raster(mountainId, date);
  }

  @GetMapping("/api/admin/mountains/{mountainId}/daily-sunlight/raster/content")
  public ResponseEntity<StreamingResponseBody> rasterContent(
      @PathVariable String mountainId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
      @RequestParam String analysisId,
      @RequestParam int revision,
      @RequestHeader HttpHeaders headers)
      throws IOException {
    var content = daily.content(mountainId, date, analysisId, revision);
    return RasterContent.response(content.file(), headers, content.sha256());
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
