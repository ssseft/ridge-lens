CREATE TABLE weather_station (
    id integer PRIMARY KEY,
    name text NOT NULL,
    longitude double precision NOT NULL,
    latitude double precision NOT NULL,
    elevation_m double precision NOT NULL
);

CREATE TABLE mountain_weather_station (
    mountain_id varchar(80) PRIMARY KEY REFERENCES mountains(id),
    station_id integer NOT NULL REFERENCES weather_station(id),
    override_station_id integer REFERENCES weather_station(id),
    selection_reason text NOT NULL
);

CREATE TABLE weather_sample (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    provider text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('observation', 'forecast')),
    source_code text NOT NULL,
    element text NOT NULL,
    issued_at timestamptz NOT NULL,
    valid_at timestamptz NOT NULL,
    collected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    value double precision,
    unit text NOT NULL,
    duration_minutes integer NOT NULL CHECK (duration_minutes >= 0),
    status text NOT NULL CHECK (status IN ('numeric', 'missing', 'range')),
    raw_record text NOT NULL,
    CHECK ((status = 'numeric') = (value IS NOT NULL)),
    CHECK (issued_at <= valid_at)
);

CREATE INDEX weather_sample_lookup ON weather_sample
    (provider, kind, source_code, valid_at, issued_at DESC, collected_at DESC, id DESC);

CREATE TABLE weather_fetch_status (
    provider text NOT NULL,
    kind text NOT NULL,
    source_code text NOT NULL,
    requested_from timestamptz NOT NULL,
    requested_to timestamptz NOT NULL,
    attempted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    status text NOT NULL,
    PRIMARY KEY (provider, kind, source_code)
);

INSERT INTO weather_station (id, name, longitude, latitude, elevation_m) VALUES
    (108, '서울', 126.96580, 37.57142, 85.67),
    (119, '수원', 126.98300, 37.25746, 39.81);
