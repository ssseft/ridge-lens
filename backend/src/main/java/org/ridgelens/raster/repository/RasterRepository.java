package org.ridgelens.raster.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.ridgelens.raster.model.RasterAssetRow;
import org.ridgelens.raster.model.RasterMetadata;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class RasterRepository {
  private final JdbcTemplate jdbc;

  public RasterRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<String> previousChecksums(String dataset, String version, String tile) {
    return jdbc.query(
        "SELECT sha256 FROM raster_assets WHERE dataset_key=? AND version=? AND tile_key=?",
        (rs, row) -> rs.getString(1).trim(),
        dataset,
        version,
        tile);
  }

  public void lockRegistration(UUID assetId) {
    jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", r -> {}, "raster/" + assetId);
  }

  public void insert(RasterMetadata m) {
    jdbc.update(
        """
            INSERT INTO raster_assets(asset_id,dataset_key,version,tile_key,observed_on,source_crs,
              pixel_size_x,pixel_size_y,nodata,footprint,storage_key,sha256,quality_status,source_label)
            VALUES (?,?,?,?,?,?,?, ?,?,ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(?),?),4326),?,?,?,?)
            """,
        m.id(),
        m.dataset(),
        m.version(),
        m.tile(),
        m.observedOn(),
        m.crs(),
        m.pixelSizeX(),
        m.pixelSizeY(),
        m.noData(),
        m.footprint(),
        m.epsg(),
        m.storageKey(),
        m.sha256(),
        m.qualityStatus(),
        m.sourceLabel());
  }

  public void setSourceIfMissing(UUID assetId, String sourceLabel) {
    jdbc.update(
        "UPDATE raster_assets SET source_label=? WHERE asset_id=? AND source_label IS NULL",
        sourceLabel,
        assetId);
  }

  public void link(String mountain, UUID assetId, String season, int seasonYear) {
    jdbc.update(
        """
              INSERT INTO mountain_raster_assets(mountain_id,asset_id,season,season_year)
              VALUES (?,?,?,?) ON CONFLICT DO NOTHING
              """,
        mountain,
        assetId,
        season,
        seasonYear);
  }

  public List<String> storageKeys(UUID assetId) {
    return jdbc.query(
        "SELECT a.storage_key FROM raster_assets a WHERE a.asset_id = ? AND EXISTS (SELECT 1 FROM mountain_raster_assets m WHERE m.asset_id=a.asset_id AND m.published)",
        (rs, row) -> rs.getString(1),
        assetId);
  }

  public List<RasterAssetRow> list(String mountainId, String type) {
    return jdbc.query(
        """
        SELECT a.asset_id, a.observed_on, m.season, m.season_year, a.source_label, a.quality_status,
               COALESCE(p.revision, 0) AS revision
        FROM raster_assets a JOIN mountain_raster_assets m USING (asset_id)
        LEFT JOIN analysis_publications p ON p.scope = 'NDVI/' || m.mountain_id || '/' || m.asset_id
        WHERE m.mountain_id = ? AND a.dataset_key = ? AND m.published
        ORDER BY a.observed_on, a.asset_id
        """,
        (rs, row) ->
            new RasterAssetRow(
                rs.getString("asset_id"),
                rs.getObject("observed_on", LocalDate.class),
                rs.getString("season"),
                rs.getInt("season_year"),
                rs.getString("source_label"),
                rs.getString("quality_status"),
                rs.getInt("revision")),
        mountainId,
        type);
  }
}
