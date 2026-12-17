package org.ridgelens.operations;

import java.nio.file.Path;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.raster.service.RasterService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.node.ObjectNode;

@Service
@RequiredArgsConstructor
class NdviRefreshRegistration {
  private final JdbcTemplate db;
  private final AnalysisJobs jobs;
  private final OperationResults results;
  private final RasterService rasters;

  @Transactional
  Result register(UUID id, String actor) throws Exception {
    var job = jobs.get(id, true);
    if (!job.kind().equals("NDVI_REFRESH"))
      throw ApiException.badRequest("Expected an NDVI refresh job");
    if (job.appliedAt() != null) return registered(job.result());
    if (!job.state().equals("SUCCEEDED"))
      throw ApiException.conflict("NDVI generation is not complete");

    Path dir = results.verify(job, false);
    var manifest = results.read(dir, "asset.json");
    var quality = results.read(dir, "quality.json");
    var scene = job.request().path("scene");
    if (!manifest.path("mountain_id").asText().equals(job.mountainId())
        || !manifest.path("source_provider").asText().equals(scene.path("provider").asText())
        || !manifest.path("source_collection").asText().equals(scene.path("collection").asText())
        || !manifest.path("source_item_id").asText().equals(scene.path("itemId").asText())
        || !manifest.path("quality_mask_status").asText().equalsIgnoreCase("unknown")
        || !quality.path("quality_threshold_status").asText().equals("UNCONFIRMED"))
      throw ApiException.conflict("Generated NDVI artifacts differ from the selected candidate");

    var raster = rasters.registerGenerated(manifest, dir.resolve("ndvi.tif"));
    UUID analysisJob =
        jobs.request(
            new OperationRequest(
                OperationRequest.Kind.NDVI,
                job.mountainId(),
                UUID.fromString(raster.assetId()),
                null,
                null,
                null,
                job.request().path("automaticPublication").asBoolean(false)),
            actor);
    ObjectNode result = (ObjectNode) job.result().deepCopy();
    result.put("assetId", raster.assetId());
    result.put("analysisJobId", analysisJob.toString());
    result.put("qualityThresholdStatus", "UNCONFIRMED");
    result.put("automaticPublication", job.request().path("automaticPublication").asBoolean(false));
    db.update(
        "UPDATE analysis_jobs SET applied_at=now(),result=CAST(? AS jsonb),updated_at=now() WHERE id=?",
        result.toString(),
        id);
    return new Result(raster.assetId(), analysisJob.toString(), "UNCONFIRMED");
  }

  Path previewPath(UUID id) {
    var job = jobs.get(id, false);
    if (!job.kind().equals("NDVI_REFRESH")
        || !job.state().equals("SUCCEEDED")
        || job.appliedAt() == null) throw ApiException.notFound();
    String assetId = job.result() == null ? "" : job.result().path("assetId").asText("");
    try {
      return rasters.adminContentPath(job.mountainId(), UUID.fromString(assetId));
    } catch (IllegalArgumentException exception) {
      throw ApiException.notFound();
    }
  }

  private Result registered(tools.jackson.databind.JsonNode result) {
    if (result == null || !result.hasNonNull("assetId") || !result.hasNonNull("analysisJobId"))
      throw ApiException.conflict("NDVI registration result is incomplete");
    return new Result(
        result.path("assetId").asText(),
        result.path("analysisJobId").asText(),
        result.path("qualityThresholdStatus").asText("UNCONFIRMED"));
  }

  record Result(String assetId, String analysisJobId, String qualityThresholdStatus) {}
}
