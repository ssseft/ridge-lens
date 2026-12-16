package org.ridgelens.operations;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
@RequiredArgsConstructor
public class DailySunlightRasterFiles {
  private static final String TIFF = "daily-raster/sunlight.tif";
  private static final String MANIFEST = "daily-raster/raster.json";

  private final OperationFiles files;

  static JsonNode verifiedMetadata(
      AnalysisJobs.Job job, Path dir, JsonNode source, LocalDate date, OperationResults results) {
    var checksums = job.result().path("files");
    if (!checksums.has(TIFF)
        && !checksums.has(MANIFEST)
        && !job.request().has("dailyRasterVersion")) return null;
    var raster = results.read(dir, MANIFEST);
    if (!checksums.hasNonNull(MANIFEST)
        || !sameHash(raster.path("sha256"), checksums.path(TIFF))
        || !sameHash(
            raster.path("originalSha256"),
            checksums.path("sun/" + source.path("analysisId").asText() + "/total.tif"))
        || !date.toString().equals(raster.path("simulationDate").asText())
        || !"COG".equals(raster.path("format").asText())
        || !"NaN".equals(raster.path("nodata").asText())
        || !"min".equals(raster.path("unit").asText())
        || !sized(dir, raster)
        || !hasTiffHeader(dir.resolve(TIFF))) {
      throw ApiException.conflict("Verified daily sunlight COG is missing or invalid");
    }
    for (String key :
        new String[] {
          "analysisId",
          "mountainId",
          "terrainVersion",
          "trailSha256",
          "dsmSha256",
          "crs",
          "transform",
          "daylightMinutes"
        }) {
      if (!source.path(key).equals(raster.path(key)))
        throw ApiException.conflict("Daily sunlight raster differs from the analysis");
    }
    return raster;
  }

  public boolean exists(UUID job, UUID token, JsonNode raster) {
    return job != null && token != null && sized(directory(job, token), raster);
  }

  public Path content(UUID job, UUID token, JsonNode raster) {
    if (!exists(job, token, raster))
      throw ApiException.notFound("Daily sunlight raster unavailable");
    var file = directory(job, token).resolve(TIFF);
    try {
      if (OperationFiles.checksum(file).equals(raster.path("sha256").asText())) return file;
      throw ApiException.conflict("Published daily sunlight raster checksum mismatch");
    } catch (IOException e) {
      throw ApiException.notFound("Daily sunlight raster unavailable");
    }
  }

  private Path directory(UUID job, UUID token) {
    return files.path("published/" + job + "/" + token);
  }

  private static boolean sized(Path dir, JsonNode raster) {
    var file = dir.resolve(TIFF);
    var size = raster.path("sizeBytes");
    try {
      return size.isIntegralNumber()
          && size.canConvertToLong()
          && size.asLong() > 8
          && Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)
          && file.toRealPath().equals(file.toAbsolutePath().normalize())
          && Files.size(file) == size.asLong();
    } catch (IOException e) {
      return false;
    }
  }

  private static boolean sameHash(JsonNode sha, JsonNode expected) {
    return sha.asText().matches("[0-9a-f]{64}") && sha.equals(expected);
  }

  private static boolean hasTiffHeader(Path file) {
    try (var input = Files.newInputStream(file)) {
      byte[] header = input.readNBytes(4);
      return header.length == 4
          && ((header[0] == 'I'
                  && header[1] == 'I'
                  && (header[2] == 42 || header[2] == 43)
                  && header[3] == 0)
              || (header[0] == 'M'
                  && header[1] == 'M'
                  && header[2] == 0
                  && (header[3] == 42 || header[3] == 43)));
    } catch (IOException e) {
      return false;
    }
  }
}
