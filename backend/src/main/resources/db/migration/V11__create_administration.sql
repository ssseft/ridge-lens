CREATE TABLE admin_accounts (
    username text PRIMARY KEY,
    salt bytea NOT NULL,
    password_hash bytea NOT NULL,
    enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE trail_inspections (
    id uuid PRIMARY KEY,
    segment_id bigint NOT NULL REFERENCES trail_segments(id),
    created_by text NOT NULL REFERENCES admin_accounts(username),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inspection_revisions (
    inspection_id uuid NOT NULL REFERENCES trail_inspections(id),
    revision integer NOT NULL CHECK (revision > 0),
    observed_at timestamptz NOT NULL,
    observed_until timestamptz,
    longitude double precision,
    latitude double precision,
    snow_state text NOT NULL CHECK (snow_state IN ('PRESENT','ABSENT','UNKNOWN')),
    ice_state text NOT NULL CHECK (ice_state IN ('PRESENT','ABSENT','UNKNOWN')),
    facility_note text,
    private_note text,
    action_at timestamptz,
    action_status text NOT NULL CHECK (action_status IN ('NONE','OPEN','DONE')),
    action_summary text,
    author text NOT NULL REFERENCES admin_accounts(username),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by text REFERENCES admin_accounts(username),
    reviewed_at timestamptz,
    PRIMARY KEY (inspection_id, revision),
    CHECK (observed_until IS NULL OR observed_until >= observed_at),
    CHECK ((longitude IS NULL AND latitude IS NULL) OR
        (longitude IS NOT NULL AND latitude IS NOT NULL AND longitude BETWEEN -180 AND 180 AND latitude BETWEEN -90 AND 90))
);

CREATE INDEX trail_inspections_segment ON trail_inspections(segment_id);
