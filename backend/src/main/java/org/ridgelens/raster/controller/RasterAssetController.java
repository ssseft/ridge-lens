package org.ridgelens.raster.controller;

import java.io.IOException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.raster.dto.RasterAssetResponse;
import org.ridgelens.raster.dto.RasterRegistrationRequest;
import org.ridgelens.raster.dto.RasterRegistrationResponse;
import org.ridgelens.raster.service.RasterService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
@RequiredArgsConstructor
public class RasterAssetController {
  private final RasterService service;
  private final JsonMapper json;

  @PostMapping(value = "/api/raster-assets", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public RasterRegistrationResponse register(
      @RequestPart String manifest, @RequestPart MultipartFile file) throws Exception {
    JsonNode m;
    try {
      m = json.readTree(manifest.startsWith("\uFEFF") ? manifest.substring(1) : manifest);
    } catch (tools.jackson.core.JacksonException exception) {
      throw ApiException.badRequest("Invalid manifest JSON");
    }
    return service.register(new RasterRegistrationRequest(m, file));
  }

  @GetMapping("/api/mountains/{mountainId}/raster-assets")
  public List<RasterAssetResponse> list(
      @PathVariable String mountainId, @RequestParam(defaultValue = "NDVI") String type) {
    return service.list(mountainId, type);
  }

  @GetMapping("/api/raster-assets/{assetId}/content")
  public ResponseEntity<StreamingResponseBody> content(
      @PathVariable UUID assetId, @RequestHeader HttpHeaders headers) throws IOException {
    return RasterContent.response(service.contentPath(assetId), headers, null);
  }

  @GetMapping("/api/admin/mountains/{mountainId}/raster-assets/{assetId}/content")
  public ResponseEntity<StreamingResponseBody> adminContent(
      @PathVariable String mountainId,
      @PathVariable UUID assetId,
      @RequestHeader HttpHeaders headers)
      throws IOException {
    return RasterContent.response(service.adminContentPath(mountainId, assetId), headers, null);
  }
}
