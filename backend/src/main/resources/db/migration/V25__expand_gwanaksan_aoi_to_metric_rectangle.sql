-- Use one working extent for satellite search and NDVI generation:
-- a 1 km metric margin around the complete registered Gwanaksan trail extent.
WITH route_rectangle AS (
    SELECT ST_Envelope(
               ST_Expand(ST_Collect(ST_Transform(geom, 5186)), 1000)
           ) AS geom
    FROM trail_segments
    WHERE mountain_id = 'gwanaksan'
      AND source_dataset = 'forest-service-mountain-trails'
      AND source_version LIKE '2016-12-31/%'
)
UPDATE mountains m
SET analysis_area = ST_Multi(ST_Transform(r.geom, 4326)),
    stac_search_area = ST_Multi(ST_Transform(r.geom, 4326))
FROM route_rectangle r
WHERE m.id = 'gwanaksan'
  AND r.geom IS NOT NULL;

COMMENT ON COLUMN mountains.analysis_area IS
    'Provisional, data-derived working AOI; not an official mountain boundary.';

COMMENT ON COLUMN mountains.stac_search_area IS
    'Temporary satellite search AOI; not an official mountain boundary.';

DO $$
DECLARE
    analysis_geom geometry;
    search_geom geometry;
BEGIN
    SELECT analysis_area, stac_search_area
    INTO analysis_geom, search_geom
    FROM mountains
    WHERE id = 'gwanaksan';

    IF analysis_geom IS NULL OR search_geom IS NULL
       OR NOT ST_IsValid(analysis_geom) OR NOT ST_IsValid(search_geom)
       OR ST_GeometryType(analysis_geom) <> 'ST_MultiPolygon'
       OR ST_GeometryType(search_geom) <> 'ST_MultiPolygon' THEN
        RAISE EXCEPTION 'Gwanaksan rectangular AOI is missing, invalid, or has the wrong geometry type';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM trail_segments
        WHERE mountain_id = 'gwanaksan'
          AND source_dataset = 'forest-service-mountain-trails'
          AND source_version LIKE '2016-12-31/%'
    ) THEN
        RAISE EXCEPTION 'Gwanaksan trail extent is missing';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM trail_segments t
        WHERE t.mountain_id = 'gwanaksan'
          AND t.source_dataset = 'forest-service-mountain-trails'
          AND t.source_version LIKE '2016-12-31/%'
          AND (
              NOT ST_CoveredBy(ST_Transform(t.geom, 4326), analysis_geom)
              OR NOT ST_CoveredBy(ST_Transform(t.geom, 4326), search_geom)
          )
    ) THEN
        RAISE EXCEPTION 'Gwanaksan rectangular AOI does not cover every registered trail';
    END IF;
END
$$;
