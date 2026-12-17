ALTER TABLE mountains
    ADD COLUMN stac_search_area geometry(MultiPolygon, 4326),
    ADD CONSTRAINT mountains_stac_search_area_valid CHECK (
        stac_search_area IS NULL OR
        (NOT ST_IsEmpty(stac_search_area) AND ST_IsValid(stac_search_area))
    );

CREATE INDEX mountains_stac_search_area_gix ON mountains USING GIST (stac_search_area);

COMMENT ON COLUMN mountains.stac_search_area IS
    '임시 위성영상 검색 범위. 공식 산 경계 또는 분석 영역을 의미하지 않음.';

INSERT INTO mountains (id, name, longitude, latitude, stac_search_area)
VALUES (
    'bukhansan',
    '북한산',
    126.9780,
    37.6580,
    ST_GeomFromText(
        'MULTIPOLYGON(((126.890 37.610, 126.900 37.640, 126.910 37.675, 126.923 37.710, 126.941 37.742, 126.970 37.760, 127.000 37.750, 127.025 37.725, 127.040 37.695, 127.034 37.665, 127.017 37.635, 126.992 37.610, 126.960 37.598, 126.925 37.601, 126.890 37.610)))',
        4326
    )
)
ON CONFLICT (id) DO UPDATE SET stac_search_area = EXCLUDED.stac_search_area;

UPDATE mountains
SET stac_search_area = ST_GeomFromText(
    'MULTIPOLYGON(((126.922 37.420, 126.920 37.436, 126.930 37.455, 126.946 37.468, 126.969 37.474, 126.991 37.468, 127.006 37.451, 127.008 37.432, 126.990 37.416, 126.956 37.411, 126.922 37.420)))',
    4326
)
WHERE id = 'gwanaksan';
