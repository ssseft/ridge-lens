package org.ridgelens.stac.controller;

import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.ridgelens.stac.service.StacService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class StacController {
  private final StacService service;

  @GetMapping("/api/mountains/{mountainId}/stac-items")
  public Object search(
      @PathVariable String mountainId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
      @RequestParam(defaultValue = "20") int limit,
      @RequestParam(defaultValue = "0") int offset,
      @RequestParam(required = false) Integer maxCloud) {
    return service.cached(mountainId, start, end, limit, offset, maxCloud);
  }

  @PostMapping("/api/admin/mountains/{mountainId}/stac-items")
  public Object collect(
      @PathVariable String mountainId,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
      @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end,
      @RequestParam(required = false) Integer maxCloud) {
    return service.collect(mountainId, start, end, maxCloud);
  }
}
