CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE mountains
    ADD COLUMN region text,
    ADD COLUMN elevation_m double precision,
    ADD COLUMN analysis_area geometry(MultiPolygon, 4326),
    ADD CONSTRAINT mountains_analysis_area_valid CHECK (
        analysis_area IS NULL OR
        (NOT ST_IsEmpty(analysis_area) AND ST_IsValid(analysis_area))
    );

CREATE INDEX mountains_analysis_area_gix ON mountains USING GIST (analysis_area);
