package org.ridgelens.hike.controller;

import java.time.OffsetDateTime;
import java.util.UUID;
import org.ridgelens.hike.dto.HikeContextResponse;
import org.ridgelens.hike.service.HikeContextService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class HikeContextController {
  private final HikeContextService service;

  public HikeContextController(HikeContextService service) {
    this.service = service;
  }

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/context")
  public HikeContextResponse context(
      @PathVariable String mountainId,
      @PathVariable long segmentId,
      @RequestParam OffsetDateTime from,
      @RequestParam OffsetDateTime to,
      @RequestParam(required = false) OffsetDateTime asOf,
      @RequestParam(required = false) UUID assetId,
      @RequestParam(required = false) String season,
      @RequestParam(required = false) Integer revision) {
    return service.context(mountainId, segmentId, from, to, asOf, assetId, season, revision);
  }
}
