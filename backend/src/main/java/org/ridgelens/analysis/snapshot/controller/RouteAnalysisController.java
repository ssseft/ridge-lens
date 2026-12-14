package org.ridgelens.analysis.snapshot.controller;

import java.time.OffsetDateTime;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.service.RouteAnalysisService;
import org.ridgelens.analysis.snapshot.service.RouteAnalysisService.Card;
import org.ridgelens.analysis.snapshot.service.RouteAnalysisService.Conditions;
import org.ridgelens.analysis.snapshot.service.RouteAnalysisService.Sort;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/analysis-snapshots/{snapshotId}/routes")
@RequiredArgsConstructor
public class RouteAnalysisController {
  private final RouteAnalysisService analysis;

  @GetMapping
  public RouteAnalysisService.Listing list(
      @PathVariable UUID snapshotId,
      @RequestParam(required = false) UUID groupId,
      @RequestParam(required = false) OffsetDateTime departureAt,
      @RequestParam(required = false) Double speedKmh,
      @RequestParam(required = false) String contextId,
      @RequestParam(required = false) Card card,
      @RequestParam(required = false) Sort sort) {
    return analysis.list(
        snapshotId, new Conditions(groupId, departureAt, speedKmh, contextId), card, sort);
  }

  @GetMapping("/{routeId}")
  public RouteAnalysisService.Detail detail(
      @PathVariable UUID snapshotId,
      @PathVariable UUID routeId,
      @RequestParam(required = false) UUID groupId,
      @RequestParam(required = false) OffsetDateTime departureAt,
      @RequestParam(required = false) Double speedKmh,
      @RequestParam(required = false) String contextId,
      @RequestParam(required = false) Integer routeVersion) {
    return analysis.detail(
        snapshotId,
        new Conditions(groupId, departureAt, speedKmh, contextId),
        routeId,
        routeVersion);
  }
}
