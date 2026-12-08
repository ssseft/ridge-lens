package org.ridgelens.mountain;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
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
  private final JdbcTemplate jdbc;
  private final Path rasterRoot;
  private final JsonMapper json;
  private final TransactionTemplate transactions;

  public RasterAssetController(
      JdbcTemplate jdbc,
      JsonMapper json,
      TransactionTemplate transactions,
      @org.springframework.beans.factory.annotation.Value(
              "${RIDGELENS_RASTER_DIR:/var/lib/ridgelens/rasters}")
          String rasterDir) {
    this.jdbc = jdbc;
    this.json = json;
    this.transactions = transactions;
    this.rasterRoot = Path.of(rasterDir).toAbsolutePath().normalize();
  }

  @PostMapping(value = "/api/raster-assets", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public Registration register(@RequestPart String manifest, @RequestPart MultipartFile file)
      throws Exception {
    JsonNode m;
    try {
      m = json.readTree(manifest.startsWith("\uFEFF") ? manifest.substring(1) : manifest);
    } catch (tools.jackson.core.JacksonException exception) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid manifest JSON");
    }
    String mountain = required(m, "mountain_id");
    String dataset = "NDVI";
    String version = required(m, "source_version");
    String tile = required(m, "asset_id");
    LocalDate observedOn;
    try {
      observedOn = LocalDate.parse(required(m, "observed_on"));
    } catch (java.time.format.DateTimeParseException exception) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid observed_on");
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
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid representative season");
    }
    int seasonYear =
        year.isMissingNode()
            ? observedOn.getYear() + (observedOn.getMonthValue() == 12 ? 1 : 0)
            : year.intValue();
    if (seasonYear < 1 || seasonYear > 9999) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid representative season");
    }
    String sourceLabel = m.path("source_label").asText("").strip();
    String sha = required(m, "sha256").toLowerCase();
    if (!sha.matches("[0-9a-f]{64}") || file.isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid raster or SHA-256");
    }
    String actual;
    try (InputStream in = file.getInputStream()) {
      actual =
          java.util.HexFormat.of()
              .formatHex(MessageDigest.getInstance("SHA-256").digest(in.readAllBytes()));
    }
    if (!sha.equals(actual))
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SHA-256 mismatch");
    String crs = required(m, "crs");
    int epsg = Integer.parseInt(crs.substring(crs.lastIndexOf(':') + 1));
    if (!crs.matches("EPSG:[0-9]+") || epsg <= 0)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    UUID id =
        UUID.nameUUIDFromBytes(
            (dataset + "/" + version + "/" + tile)
                .getBytes(java.nio.charset.StandardCharsets.UTF_8));
    String key = dataset.toLowerCase() + "/" + sha.substring(0, 2) + "/" + sha + ".tif";
    Path target = rasterRoot.resolve(key).normalize();
    if (!target.startsWith(rasterRoot)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    Files.createDirectories(target.getParent());
    if (Files.exists(target)) {
      if (!sha.equals(sha256(target)))
        throw new ResponseStatusException(HttpStatus.CONFLICT, "Stored file checksum mismatch");
    } else {
      Path temp = Files.createTempFile(target.getParent(), "upload-", ".tmp");
      try {
        file.transferTo(temp);
        if (!sha.equals(sha256(temp)))
          throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SHA-256 mismatch");
        try {
          Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (java.nio.file.FileAlreadyExistsException ignored) {
          Files.deleteIfExists(temp);
        }
      } finally {
        Files.deleteIfExists(temp);
      }
    }
    final UUID assetId = id;
    return transactions.execute(
        status -> {
          List<String> previous =
              jdbc.query(
                  "SELECT sha256 FROM raster_assets WHERE dataset_key=? AND version=? AND tile_key=?",
                  (rs, row) -> rs.getString(1).trim(),
                  dataset,
                  version,
                  tile);
          if (!previous.isEmpty() && !previous.get(0).equals(sha))
            throw new ResponseStatusException(
                HttpStatus.CONFLICT, "Asset version checksum conflict");
          if (previous.isEmpty()) {
            JsonNode a = m.path("affine");
            JsonNode fp = m.path("footprint");
            jdbc.update(
                """
            INSERT INTO raster_assets(asset_id,dataset_key,version,tile_key,observed_on,source_crs,
              pixel_size_x,pixel_size_y,nodata,footprint,storage_key,sha256,quality_status,source_label)
            VALUES (?,?,?,?,?,?,?, ?,?,ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(?),?),4326),?,?,?,?)
            """,
                assetId,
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
                sourceLabel.isEmpty() ? null : sourceLabel);
          }
          if (!sourceLabel.isEmpty() && !previous.isEmpty()) {
            jdbc.update(
                "UPDATE raster_assets SET source_label=? WHERE asset_id=? AND source_label IS NULL",
                sourceLabel,
                assetId);
          }
          jdbc.update(
              """
              INSERT INTO mountain_raster_assets(mountain_id,asset_id,season,season_year)
              VALUES (?,?,?,?) ON CONFLICT DO NOTHING
              """,
              mountain,
              assetId,
              season,
              seasonYear);
          return new Registration(assetId.toString(), !previous.isEmpty());
        });
  }

  private static String required(JsonNode node, String key) {
    String value = node.path(key).asText("");
    if (value.isBlank())
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing " + key);
    return value;
  }

  private static String sha256(Path path) throws Exception {
    try (InputStream in = Files.newInputStream(path)) {
      return java.util.HexFormat.of()
          .formatHex(MessageDigest.getInstance("SHA-256").digest(in.readAllBytes()));
    }
  }

  @GetMapping("/api/mountains/{mountainId}/raster-assets")
  public List<RasterAsset> list(
      @PathVariable String mountainId, @RequestParam(defaultValue = "NDVI") String type) {
    if (jdbc.queryForList("SELECT id FROM mountains WHERE id = ?", String.class, mountainId)
        .isEmpty()) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Mountain not found");
    }
    return jdbc.query(
        """
        SELECT a.asset_id, a.observed_on, m.season, m.season_year, a.source_label, a.quality_status
        FROM raster_assets a JOIN mountain_raster_assets m USING (asset_id)
        WHERE m.mountain_id = ? AND a.dataset_key = ?
        ORDER BY a.observed_on, a.asset_id
        """,
        (rs, row) ->
            new RasterAsset(
                rs.getString("asset_id"),
                rs.getObject("observed_on", LocalDate.class),
                rs.getString("season"),
                rs.getInt("season_year"),
                rs.getString("source_label"),
                rs.getString("quality_status"),
                "/api/raster-assets/" + rs.getString("asset_id") + "/content"),
        mountainId,
        type);
  }

  @GetMapping("/api/raster-assets/{assetId}/content")
  public ResponseEntity<StreamingResponseBody> content(
      @PathVariable UUID assetId, @RequestHeader HttpHeaders headers) throws IOException {
    List<String> keys =
        jdbc.query(
            "SELECT storage_key FROM raster_assets WHERE asset_id = ?",
            (rs, row) -> rs.getString(1),
            assetId);
    if (keys.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    Path file = rasterRoot.resolve(keys.get(0)).normalize();
    if (!file.startsWith(rasterRoot) || !Files.isRegularFile(file))
      throw new ResponseStatusException(HttpStatus.NOT_FOUND);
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

  public record RasterAsset(
      String assetId,
      LocalDate observedOn,
      String season,
      int seasonYear,
      String source,
      String qualityStatus,
      String url) {}

  public record Registration(String assetId, boolean alreadyRegistered) {}
}
