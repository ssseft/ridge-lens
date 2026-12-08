CREATE TABLE segment_ndvi_stats (
    segment_id bigint NOT NULL REFERENCES trail_segments(id),
    asset_id uuid NOT NULL REFERENCES raster_assets(asset_id),
    algorithm_version text NOT NULL,
    config_hash char(64) NOT NULL,
    n_target integer NOT NULL CHECK (n_target >= 0),
    n_inside integer NOT NULL CHECK (n_inside >= 0 AND n_inside <= n_target),
    n_numeric integer NOT NULL CHECK (n_numeric >= 0 AND n_numeric <= n_inside),
    n_valid integer CHECK (n_valid >= 0 AND n_valid <= n_numeric),
    numeric_coverage double precision,
    valid_coverage double precision,
    mean_ndvi double precision,
    quality_mask_status text NOT NULL,
    mean_status text NOT NULL,
    computed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (segment_id, asset_id, algorithm_version, config_hash)
);
