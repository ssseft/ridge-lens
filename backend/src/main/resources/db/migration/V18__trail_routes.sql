CREATE TABLE trail_route_groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    topology_version text NOT NULL,
    start_node text NOT NULL,
    end_node text NOT NULL CHECK (end_node <> start_node),
    access_condition text NOT NULL CHECK (btrim(access_condition) <> ''),
    label text NOT NULL CHECK (btrim(label) <> ''),
    is_default boolean NOT NULL DEFAULT false,
    approved_by text,
    approved_at timestamptz,
    UNIQUE (mountain_id, topology_version, start_node, end_node, access_condition)
);

CREATE UNIQUE INDEX trail_route_default ON trail_route_groups(mountain_id, topology_version)
    WHERE is_default;

CREATE TABLE trail_routes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES trail_route_groups(id),
    name text NOT NULL CHECK (btrim(name) <> ''),
    route_version integer NOT NULL CHECK (route_version > 0),
    source_refs text NOT NULL CHECK (btrim(source_refs) <> ''),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','VERIFIED','RETIRED')),
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by text,
    reviewed_at timestamptz,
    CHECK (status = 'DRAFT' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
    UNIQUE (group_id, name, route_version)
);

CREATE UNIQUE INDEX trail_route_current ON trail_routes(group_id,name) WHERE status='VERIFIED';

CREATE TABLE trail_route_segments (
    route_id uuid NOT NULL REFERENCES trail_routes(id),
    seq integer NOT NULL CHECK (seq >= 1),
    segment_id bigint NOT NULL REFERENCES trail_segments(id),
    direction text NOT NULL CHECK (direction IN ('FORWARD','REVERSE')),
    source_version text NOT NULL,
    geom geometry(LineString,4326) NOT NULL,
    length_m double precision NOT NULL CHECK (length_m > 0),
    PRIMARY KEY (route_id,seq),
    UNIQUE (route_id,segment_id)
);
