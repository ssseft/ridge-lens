CREATE TABLE mountain_analysis_metric_sets (
    id uuid PRIMARY KEY,
    snapshot_id uuid NOT NULL REFERENCES mountain_analysis_snapshots(id) ON DELETE RESTRICT,
    aggregation_version text NOT NULL,
    status text NOT NULL CHECK (status IN ('BUILDING', 'READY')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (snapshot_id, aggregation_version),
    UNIQUE (id, snapshot_id)
);

CREATE TABLE mountain_analysis_metric_segments (
    metric_set_id uuid NOT NULL,
    snapshot_id uuid NOT NULL,
    segment_id bigint NOT NULL,
    length_m double precision NOT NULL CHECK (length_m >= 0),
    metrics jsonb NOT NULL,
    PRIMARY KEY (metric_set_id, segment_id),
    FOREIGN KEY (metric_set_id, snapshot_id)
        REFERENCES mountain_analysis_metric_sets(id, snapshot_id) ON DELETE RESTRICT,
    FOREIGN KEY (snapshot_id, segment_id)
        REFERENCES mountain_analysis_segments(snapshot_id, segment_id) ON DELETE RESTRICT
);

CREATE FUNCTION protect_analysis_metric_set() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' OR OLD.status <> 'BUILDING' OR NEW.status <> 'READY' THEN
        RAISE EXCEPTION 'confirmed analysis metric sets are immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER mountain_analysis_metric_sets_immutable
    BEFORE UPDATE OR DELETE ON mountain_analysis_metric_sets
    FOR EACH ROW EXECUTE FUNCTION protect_analysis_metric_set();

CREATE FUNCTION reject_analysis_metric_segment_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'analysis metric segment rows are immutable';
END;
$$;

CREATE FUNCTION require_building_metric_set() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM mountain_analysis_metric_sets
        WHERE id = NEW.metric_set_id AND snapshot_id = NEW.snapshot_id AND status = 'BUILDING'
    ) THEN
        RAISE EXCEPTION 'analysis metric set is not open for inserts';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER mountain_analysis_metric_segments_insert_guard
    BEFORE INSERT ON mountain_analysis_metric_segments
    FOR EACH ROW EXECUTE FUNCTION require_building_metric_set();

CREATE TRIGGER mountain_analysis_metric_segments_immutable
    BEFORE UPDATE OR DELETE ON mountain_analysis_metric_segments
    FOR EACH ROW EXECUTE FUNCTION reject_analysis_metric_segment_mutation();
