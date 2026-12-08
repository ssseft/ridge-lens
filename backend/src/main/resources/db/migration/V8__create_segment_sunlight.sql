CREATE TABLE segment_sunlight (
    analysis_id text NOT NULL,
    segment_id bigint NOT NULL REFERENCES trail_segments(id) ON DELETE CASCADE,
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL,
    mean_sun_minutes double precision,
    coverage double precision,
    terrain_version text NOT NULL,
    trail_signature text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (analysis_id, segment_id, window_start, window_end),
    CHECK (window_start < window_end),
    CHECK (coverage BETWEEN 0 AND 1),
    CHECK (mean_sun_minutes >= 0 AND
           mean_sun_minutes <= EXTRACT(EPOCH FROM window_end - window_start) / 60 + 0.00001),
    CHECK ((mean_sun_minutes IS NOT NULL) = (coverage IS NOT NULL AND coverage > 0))
);

CREATE INDEX segment_sunlight_segment_window_idx
    ON segment_sunlight (segment_id, window_start, window_end);
