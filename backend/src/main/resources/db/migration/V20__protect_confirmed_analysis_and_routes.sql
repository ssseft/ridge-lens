SELECT set_config('search_path', format('%I, pg_catalog, public, pg_temp', current_schema()), true);

CREATE FUNCTION reject_confirmed_data_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    RAISE EXCEPTION '% is protected from TRUNCATE', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER mountain_analysis_snapshots_no_truncate
    BEFORE TRUNCATE ON mountain_analysis_snapshots
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER mountain_analysis_segments_no_truncate
    BEFORE TRUNCATE ON mountain_analysis_segments
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER mountain_analysis_metric_sets_no_truncate
    BEFORE TRUNCATE ON mountain_analysis_metric_sets
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER mountain_analysis_metric_segments_no_truncate
    BEFORE TRUNCATE ON mountain_analysis_metric_segments
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER trail_route_groups_no_truncate
    BEFORE TRUNCATE ON trail_route_groups
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER trail_routes_no_truncate
    BEFORE TRUNCATE ON trail_routes
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();

CREATE FUNCTION trail_route_path_key(candidate uuid) RETURNS geometry
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    WITH combined AS (
        SELECT ST_MakeLine(geom ORDER BY seq) AS geom
        FROM trail_route_segments WHERE route_id = candidate
    ), points AS (
        SELECT (dumped).path[1] AS pos, (dumped).geom AS geom
        FROM combined CROSS JOIN LATERAL ST_DumpPoints(combined.geom) AS dumped
    ), neighbors AS (
        SELECT pos, geom,
               lag(geom) OVER (ORDER BY pos) AS previous,
               lead(geom) OVER (ORDER BY pos) AS following,
               max(pos) OVER () AS last_pos
        FROM points
    ), normalized AS (
        SELECT pos, geom
        FROM neighbors
        WHERE pos = 1 OR pos = last_pos OR NOT (
            ST_Equals(geom, previous)
            OR (
                (ST_X(geom) - ST_X(previous)) * (ST_Y(following) - ST_Y(geom))
                  = (ST_Y(geom) - ST_Y(previous)) * (ST_X(following) - ST_X(geom))
                AND (ST_X(geom) - ST_X(previous)) * (ST_X(following) - ST_X(geom))
                  + (ST_Y(geom) - ST_Y(previous)) * (ST_Y(following) - ST_Y(geom)) > 0
            )
        )
    )
    SELECT ST_MakeLine(geom ORDER BY pos) FROM normalized
$$;

CREATE FUNCTION trail_route_paths_equal(first_route uuid, second_route uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
    WITH paths AS (
        SELECT trail_route_path_key(first_route) AS first_path,
               trail_route_path_key(second_route) AS second_path
    )
    SELECT ST_Equals(first_path, second_path)
       AND ST_AsEWKB(first_path) = ST_AsEWKB(second_path)
    FROM paths
$$;

CREATE FUNCTION reject_duplicate_verified_route_path() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF OLD.status = 'DRAFT' AND NEW.status = 'VERIFIED' THEN
        UPDATE trail_route_groups SET is_default = is_default WHERE id = OLD.group_id;
        IF EXISTS (
            SELECT 1 FROM trail_routes other
            WHERE other.group_id = OLD.group_id AND other.status = 'VERIFIED'
              AND trail_route_paths_equal(other.id, OLD.id)
        ) THEN
            RAISE EXCEPTION 'DUPLICATE_PATH' USING ERRCODE = '23505';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER guard_duplicate_verified_route_path
    BEFORE UPDATE OF status ON trail_routes
    FOR EACH ROW EXECUTE FUNCTION reject_duplicate_verified_route_path();

CREATE TRIGGER trail_route_segments_no_truncate
    BEFORE TRUNCATE ON trail_route_segments
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
