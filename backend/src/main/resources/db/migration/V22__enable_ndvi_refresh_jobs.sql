ALTER TABLE analysis_jobs DROP CONSTRAINT analysis_jobs_kind_check;

ALTER TABLE analysis_jobs
    ADD CONSTRAINT analysis_jobs_kind_check
    CHECK (kind IN ('INTAKE', 'NDVI', 'SUNLIGHT', 'NDVI_REFRESH'));
