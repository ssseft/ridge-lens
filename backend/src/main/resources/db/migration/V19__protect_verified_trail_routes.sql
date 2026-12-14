-- Resolve guard queries in the migration schema even when a caller has temporary tables.
SELECT set_config('search_path', format('%I, pg_catalog, public, pg_temp', current_schema()), true);

CREATE FUNCTION trail_route_path_valid(candidate uuid) RETURNS boolean
LANGUAGE sql SET search_path FROM CURRENT AS $$
    WITH path AS (
        SELECT s.seq, s.source_version, g.start_node, g.end_node,
               t.mountain_id = g.mountain_id AND t.source_version = s.source_version
                   AND t.length_m = s.length_m AND ST_AsEWKB(s.geom) = ST_AsEWKB(
                       CASE WHEN s.direction = 'FORWARD' THEN t.geom ELSE ST_Reverse(t.geom) END
                   ) AS matches,
               ST_AsHEXEWKB(ST_StartPoint(s.geom)) AS entry_node,
               ST_AsHEXEWKB(ST_EndPoint(s.geom)) AS exit_node,
               row_number() OVER (ORDER BY s.seq) AS pos,
               count(*) OVER () AS total,
               lag(ST_AsHEXEWKB(ST_EndPoint(s.geom))) OVER (ORDER BY s.seq) AS previous_exit
        FROM trail_route_segments s
        JOIN trail_segments t ON t.id = s.segment_id
        JOIN trail_routes r ON r.id = s.route_id
        JOIN trail_route_groups g ON g.id = r.group_id
        WHERE s.route_id = candidate
    )
    -- Distinct coordinates can have a geography distance of zero.
    SELECT coalesce(
        bool_and(matches AND seq = pos
            AND entry_node = CASE WHEN pos = 1 THEN start_node ELSE previous_exit END
            AND (pos < total OR exit_node = end_node))
        AND count(DISTINCT entry_node) = count(*)
        AND bool_and(entry_node <> end_node)
        AND count(DISTINCT source_version) = 1,
        false
    ) FROM path
$$;

CREATE FUNCTION guard_trail_route_members() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    affected uuid[];
    parent_id uuid;
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        RAISE EXCEPTION 'route members must be changed row by row' USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'INSERT' THEN
        affected := ARRAY[NEW.route_id];
    ELSIF TG_OP = 'DELETE' THEN
        affected := ARRAY[OLD.route_id];
    ELSE
        affected := ARRAY[OLD.route_id, NEW.route_id];
    END IF;

    FOR parent_id IN SELECT DISTINCT id FROM unnest(affected) AS parents(id) ORDER BY id LOOP
        -- Write the parent tuple so a concurrent review using an older snapshot must retry.
        UPDATE trail_routes SET status = 'DRAFT' WHERE id = parent_id AND status = 'DRAFT';
        IF NOT FOUND THEN
            RAISE EXCEPTION 'route members can only be changed on a draft' USING ERRCODE = '23514';
        END IF;
    END LOOP;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER guard_trail_route_members
BEFORE INSERT OR UPDATE OR DELETE ON trail_route_segments
FOR EACH ROW EXECUTE FUNCTION guard_trail_route_members();

CREATE TRIGGER guard_trail_route_member_truncate
BEFORE TRUNCATE ON trail_route_segments
FOR EACH STATEMENT EXECUTE FUNCTION guard_trail_route_members();

CREATE FUNCTION guard_trail_route_versions() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'DRAFT' THEN
            RAISE EXCEPTION 'new route versions must start as drafts' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'DRAFT' THEN
            RAISE EXCEPTION 'reviewed route versions are retained' USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.status = 'DRAFT' AND NEW.status = 'DRAFT' THEN
        RETURN NEW;
    END IF;
    IF OLD.status = 'VERIFIED' AND NEW.status = 'RETIRED'
       AND to_jsonb(OLD) - 'status' = to_jsonb(NEW) - 'status' THEN
        RETURN NEW;
    END IF;
    IF OLD.status = 'DRAFT' AND NEW.status = 'VERIFIED'
       AND to_jsonb(OLD) - ARRAY['status','reviewed_by','reviewed_at']
         = to_jsonb(NEW) - ARRAY['status','reviewed_by','reviewed_at'] THEN
        -- Serialize group context changes with approval, including direct SQL approval.
        UPDATE trail_route_groups SET is_default = is_default WHERE id = OLD.group_id;
        IF trail_route_path_valid(OLD.id) THEN
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'route cannot be verified with an invalid path' USING ERRCODE = '23514';
    END IF;
    RAISE EXCEPTION 'reviewed route data is immutable; use a new version' USING ERRCODE = '23514';
END
$$;

CREATE TRIGGER guard_trail_route_versions
BEFORE INSERT OR UPDATE OR DELETE ON trail_routes
FOR EACH ROW EXECUTE FUNCTION guard_trail_route_versions();

CREATE FUNCTION guard_trail_route_group_context() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF ROW(OLD.id, OLD.mountain_id, OLD.topology_version, OLD.start_node, OLD.end_node, OLD.access_condition)
       IS DISTINCT FROM ROW(NEW.id, NEW.mountain_id, NEW.topology_version, NEW.start_node, NEW.end_node, NEW.access_condition)
       AND EXISTS (SELECT FROM trail_routes WHERE group_id = OLD.id AND status IN ('VERIFIED','RETIRED')) THEN
        RAISE EXCEPTION 'reviewed route group context is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END
$$;

CREATE TRIGGER guard_trail_route_group_context
BEFORE UPDATE ON trail_route_groups
FOR EACH ROW EXECUTE FUNCTION guard_trail_route_group_context();
