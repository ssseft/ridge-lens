CREATE TABLE mountain_analysis_snapshots (
                                             mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    id uuid PRIMARY KEY,
    reference_date date NOT NULL,
    as_of timestamptz NOT NULL,
    season text NOT NULL CHECK (season IN ('spring', 'summer', 'autumn', 'winter')),
    target_season_year integer NOT NULL CHECK (target_season_year BETWEEN 1 AND 9999),
    simulation_date date,
    window_start timestamptz,
    window_end timestamptz,
    context_hash char(64) NOT NULL UNIQUE,
    trail_version_ref char(64) NOT NULL,
    policy_version text,
    source_refs jsonb NOT NULL,
    status text NOT NULL CHECK (status IN ('READY', 'PARTIAL', 'UNAVAILABLE')),
    created_at timestamptz NOT NULL,
    CHECK ((window_start IS NULL) = (window_end IS NULL)),
    CHECK (window_start IS NULL OR window_start < window_end),
    CHECK ((simulation_date IS NULL) = (window_start IS NULL))
);

CREATE INDEX mountain_analysis_snapshots_mountain_created_idx
    ON mountain_analysis_snapshots (mountain_id, created_at DESC);

CREATE TABLE mountain_analysis_segments (
    snapshot_id uuid NOT NULL REFERENCES mountain_analysis_snapshots(id) ON DELETE RESTRICT,
    segment_id bigint NOT NULL REFERENCES trail_segments(id) ON DELETE RESTRICT,
    length_m double precision NOT NULL CHECK (length_m >= 0),
    geometry_signature char(32) NOT NULL,
    quality_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
    metric_source_refs jsonb NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (snapshot_id, segment_id)
);
