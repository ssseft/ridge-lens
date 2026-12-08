package org.ridgelens.sunlight.controller;

import java.time.OffsetDateTime;
import org.ridgelens.sunlight.dto.SegmentSunlightResponse;
import org.ridgelens.sunlight.dto.SunlightWindowResponse;
import org.ridgelens.sunlight.service.SunlightService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class SunlightController {
  private final SunlightService service;

  public SunlightController(SunlightService service) {
    this.service = service;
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
