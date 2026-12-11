CREATE FUNCTION reject_analysis_snapshot_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER mountain_analysis_snapshots_immutable
    BEFORE UPDATE OR DELETE ON mountain_analysis_snapshots
    FOR EACH ROW EXECUTE FUNCTION reject_analysis_snapshot_mutation();

CREATE TRIGGER mountain_analysis_segments_immutable
    BEFORE UPDATE OR DELETE ON mountain_analysis_segments
    FOR EACH ROW EXECUTE FUNCTION reject_analysis_snapshot_mutation();
