package org.ridgelens.analysis.snapshot.controller;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotRequest;
import org.ridgelens.analysis.snapshot.dto.AnalysisSnapshotResponse;
import org.ridgelens.analysis.snapshot.service.AnalysisSnapshotService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AnalysisSnapshotController {
  private final AnalysisSnapshotService service;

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
}
