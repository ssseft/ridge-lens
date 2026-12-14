ALTER TABLE mountain_analysis_snapshots ADD COLUMN segments_sealed boolean NOT NULL DEFAULT false;
LOCK TABLE mountain_analysis_segments, mountain_analysis_metric_sets,
    mountain_analysis_metric_segments IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    bad_snapshot uuid;
    bad_set uuid;
BEGIN
    SELECT s.id INTO bad_snapshot
    FROM mountain_analysis_snapshots s
    WHERE s.source_refs #> '{trails,segmentCount}' IS DISTINCT FROM
        (SELECT to_jsonb(count(*)) FROM mountain_analysis_segments t WHERE t.snapshot_id = s.id)
       OR EXISTS (
           SELECT 1 FROM mountain_analysis_segments t JOIN trail_segments l ON l.id = t.segment_id
           WHERE t.snapshot_id = s.id AND l.mountain_id <> s.mountain_id
       )
    LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Snapshot % has an inconsistent trail population', bad_snapshot;
    END IF;

    SELECT m.id, m.snapshot_id INTO bad_set, bad_snapshot
    FROM mountain_analysis_metric_sets m
    WHERE m.status = 'READY' AND EXISTS (
        SELECT t.segment_id FROM mountain_analysis_segments t WHERE t.snapshot_id = m.snapshot_id
        EXCEPT
        SELECT r.segment_id FROM mountain_analysis_metric_segments r WHERE r.metric_set_id = m.id
    )
    LIMIT 1;
    -- V16 foreign keys already guarantee that READY cannot contain extra segment IDs.
    IF FOUND THEN
        RAISE EXCEPTION 'READY metric set % does not cover snapshot %', bad_set, bad_snapshot;
    END IF;
END;
$$;

DROP TRIGGER mountain_analysis_snapshots_immutable ON mountain_analysis_snapshots;
UPDATE mountain_analysis_snapshots SET segments_sealed = true;

CREATE FUNCTION protect_snapshot_seal() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.segments_sealed THEN
            RAISE EXCEPTION 'Snapshot must begin unsealed';
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Snapshot rows are immutable';
    ELSE
        IF OLD.segments_sealed OR NOT NEW.segments_sealed
           OR (to_jsonb(OLD) - 'segments_sealed') <> (to_jsonb(NEW) - 'segments_sealed') THEN
            RAISE EXCEPTION 'Snapshot rows are immutable except for initial sealing';
        END IF;
        IF NEW.source_refs #> '{trails,segmentCount}' IS DISTINCT FROM
           (SELECT to_jsonb(count(*)) FROM mountain_analysis_segments WHERE snapshot_id = NEW.id) THEN
            RAISE EXCEPTION 'Snapshot % has an incomplete trail population', NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER mountain_analysis_snapshots_immutable
    BEFORE INSERT OR UPDATE OR DELETE ON mountain_analysis_snapshots
    FOR EACH ROW EXECUTE FUNCTION protect_snapshot_seal();

CREATE FUNCTION require_snapshot_seal_at_commit() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM mountain_analysis_snapshots WHERE id = NEW.id AND segments_sealed) THEN
        RAISE EXCEPTION 'Snapshot % must be sealed in its creation transaction', NEW.id;
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER mountain_analysis_snapshots_require_seal
    AFTER INSERT ON mountain_analysis_snapshots
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION require_snapshot_seal_at_commit();

CREATE FUNCTION require_open_snapshot() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM mountain_analysis_snapshots s JOIN trail_segments t ON t.mountain_id = s.mountain_id
        WHERE s.id = NEW.snapshot_id AND t.id = NEW.segment_id AND NOT s.segments_sealed
        FOR UPDATE OF s
    ) THEN
        RAISE EXCEPTION 'Snapshot % is not open for this segment', NEW.snapshot_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER mountain_analysis_segments_insert_guard
    BEFORE INSERT ON mountain_analysis_segments
    FOR EACH ROW EXECUTE FUNCTION require_open_snapshot();

DROP TRIGGER mountain_analysis_metric_sets_immutable ON mountain_analysis_metric_sets;

CREATE OR REPLACE FUNCTION protect_analysis_metric_set() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Analysis metric sets are immutable';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM mountain_analysis_snapshots WHERE id = NEW.snapshot_id AND segments_sealed
    ) THEN
        RAISE EXCEPTION 'Analysis requires a sealed snapshot';
    END IF;
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'BUILDING' THEN
            RAISE EXCEPTION 'Analysis metric set must begin BUILDING';
        END IF;
    ELSE
        IF OLD.status <> 'BUILDING' OR NEW.status <> 'READY'
           OR (to_jsonb(OLD) - 'status') <> (to_jsonb(NEW) - 'status') THEN
            RAISE EXCEPTION 'Analysis metric sets are immutable except for READY transition';
        END IF;
        IF (SELECT count(*) FROM mountain_analysis_metric_segments WHERE metric_set_id = NEW.id) <>
           (SELECT count(*) FROM mountain_analysis_segments WHERE snapshot_id = NEW.snapshot_id) THEN
            RAISE EXCEPTION 'Analysis metric set % is incomplete', NEW.id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER mountain_analysis_metric_sets_immutable
    BEFORE INSERT OR UPDATE OR DELETE ON mountain_analysis_metric_sets
    FOR EACH ROW EXECUTE FUNCTION protect_analysis_metric_set();

CREATE OR REPLACE FUNCTION require_building_metric_set() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM mountain_analysis_metric_sets
        WHERE id = NEW.metric_set_id AND snapshot_id = NEW.snapshot_id AND status = 'BUILDING'
        FOR UPDATE
    ) THEN
        RAISE EXCEPTION 'analysis metric set is not open for inserts';
    END IF;
    RETURN NEW;
END;
$$;
