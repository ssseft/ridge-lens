CREATE TABLE raster_assets (
    asset_id uuid PRIMARY KEY,
    dataset_key text NOT NULL,
    version text NOT NULL,
    tile_key text NOT NULL,
    observed_on date NOT NULL,
    source_crs text NOT NULL,
    pixel_size_x double precision NOT NULL,
    pixel_size_y double precision NOT NULL,
    nodata double precision,
    footprint geometry(Polygon, 4326) NOT NULL,
    storage_key text NOT NULL UNIQUE,
    sha256 char(64) NOT NULL,
    quality_status text NOT NULL,
    UNIQUE (dataset_key, version, tile_key)
);

CREATE TABLE mountain_raster_assets (
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    asset_id uuid NOT NULL REFERENCES raster_assets(asset_id),
    PRIMARY KEY (mountain_id, asset_id)
);

CREATE INDEX raster_assets_footprint_gix ON raster_assets USING GIST (footprint);
