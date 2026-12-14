package org.ridgelens.analysis.snapshot.controller;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotRequest;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotResponse;
import org.ridgelens.analysis.snapshot.service.AnalysisSnapshotRankingService;
import org.ridgelens.analysis.snapshot.service.AnalysisSnapshotService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AnalysisSnapshotController {
  private final AnalysisSnapshotService service;
  private final AnalysisSnapshotRankingService rankingService;

  @PostMapping("/mountains/{mountainId}/analysis-snapshots")
  public AnalysisSnapshotResponse create(
      @PathVariable String mountainId,
      @RequestBody(required = false) AnalysisSnapshotRequest request) {
    return service.create(mountainId, request);
  }

  @GetMapping("/analysis-snapshots/{snapshotId}")
  public AnalysisSnapshotResponse get(@PathVariable UUID snapshotId) {
    return service.get(snapshotId);
  }

  @GetMapping("/analysis-snapshots/{snapshotId}/summary")
  public java.util.Map<String, Object> summary(@PathVariable UUID snapshotId) {
    return service.summary(snapshotId);
  }

  @GetMapping("/analysis-snapshots/{snapshotId}/rankings")
  public java.util.Map<String, Object> rankings(
      @PathVariable UUID snapshotId,
      @RequestParam String cardKind,
      @RequestParam(defaultValue = "10") int limit,
      @RequestParam(defaultValue = "0") int offset) {
    if (limit < 1 || limit > 100 || offset < 0)
      throw org.ridgelens.global.error.ApiException.badRequest("Invalid page bounds");
    return rankingService.rankings(snapshotId, cardKind, limit, offset);
  }

  @PostMapping("/analysis-snapshots/{snapshotId}/metrics")
  public java.util.Map<String, Object> aggregate(@PathVariable UUID snapshotId) {
    return service.aggregate(snapshotId);
  }

  @GetMapping("/analysis-snapshots/{snapshotId}/segments")
  public java.util.Map<String, Object> segments(
      @PathVariable UUID snapshotId,
      @RequestParam(defaultValue = "100") int limit,
      @RequestParam(defaultValue = "0") int offset) {
    if (limit < 1 || limit > 1000 || offset < 0)
      throw org.ridgelens.global.error.ApiException.badRequest("Invalid page bounds");
    return service.segments(snapshotId, limit, offset);
  }

  @GetMapping("/analysis-snapshots/{snapshotId}/segments/{segmentId}")
  public java.util.Map<String, Object> segment(
      @PathVariable UUID snapshotId, @PathVariable long segmentId) {
    return service.segment(snapshotId, segmentId);
  }
}
