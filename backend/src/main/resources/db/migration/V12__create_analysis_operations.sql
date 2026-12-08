ALTER TABLE mountain_raster_assets ADD COLUMN published boolean NOT NULL DEFAULT true;
ALTER TABLE mountain_raster_assets ALTER COLUMN published SET DEFAULT false;

CREATE TABLE source_files (
    id uuid PRIMARY KEY,
    sha256 char(64) NOT NULL,
    size_bytes bigint NOT NULL CHECK (size_bytes > 0),
    original_name text NOT NULL,
    uploaded_by text NOT NULL REFERENCES admin_accounts(username),
    uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mountain_dsm_files (
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    file_id uuid NOT NULL REFERENCES source_files(id),
    source text NOT NULL,
    source_version text NOT NULL,
    vertical_datum text NOT NULL,
    PRIMARY KEY (mountain_id,file_id)
);

CREATE TABLE mountain_trail_files (
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    file_id uuid NOT NULL REFERENCES source_files(id),
    source_version text NOT NULL,
    PRIMARY KEY (mountain_id,file_id,source_version)
);

CREATE TABLE analysis_jobs (
    id uuid PRIMARY KEY,
    mountain_id varchar(80) NOT NULL,
    kind text NOT NULL CHECK (kind IN ('INTAKE','NDVI','SUNLIGHT')),
    request_key char(64) NOT NULL,
    request jsonb NOT NULL,
    state text NOT NULL DEFAULT 'QUEUED' CHECK (state IN ('QUEUED','RUNNING','SUCCEEDED','FAILED','CANCELLED')),
    requested_by text NOT NULL REFERENCES admin_accounts(username),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    attempt integer NOT NULL DEFAULT 0,
    token uuid,
    lease_until timestamptz,
    result jsonb,
    error text,
    reviewed_by text REFERENCES admin_accounts(username),
    reviewed_at timestamptz,
    applied_at timestamptz,
    CHECK ((state = 'RUNNING') = (lease_until IS NOT NULL)),
    CHECK (state <> 'RUNNING' OR token IS NOT NULL)
);

CREATE UNIQUE INDEX analysis_jobs_live_key ON analysis_jobs(request_key)
    WHERE state IN ('QUEUED','RUNNING');
CREATE INDEX analysis_jobs_claim ON analysis_jobs(created_at) WHERE state IN ('QUEUED','RUNNING');

CREATE TABLE analysis_attempts (
    job_id uuid NOT NULL REFERENCES analysis_jobs(id),
    attempt integer NOT NULL,
    token uuid NOT NULL UNIQUE,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    outcome text,
    PRIMARY KEY (job_id,attempt)
);

CREATE TABLE analysis_publications (
    scope text PRIMARY KEY,
    revision integer NOT NULL DEFAULT 0,
    target jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE analysis_publication_history (
    scope text NOT NULL REFERENCES analysis_publications(scope),
    revision integer NOT NULL,
    target jsonb,
    changed_by text NOT NULL REFERENCES admin_accounts(username),
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (scope,revision)
);

CREATE TABLE active_segment_sunlight (
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    window_start timestamptz NOT NULL,
    window_end timestamptz NOT NULL,
    analysis_id text,
    PRIMARY KEY (mountain_id,window_start,window_end)
);
