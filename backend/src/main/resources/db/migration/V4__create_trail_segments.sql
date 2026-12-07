CREATE TABLE trail_segments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    source_dataset text NOT NULL,
    source_version text NOT NULL,
    source_mountain_code text NOT NULL,
    source_id text NOT NULL,
    part_no integer NOT NULL DEFAULT 0 CHECK (part_no >= 0),
    source_mountain_name text,
    name text,
    difficulty text,
    surface text,
    source_reference_date date,
    source_attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
    geom geometry(LineString, 4326) NOT NULL,
    length_m double precision GENERATED ALWAYS AS (ST_Length(geom::geography)) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT trail_segments_valid_geom CHECK (
        NOT ST_IsEmpty(geom) AND ST_IsValid(geom)
        AND ST_NPoints(geom) >= 2 AND length_m > 0
        AND ST_CoveredBy(geom, ST_MakeEnvelope(-180, -90, 180, 90, 4326))
    ),
    CONSTRAINT trail_segments_source_uk UNIQUE (
        mountain_id, source_dataset, source_version,
        source_mountain_code, source_id, part_no
    )
);

CREATE INDEX trail_segments_mountain_idx ON trail_segments (mountain_id);
CREATE INDEX trail_segments_geom_gix ON trail_segments USING GIST (geom);
