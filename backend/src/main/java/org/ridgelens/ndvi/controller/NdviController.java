package org.ridgelens.ndvi.controller;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.ndvi.dto.SegmentNdviResponse;
import org.ridgelens.ndvi.service.NdviService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class NdviController {
  private final NdviService service;

  @GetMapping("/api/mountains/{mountainId}/trails/{segmentId}/ndvi")
  public SegmentNdviResponse ndvi(
      @PathVariable("mountainId") String mountainId,
      @PathVariable("segmentId") long segmentId,
      @RequestParam("assetId") UUID assetId,
      @RequestParam(name = "revision", required = false) Integer revision) {
    return service.ndvi(mountainId, segmentId, assetId, revision);
  }
}
