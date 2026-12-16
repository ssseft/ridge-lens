package org.ridgelens.raster.controller;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

public final class RasterContent {
  private RasterContent() {}

  public static ResponseEntity<StreamingResponseBody> response(
      Path file, HttpHeaders headers, String sha256) throws IOException {
    long length = Files.size(file);
    var response = new HttpHeaders();
    response.setContentType(MediaType.parseMediaType("image/tiff"));
    response.set(HttpHeaders.ACCEPT_RANGES, "bytes");
    if (sha256 != null) response.setETag("\"" + sha256 + "\"");
    try {
      var ranges = headers.getRange();
      if (!ranges.isEmpty()
          && (!headers.containsHeader(HttpHeaders.IF_RANGE)
              || (response.getETag() != null
                  && response.getETag().equals(headers.getFirst(HttpHeaders.IF_RANGE))))) {
        if (ranges.size() != 1 || length == 0) return unsatisfiable(length, response);
        var range = ranges.get(0);
        long start = range.getRangeStart(length);
        long end = range.getRangeEnd(length);
        if (start >= length || end < start) return unsatisfiable(length, response);
        long count = end - start + 1;
        response.set(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + length);
        response.setContentLength(count);
        return new ResponseEntity<>(
            out -> {
              try (var in = Files.newInputStream(file)) {
                in.skipNBytes(start);
                var buffer = new byte[8192];
                for (long remaining = count; remaining > 0; ) {
                  int size = (int) Math.min(buffer.length, remaining);
                  if (in.readNBytes(buffer, 0, size) != size)
                    throw new IOException("Incomplete raster range");
                  out.write(buffer, 0, size);
                  remaining -= size;
                }
              }
            },
            response,
            HttpStatus.PARTIAL_CONTENT);
      }
    } catch (IllegalArgumentException e) {
      return unsatisfiable(length, response);
    }
    response.setContentLength(length);
    return new ResponseEntity<>(out -> Files.copy(file, out), response, HttpStatus.OK);
  }

  private static ResponseEntity<StreamingResponseBody> unsatisfiable(
      long length, HttpHeaders headers) {
    headers.set(HttpHeaders.CONTENT_RANGE, "bytes */" + length);
    return new ResponseEntity<>(headers, HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
  }
}
