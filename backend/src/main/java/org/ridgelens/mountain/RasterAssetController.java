package org.ridgelens.mountain;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
public class RasterAssetController {
  private final JdbcTemplate jdbc;
  private final Path rasterRoot;

  public RasterAssetController(JdbcTemplate jdbc, @org.springframework.beans.factory.annotation.Value("${RIDGELENS_RASTER_DIR:/var/lib/ridgelens/rasters}") String rasterDir) {
    this.jdbc = jdbc;
    this.rasterRoot = Path.of(rasterDir).toAbsolutePath().normalize();
  }

  @GetMapping("/api/mountains/{mountainId}/raster-assets")
  public List<RasterAsset> list(@PathVariable String mountainId, @RequestParam(defaultValue = "NDVI") String type) {
    if (jdbc.queryForList("SELECT id FROM mountains WHERE id = ?", String.class, mountainId)
        .isEmpty()) {
      throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Mountain not found");
    }
    return jdbc.query(
        """
        SELECT a.asset_id, a.observed_on, a.quality_status
        FROM raster_assets a JOIN mountain_raster_assets m USING (asset_id)
        WHERE m.mountain_id = ? AND a.dataset_key = ?
        ORDER BY a.observed_on, a.asset_id
        """,
        (rs, row) -> new RasterAsset(rs.getString("asset_id"), rs.getObject("observed_on", LocalDate.class),
            rs.getString("quality_status"), "/api/raster-assets/" + rs.getString("asset_id") + "/content"),
        mountainId, type);
  }

  @GetMapping("/api/raster-assets/{assetId}/content")
  public ResponseEntity<Resource> content(@PathVariable UUID assetId) throws IOException {
    List<String> keys = jdbc.query("SELECT storage_key FROM raster_assets WHERE asset_id = ?",
        (rs, row) -> rs.getString(1), assetId);
    if (keys.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    Path file = rasterRoot.resolve(keys.get(0)).normalize();
    if (!file.startsWith(rasterRoot) || !Files.isRegularFile(file)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    return ResponseEntity.ok().contentType(MediaType.parseMediaType("image/tiff"))
        .header(HttpHeaders.ACCEPT_RANGES, "bytes").body(new FileSystemResource(file));
  }

  public record RasterAsset(String assetId, LocalDate observedOn, String qualityStatus, String url) {}
}
