package org.ridgelens.raster.controller;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.raster.dto.RasterAssetResponse;
import org.ridgelens.raster.dto.RasterRegistrationRequest;
import org.ridgelens.raster.dto.RasterRegistrationResponse;
import org.ridgelens.raster.service.RasterService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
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
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@RestController
public class RasterAssetController {
  private final RasterService service;
  private final JsonMapper json;

  public RasterAssetController(RasterService service, JsonMapper json) {
    this.service = service;
    this.json = json;
  }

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
    Path file = service.contentPath(assetId);
    if (headers.getRange().isEmpty()) {
      return ResponseEntity.ok()
          .contentType(MediaType.parseMediaType("image/tiff"))
          .header(HttpHeaders.ACCEPT_RANGES, "bytes")
          .body((StreamingResponseBody) out -> Files.copy(file, out));
    }
    long length = Files.size(file);
    if (headers.getRange().size() != 1)
      throw new ResponseStatusException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
    org.springframework.http.HttpRange range = headers.getRange().get(0);
    long start = range.getRangeStart(length);
    long end = range.getRangeEnd(length);
    long count = end - start + 1;
    StreamingResponseBody body =
        out -> {
          try (InputStream in = Files.newInputStream(file)) {
            in.skipNBytes(start);
            in.transferTo(
                new java.io.FilterOutputStream(out) {
                  private long remaining = count;

                  @Override
                  public void write(byte[] bytes, int offset, int size) throws IOException {
                    int writeSize = (int) Math.min(size, remaining);
                    out.write(bytes, offset, writeSize);
                    remaining -= writeSize;
                  }

                  @Override
                  public void write(int value) throws IOException {
                    if (remaining > 0) {
                      out.write(value);
                      remaining--;
                    }
                  }
                });
          }
        };
    return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
        .contentType(MediaType.parseMediaType("image/tiff"))
        .header(HttpHeaders.ACCEPT_RANGES, "bytes")
        .header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + length)
        .contentLength(count)
        .body(body);
  }
}
