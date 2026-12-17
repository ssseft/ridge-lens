package org.ridgelens.raster.repository;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.raster.model.RasterAssetRow;
import org.ridgelens.raster.model.RasterMetadata;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class RasterRepository {
  private final JdbcTemplate jdbc;

  public record MonitoringSource(
      UUID assetId,
      LocalDate observedOn,
      String season,
      int seasonYear,
      String sourceVersion,
      String sha256,
      String sourceLabel,
      String qualityStatus,
      String publicationStatus,
      int publicationRevision,
      UUID analysisId,
      String algorithmVersion,
      String configHash,
      long statsCount,
      long verifiedStatsCount,
      long unknownStatsCount,
      String provider,
      String collection,
      String itemId) {}

  public List<MonitoringSource> monitoringSources(String mountainId) {
    return jdbc.query(
        """
        SELECT a.asset_id,a.observed_on,m.season,m.season_year,a.version AS source_version,
          trim(a.sha256) AS sha256,a.source_label,a.quality_status,coalesce(p.revision,0) AS revision,
          CAST(p.target->>'jobId' AS uuid) AS analysis_id,v.algorithm_version,
          trim(v.config_hash) AS config_hash,coalesce(stats.stats_count,0) AS stats_count,
          coalesce(stats.verified_count,0) AS verified_count,
          coalesce(stats.unknown_count,0) AS unknown_count,
          st.provider,st.collection,st.item_id,
          CASE
            WHEN m.published AND p.revision IS NULL THEN 'LEGACY'
            WHEN m.published AND p.target->>'visible'='true'
              AND j.reviewed_at IS NOT NULL
              AND j.request->>'trailHash'=trails.signature
              AND j.request->'asset'->>'sha256'=trim(a.sha256)
              AND v.algorithm_version=p.target->>'version'
              AND trim(v.config_hash)=p.target->>'config' THEN
                CASE WHEN upper(a.quality_status)='APPLIED' THEN 'PUBLISHED'
                     WHEN upper(a.quality_status)='UNKNOWN'
                       AND j.request->'asset'->>'quality'='UNKNOWN' THEN 'REFERENCE_ONLY'
                     ELSE 'VERSION_MISMATCH' END
            WHEN m.published THEN 'VERSION_MISMATCH'
            WHEN j.state='SUCCEEDED' AND j.reviewed_at IS NULL THEN 'UNREVIEWED'
            WHEN j.state='SUCCEEDED' AND j.reviewed_at IS NOT NULL THEN 'REVIEWED_NOT_PUBLISHED'
            WHEN j.state IN ('QUEUED','RUNNING') THEN 'PROCESSING'
            WHEN j.state='FAILED' THEN 'FAILED'
            ELSE 'REGISTERED'
          END AS publication_status
        FROM mountain_raster_assets m
        JOIN raster_assets a USING(asset_id)
        LEFT JOIN analysis_publications p
          ON p.scope='NDVI/' || m.mountain_id || '/' || m.asset_id
        LEFT JOIN analysis_jobs j ON j.id::text=p.target->>'jobId'
          AND j.kind='NDVI' AND j.state='SUCCEEDED' AND j.mountain_id=m.mountain_id
          AND j.request->'asset'->>'id'=m.asset_id::text
        LEFT JOIN active_segment_ndvi v
          ON v.mountain_id=m.mountain_id AND v.asset_id=m.asset_id
        LEFT JOIN LATERAL (
          SELECT md5(string_agg(t.id::text || ':' || t.source_version || ':'
            || ST_AsEWKB(t.geom)::text, ',' ORDER BY t.id)) AS signature
          FROM trail_segments t WHERE t.mountain_id=m.mountain_id
        ) trails ON true
        LEFT JOIN LATERAL (
          SELECT count(*) AS stats_count,
                 count(*) FILTER (WHERE s.quality_mask_status='verified'
                   AND s.mean_status='verified') AS verified_count,
                 count(*) FILTER (WHERE s.quality_mask_status='unknown') AS unknown_count
          FROM segment_ndvi_stats s JOIN trail_segments t ON t.id=s.segment_id
          WHERE t.mountain_id=m.mountain_id AND s.asset_id=m.asset_id
            AND s.algorithm_version=v.algorithm_version AND s.config_hash=v.config_hash
        ) stats ON true
        LEFT JOIN LATERAL (
          SELECT i.provider,i.collection,i.item_id FROM mountain_stac_items mi
          JOIN stac_items i USING(provider,collection,item_id)
          WHERE mi.mountain_id=m.mountain_id
            -- analysis.refresh_season hashes compact JSON [provider,collection,item_id].
            AND CASE WHEN starts_with(a.version,'sentinel2-ndvi-v1-') THEN
              a.tile_key=encode(sha256(convert_to(
                '[' || to_json(i.provider)::text || ',' || to_json(i.collection)::text
                || ',' || to_json(i.item_id)::text || ']', 'UTF8')), 'hex')
            ELSE a.version=i.item_id OR starts_with(a.version,i.item_id || '-') END
          ORDER BY length(i.item_id) DESC LIMIT 1
        ) st ON true
        WHERE m.mountain_id=? AND a.dataset_key='NDVI'
        ORDER BY m.season_year DESC,m.season,a.observed_on DESC,a.asset_id
        """,
        (r, i) ->
            new MonitoringSource(
                r.getObject("asset_id", UUID.class),
                r.getObject("observed_on", LocalDate.class),
                r.getString("season"),
                r.getInt("season_year"),
                r.getString("source_version"),
                r.getString("sha256"),
                r.getString("source_label"),
                r.getString("quality_status"),
                r.getString("publication_status"),
                r.getInt("revision"),
                r.getObject("analysis_id", UUID.class),
                r.getString("algorithm_version"),
                r.getString("config_hash"),
                r.getLong("stats_count"),
                r.getLong("verified_count"),
                r.getLong("unknown_count"),
                r.getString("provider"),
                r.getString("collection"),
                r.getString("item_id")),
        mountainId);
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

  public List<String> adminStorageKeys(String mountainId, UUID assetId) {
    return jdbc.query(
        "SELECT a.storage_key FROM raster_assets a JOIN mountain_raster_assets m USING(asset_id) WHERE a.asset_id=? AND a.dataset_key='NDVI' AND m.mountain_id=?",
        (rs, row) -> rs.getString(1),
        assetId,
        mountainId);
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
