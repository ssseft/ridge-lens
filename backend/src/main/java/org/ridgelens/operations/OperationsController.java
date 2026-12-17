package org.ridgelens.operations;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.admin.AdminSessions;
import org.ridgelens.raster.controller.RasterContent;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
class OperationsController {
  private final AnalysisJobs jobs;
  private final OperationFiles files;
  private final SourceIntake intake;
  private final AnalysisPublication publication;
  private final NdviRefreshRegistration ndviRefresh;
  private final JdbcTemplate db;

  @PostMapping(path = "/files", consumes = "application/octet-stream")
  OperationFiles.Uploaded upload(
      @RequestHeader("X-File-Name") String name, HttpServletRequest request) throws IOException {
    return files.upload(
        URLDecoder.decode(name, StandardCharsets.UTF_8),
        request.getContentLengthLong(),
        request.getInputStream(),
        AdminSessions.actor(request));
  }

  @GetMapping("/mountains/{mountain}/inputs")
  Inputs inputs(@PathVariable String mountain) {
    return new Inputs(
        db.queryForObject(
            "SELECT count(*) FROM trail_segments WHERE mountain_id=?", Integer.class, mountain),
        db.queryForList(
            "SELECT m.asset_id,a.observed_on,a.source_label,m.published FROM mountain_raster_assets m JOIN raster_assets a USING(asset_id) WHERE mountain_id=? ORDER BY observed_on",
            mountain),
        db.queryForList(
            "SELECT d.file_id,d.source,d.source_version,d.vertical_datum,f.original_name FROM mountain_dsm_files d JOIN source_files f ON f.id=d.file_id WHERE mountain_id=? ORDER BY f.original_name",
            mountain));
  }

  @PostMapping("/jobs")
  JobKey request(@RequestBody OperationRequest input, HttpServletRequest request) {
    return new JobKey(jobs.request(input, AdminSessions.actor(request)));
  }

  @PostMapping("/mountains/{mountain}/ndvi-refresh")
  JobKey refreshNdvi(
      @PathVariable String mountain,
      @RequestBody NdviRefreshRequest input,
      HttpServletRequest request) {
    return new JobKey(jobs.requestNdviRefresh(mountain, input, AdminSessions.actor(request)));
  }

  @GetMapping("/jobs")
  List<AnalysisJobs.Job> jobs() {
    return jobs.list();
  }

  @GetMapping("/jobs/page")
  AnalysisJobs.Page jobPage(
      @RequestParam(defaultValue = "") String mountain,
      @RequestParam(defaultValue = "jobs") String panel,
      @RequestParam(defaultValue = "0") int page) {
    return jobs.page(mountain, panel, page);
  }

  @GetMapping("/jobs/publication-summary")
  AnalysisPublication.Summary publicationSummary(@RequestParam(defaultValue = "") String mountain) {
    return publication.summary(mountain);
  }

  @GetMapping("/jobs/{id}/attempts")
  List<?> attempts(@PathVariable UUID id) {
    return jobs.attempts(id);
  }

  @PostMapping("/jobs/{id}/cancel")
  void cancel(@PathVariable UUID id) {
    jobs.action(id, "cancel");
  }

  @PostMapping("/jobs/{id}/retry")
  void retry(@PathVariable UUID id) {
    jobs.action(id, "retry");
  }

  @PostMapping("/jobs/{id}/register")
  void apply(@PathVariable UUID id) {
    intake.apply(id);
  }

  @PostMapping("/jobs/{id}/ndvi-refresh/register")
  NdviRefreshRegistration.Result registerNdviRefresh(
      @PathVariable UUID id, HttpServletRequest request) throws Exception {
    return ndviRefresh.register(id, AdminSessions.actor(request));
  }

  @GetMapping("/jobs/{id}/ndvi-refresh/raster-content")
  ResponseEntity<StreamingResponseBody> previewNdviRefresh(
      @PathVariable UUID id, @RequestHeader HttpHeaders headers) throws IOException {
    return RasterContent.response(ndviRefresh.previewPath(id), headers, null);
  }

  @PostMapping("/jobs/{id}/review")
  void review(@PathVariable UUID id, HttpServletRequest request) {
    publication.review(id, AdminSessions.actor(request));
  }

  @PostMapping("/jobs/{id}/ndvi-auto-publish")
  AnalysisPublication.Publication publishGeneratedNdvi(
      @PathVariable UUID id, HttpServletRequest request) {
    return publication.publishGeneratedNdvi(id, AdminSessions.actor(request));
  }

  @GetMapping("/jobs/{id}/publication")
  AnalysisPublication.Publication publication(@PathVariable UUID id) {
    return publication.state(id);
  }

  @GetMapping("/jobs/{id}/history")
  AnalysisPublication.ListHistory history(@PathVariable UUID id) {
    return publication.history(id);
  }

  @PostMapping("/jobs/{id}/publish")
  AnalysisPublication.Publication publish(
      @PathVariable UUID id, @RequestParam int expectedRevision, HttpServletRequest request) {
    return publication.publish(id, expectedRevision, AdminSessions.actor(request));
  }

  @PostMapping("/jobs/{id}/restore")
  AnalysisPublication.Publication restore(
      @PathVariable UUID id,
      @RequestParam int expectedRevision,
      @RequestParam int revision,
      HttpServletRequest request) {
    return publication.restore(id, expectedRevision, revision, AdminSessions.actor(request));
  }

  record JobKey(UUID id) {}

  record Inputs(int trailCount, List<?> assets, List<?> dsm) {}
}
