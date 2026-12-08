package org.ridgelens.ndvi.service;

import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.ndvi.dto.SegmentNdviResponse;
import org.ridgelens.ndvi.repository.NdviRepository;
import org.springframework.stereotype.Service;

@Service
public class NdviService {
  private final NdviRepository repository;

  public NdviService(NdviRepository repository) {
    this.repository = repository;
  }

  public SegmentNdviResponse ndvi(String mountainId, long segmentId, UUID assetId) {
    return ndvi(mountainId, segmentId, assetId, null);
  }

  public SegmentNdviResponse ndvi(
      String mountainId, long segmentId, UUID assetId, Integer revision) {
    var row = repository.find(mountainId, segmentId, assetId, revision);
    if (row == null) throw ApiException.notFound("NDVI reference not found");
    String version = row.algorithmVersion();
    Double mean = row.mean();
    String status;
    if (version == null) {
      status = "NOT_COMPUTED";
    } else if (mean != null) {
      status = row.meanStatus().equals("provisional") ? "PROVISIONAL" : "VERIFIED";
    } else if (row.target() == 0) {
      status = "NO_TARGET_PIXELS";
    } else if (row.inside() == 0) {
      status = "OUTSIDE_RASTER";
    } else if (row.numeric() == 0) {
      status = "NO_NUMERIC_PIXELS";
    } else {
      status = "NO_QA_PASSED_PIXELS";
    }
    return new SegmentNdviResponse(
        assetId,
        row.observedOn(),
        version,
        mean,
        row.numericRatio(),
        row.validRatio(),
        row.qualityStatus(),
        status);
  }
}
