BEGIN;

CREATE TEMP TABLE import_target ON COMMIT DROP AS
SELECT id AS mountain_id, :'dataset'::text AS source_dataset, :'version'::text AS source_version,
       ST_MakeEnvelope(:'west'::double precision, :'south'::double precision,
                       :'east'::double precision, :'north'::double precision, 4326) AS bounds
FROM mountains
WHERE id = :'mountain_id'
  AND longitude BETWEEN :'west'::double precision AND :'east'::double precision
  AND latitude BETWEEN :'south'::double precision AND :'north'::double precision
FOR NO KEY UPDATE;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM import_target) THEN
        RAISE EXCEPTION 'Mountain is missing or its representative coordinates are outside import bounds';
    END IF;

    IF EXISTS (
        SELECT FROM trail_segments JOIN import_target USING (mountain_id)
        WHERE (trail_segments.source_dataset, trail_segments.source_version)
            <> (import_target.source_dataset, import_target.source_version)
    ) THEN
        RAISE EXCEPTION 'Mountain already has a different trail dataset or version';
    END IF;
END $$;

CREATE TEMP TABLE import_payload (segment jsonb NOT NULL) ON COMMIT DROP;
