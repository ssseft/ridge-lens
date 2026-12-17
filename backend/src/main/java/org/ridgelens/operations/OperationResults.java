package org.ridgelens.operations;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
@RequiredArgsConstructor
class OperationResults {
  private final OperationFiles files;
  private final JsonMapper json;

  Path verify(AnalysisJobs.Job job, boolean finalizeFiles) {
    if (!job.state().equals("SUCCEEDED") || job.result() == null)
      throw ApiException.conflict("Job has no completed result");
    Path staging = files.path("runs/" + job.id() + "/" + job.token());
    Path finished = files.path("published/" + job.id() + "/" + job.token());
    Path dir = Files.isDirectory(finished) ? finished : staging;
    try {
      var checksums = job.result().path("files");
      if (!checksums.isObject() || checksums.isEmpty())
        throw ApiException.conflict("Missing result manifest files");
      if (job.kind().equals("INTAKE")
          ? !checksums.hasNonNull("intake.json")
          : !checksums.hasNonNull("result.json"))
        throw ApiException.conflict("Missing result metadata checksum");
      if (job.kind().equals("NDVI_REFRESH")
          && (!checksums.hasNonNull("asset.json")
              || !checksums.hasNonNull("quality.json")
              || !checksums.hasNonNull("ndvi.tif")))
        throw ApiException.conflict("Missing generated NDVI files");
      for (var entry : checksums.properties()) {
        Path file = dir.resolve(entry.getKey()).normalize();
        if (!file.startsWith(dir)
            || !Files.isRegularFile(file)
            || !OperationFiles.checksum(file).equals(entry.getValue().asText()))
          throw ApiException.conflict("Result file verification failed");
      }
      if (finalizeFiles && !dir.equals(finished)) {
        Files.createDirectories(finished.getParent());
        Files.move(staging, finished, StandardCopyOption.ATOMIC_MOVE);
        return finished;
      }
      return dir;
    } catch (IOException e) {
      throw ApiException.conflict("Result files unavailable");
    }
  }

  JsonNode read(Path dir, String name) {
    try {
      return json.readTree(Files.readString(dir.resolve(name)));
    } catch (IOException | tools.jackson.core.JacksonException e) {
      throw ApiException.conflict("Result metadata unavailable");
    }
  }
}
