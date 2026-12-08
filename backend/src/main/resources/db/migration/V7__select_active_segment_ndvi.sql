CREATE TABLE active_segment_ndvi (
    mountain_id varchar(80) NOT NULL,
    asset_id uuid NOT NULL,
    algorithm_version text NOT NULL,
    config_hash char(64) NOT NULL,
    PRIMARY KEY (mountain_id, asset_id),
    FOREIGN KEY (mountain_id, asset_id) REFERENCES mountain_raster_assets(mountain_id, asset_id)
);
