CREATE TEMP TABLE import_segments (LIKE trail_segments INCLUDING GENERATED INCLUDING CONSTRAINTS)
    ON COMMIT DROP;
ALTER TABLE import_segments DROP COLUMN id, DROP COLUMN created_at,
    ADD PRIMARY KEY (source_mountain_code, source_id, part_no);

INSERT INTO import_segments (
    mountain_id, source_dataset, source_version, source_mountain_code, source_id, part_no,
    source_mountain_name, name, difficulty, surface, source_reference_date, source_attributes, geom
)
SELECT target.mountain_id, target.source_dataset, target.source_version,
       segment.source_mountain_code, segment.source_id, segment.part_no,
       segment.source_mountain_name, segment.name, segment.difficulty, segment.surface,
       segment.source_reference_date, segment.source_attributes, ST_GeomFromGeoJSON(segment.geometry)
FROM import_target AS target
CROSS JOIN import_payload AS payload
CROSS JOIN LATERAL jsonb_to_record(payload.segment) AS segment (
    source_mountain_code text, source_id text, part_no integer,
    source_mountain_name text, name text, difficulty text, surface text,
    source_reference_date date, source_attributes jsonb, geometry jsonb
);

CREATE TEMP VIEW import_matches AS
SELECT staged.*, stored.id AS stored_id,
       (staged.source_mountain_name, staged.name, staged.difficulty, staged.surface,
        staged.source_reference_date, staged.source_attributes, ST_AsEWKB(staged.geom))
       IS DISTINCT FROM
       (stored.source_mountain_name, stored.name, stored.difficulty, stored.surface,
        stored.source_reference_date, stored.source_attributes, ST_AsEWKB(stored.geom)) AS changed
FROM import_segments AS staged
LEFT JOIN trail_segments AS stored
    USING (mountain_id, source_dataset, source_version, source_mountain_code, source_id, part_no);

DO $$
BEGIN
    IF EXISTS (
        SELECT FROM import_segments CROSS JOIN import_target
        WHERE NOT ST_CoveredBy(geom, bounds)
    ) THEN
        RAISE EXCEPTION 'Trail coordinates are outside import bounds';
    END IF;

    IF EXISTS (SELECT FROM import_matches WHERE stored_id IS NOT NULL AND changed) THEN
        RAISE EXCEPTION 'Existing source key has changed geometry or attributes; a new dataset version is required';
    END IF;
END $$;

SELECT source_mountain_code, count(*) AS staged,
       count(stored_id) AS unchanged, count(*) - count(stored_id) AS to_insert,
       round(min(length_m)::numeric, 2) AS min_m, round(max(length_m)::numeric, 2) AS max_m,
       round(sum(length_m)::numeric, 2) AS total_m, ST_Extent(geom) AS bounds
FROM import_matches
GROUP BY source_mountain_code
ORDER BY source_mountain_code;

\if :dry_run
ROLLBACK;
\else
INSERT INTO trail_segments (
    mountain_id, source_dataset, source_version, source_mountain_code, source_id, part_no,
    source_mountain_name, name, difficulty, surface, source_reference_date, source_attributes, geom
)
SELECT mountain_id, source_dataset, source_version, source_mountain_code, source_id, part_no,
       source_mountain_name, name, difficulty, surface, source_reference_date, source_attributes, geom
FROM import_matches
WHERE stored_id IS NULL
ORDER BY source_mountain_code, source_id, part_no;

SELECT target.mountain_id, count(segment.id) AS total_segments,
       min(segment.id) AS first_id, max(segment.id) AS last_id
FROM import_target AS target LEFT JOIN trail_segments AS segment USING (mountain_id)
GROUP BY target.mountain_id;
COMMIT;
\endif
