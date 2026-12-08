ALTER TABLE raster_assets ADD COLUMN source_label text;

ALTER TABLE mountain_raster_assets
    ADD COLUMN season text,
    ADD COLUMN season_year integer;

-- December belongs to the winter that ends in the following year.
UPDATE mountain_raster_assets m
SET season = CASE
        WHEN EXTRACT(MONTH FROM a.observed_on) BETWEEN 3 AND 5 THEN 'spring'
        WHEN EXTRACT(MONTH FROM a.observed_on) BETWEEN 6 AND 8 THEN 'summer'
        WHEN EXTRACT(MONTH FROM a.observed_on) BETWEEN 9 AND 11 THEN 'autumn'
        ELSE 'winter'
    END,
    season_year = EXTRACT(YEAR FROM (a.observed_on + INTERVAL '1 month'))::integer
FROM raster_assets a
WHERE a.asset_id = m.asset_id;

ALTER TABLE mountain_raster_assets
    ALTER COLUMN season SET NOT NULL,
    ALTER COLUMN season_year SET NOT NULL,
    ADD CONSTRAINT mountain_raster_assets_season_check
        CHECK (season IN ('spring', 'summer', 'autumn', 'winter') AND season_year BETWEEN 1 AND 9999);
