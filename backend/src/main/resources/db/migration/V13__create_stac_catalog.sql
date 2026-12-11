CREATE TABLE stac_items (
    provider text NOT NULL,
    collection text NOT NULL,
    item_id text NOT NULL,
    datetime timestamptz,
    cloud_cover double precision,
    footprint geometry(Geometry, 4326) NOT NULL,
    properties jsonb NOT NULL,
    assets jsonb NOT NULL,
    item jsonb NOT NULL,
    first_seen_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, collection, item_id)
);

CREATE TABLE mountain_stac_items (
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    provider text NOT NULL,
    collection text NOT NULL,
    item_id text NOT NULL,
    PRIMARY KEY (mountain_id, provider, collection, item_id),
    FOREIGN KEY (provider, collection, item_id)
      REFERENCES stac_items(provider, collection, item_id) ON DELETE CASCADE
);

CREATE INDEX stac_items_footprint_gix ON stac_items USING GIST (footprint);
CREATE INDEX stac_items_datetime_idx ON stac_items (datetime DESC);
