package org.ridgelens.raster.controller;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpHeaders;

class RasterContentTest {
  @TempDir Path dir;

  @Test
  void streamsOnlyRequestedBytesAndRejectsUnsatisfiableRanges() throws Exception {
    var file = Files.write(dir.resolve("test.tif"), new byte[] {0, 1, 2, 3, 4});
    var headers = new HttpHeaders();
    headers.set(HttpHeaders.RANGE, "bytes=1-2");
    var partial = RasterContent.response(file, headers, "checksum");
    assertEquals(206, partial.getStatusCode().value());
    assertEquals("bytes 1-2/5", partial.getHeaders().getFirst(HttpHeaders.CONTENT_RANGE));
    assertEquals("\"checksum\"", partial.getHeaders().getETag());
    var body = new ByteArrayOutputStream();
    partial.getBody().writeTo(body);
    assertArrayEquals(new byte[] {1, 2}, body.toByteArray());

    for (String invalid : new String[] {"bytes=5-", "bytes=0-1,3-4", "bytes=-0", "items=0-1"}) {
      headers.set(HttpHeaders.RANGE, invalid);
      var error = RasterContent.response(file, headers, null);
      assertEquals(416, error.getStatusCode().value());
      assertEquals("bytes */5", error.getHeaders().getFirst(HttpHeaders.CONTENT_RANGE));
    }
  }
}
