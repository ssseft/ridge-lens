package org.ridgelens.raster.service;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.service.MountainService;
import org.ridgelens.raster.dto.RasterAssetResponse;
import org.ridgelens.raster.dto.RasterRegistrationRequest;
import org.ridgelens.raster.dto.RasterRegistrationResponse;
import org.ridgelens.raster.model.RasterMetadata;
import org.ridgelens.raster.repository.RasterRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class RasterService {
  private final RasterRepository repository;
  private final MountainService mountains;
  private final JsonMapper json;
  private final TransactionTemplate transactions;
  private final Path rasterRoot;

  public RasterService(
      RasterRepository repository,
      MountainService mountains,
      JsonMapper json,
      TransactionTemplate transactions,
      @Value("${RIDGELENS_RASTER_DIR:/var/lib/ridgelens/rasters}") String rasterDir) {
    this.repository = repository;
    this.mountains = mountains;
    this.json = json;
    this.transactions = transactions;
    this.rasterRoot = Path.of(rasterDir).toAbsolutePath().normalize();
  }

  public RasterRegistrationResponse register(RasterRegistrationRequest request) throws Exception {
    Path staged = Files.createTempFile("ridgelens-raster-upload-", ".tif");
    try {
      request.file().transferTo(staged);
      return registerGenerated(request.manifest(), staged);
    } finally {
      Files.deleteIfExists(staged);
    }
  }

  public RasterRegistrationResponse registerGenerated(JsonNode m, Path file) throws Exception {
    String mountain = required(m, "mountain_id");
    String dataset = "NDVI";
    String version = required(m, "source_version");
    String tile = required(m, "asset_id");
    LocalDate observedOn;
    try {
      observedOn = LocalDate.parse(required(m, "observed_on"));
    } catch (java.time.format.DateTimeParseException exception) {
      throw ApiException.badRequest("Invalid observed_on");
    }
    String defaultSeason =
        switch (observedOn.getMonthValue()) {
          case 3, 4, 5 -> "spring";
          case 6, 7, 8 -> "summer";
          case 9, 10, 11 -> "autumn";
          default -> "winter";
        };
    String season = m.path("season").asText(defaultSeason);
    JsonNode year = m.path("season_year");
    if (!java.util.Set.of("spring", "summer", "autumn", "winter").contains(season)
        || (!year.isMissingNode() && (!year.isIntegralNumber() || !year.canConvertToInt()))) {
      throw ApiException.badRequest("Invalid representative season");
    }
    int seasonYear =
        year.isMissingNode()
            ? observedOn.getYear() + (observedOn.getMonthValue() == 12 ? 1 : 0)
            : year.intValue();
    if (seasonYear < 1 || seasonYear > 9999) {
      throw ApiException.badRequest("Invalid representative season");
    }
    String sourceLabel = m.path("source_label").asText("").strip();
    String sha = required(m, "sha256").toLowerCase();
    if (!sha.matches("[0-9a-f]{64}") || !Files.isRegularFile(file) || Files.size(file) == 0) {
      throw ApiException.badRequest("Invalid raster or SHA-256");
    }
    String actual = sha256(file);
    if (!sha.equals(actual)) throw ApiException.badRequest("SHA-256 mismatch");
    String crs = required(m, "crs");
    int epsg = Integer.parseInt(crs.substring(crs.lastIndexOf(':') + 1));
    if (!crs.matches("EPSG:[0-9]+") || epsg <= 0) throw ApiException.badRequest();
    UUID id =
        UUID.nameUUIDFromBytes(
            (dataset + "/" + version + "/" + tile)
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String key = dataset.toLowerCase() + "/" + sha.substring(0, 2) + "/" + sha + ".tif";
    Path target = rasterRoot.resolve(key).normalize();
    if (!target.startsWith(rasterRoot)) throw ApiException.badRequest();
    Files.createDirectories(target.getParent());
    if (Files.exists(target)) {
      if (!sha.equals(sha256(target))) throw ApiException.conflict("Stored file checksum mismatch");
    } else {
      Path temp = Files.createTempFile(target.getParent(), "upload-", ".tmp");
      try {
        Files.copy(file, temp, StandardCopyOption.REPLACE_EXISTING);
        if (!sha.equals(sha256(temp))) throw ApiException.badRequest("SHA-256 mismatch");
        try {
          Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (java.nio.file.FileAlreadyExistsException ignored) {
          Files.deleteIfExists(temp);
        }
      } finally {
        Files.deleteIfExists(temp);
      }
    }
    return transactions.execute(
        status -> {
          repository.lockRegistration(id);
          var previous = repository.previousChecksums(dataset, version, tile);
          if (!previous.isEmpty() && !previous.get(0).equals(sha))
            throw ApiException.conflict("Asset version checksum conflict");
          if (previous.isEmpty()) {
            JsonNode a = m.path("affine");
            JsonNode fp = m.path("footprint");
            repository.insert(
                new RasterMetadata(
                    id,
                    dataset,
                    version,
                    tile,
                    observedOn,
                    crs,
                    Math.abs(a.get(0).asDouble()),
                    Math.abs(a.get(4).asDouble()),
                    m.path("nodata").isNumber() ? m.path("nodata").asDouble() : null,
                    json.writeValueAsString(fp),
                    epsg,
                    key,
                    sha,
                    m.path("quality_mask_status").asText("unknown").toUpperCase(),
                    sourceLabel.isEmpty() ? null : sourceLabel));
          }
          if (!sourceLabel.isEmpty() && !previous.isEmpty())
            repository.setSourceIfMissing(id, sourceLabel);
          repository.link(mountain, id, season, seasonYear);
          return new RasterRegistrationResponse(id.toString(), !previous.isEmpty());
        });
  }

  public List<RasterAssetResponse> list(String mountainId, String type) {
    mountains.requireMountain(mountainId);
    return repository.list(mountainId, type).stream()
        .map(
            row ->
                new RasterAssetResponse(
                    row.assetId(),
                    row.observedOn(),
                    row.season(),
                    row.seasonYear(),
                    row.source(),
                    row.qualityStatus(),
                    "/api/raster-assets/" + row.assetId() + "/content?revision=" + row.revision(),
                    row.revision()))
        .toList();
  }

  public Path contentPath(UUID assetId) {
    var keys = repository.storageKeys(assetId);
    if (keys.isEmpty()) throw ApiException.notFound();
    Path file = rasterRoot.resolve(keys.get(0)).normalize();
    if (!file.startsWith(rasterRoot) || !Files.isRegularFile(file)) throw ApiException.notFound();
    return file;
  }

  public Path adminContentPath(String mountainId, UUID assetId) {
    var keys = repository.adminStorageKeys(mountainId, assetId);
    if (keys.isEmpty()) throw ApiException.notFound();
    Path file = rasterRoot.resolve(keys.get(0)).normalize();
    if (!file.startsWith(rasterRoot) || !Files.isRegularFile(file)) throw ApiException.notFound();
    return file;
  }

  private static String required(JsonNode node, String key) {
    String value = node.path(key).asText("");
    if (value.isBlank()) throw ApiException.badRequest("Missing " + key);
    return value;
  }

  private static String sha256(Path path) throws Exception {
    try (InputStream in = Files.newInputStream(path)) {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      byte[] buffer = new byte[8192];
      int read;
      while ((read = in.read(buffer)) != -1) digest.update(buffer, 0, read);
      return java.util.HexFormat.of().formatHex(digest.digest());
    }
  }
}
