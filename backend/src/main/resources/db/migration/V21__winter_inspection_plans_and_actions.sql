CREATE TABLE winter_inspection_plans (
    id uuid PRIMARY KEY,
    mountain_id varchar(80) NOT NULL REFERENCES mountains(id),
    segment_id bigint NOT NULL REFERENCES trail_segments(id),
    source_version text NOT NULL,
    created_by text NOT NULL REFERENCES admin_accounts(username),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX winter_inspection_plans_mountain_schedule_idx
    ON winter_inspection_plans(mountain_id, created_at);
CREATE INDEX winter_inspection_plans_segment_idx
    ON winter_inspection_plans(segment_id);

CREATE TABLE winter_inspection_plan_revisions (
    plan_id uuid NOT NULL REFERENCES winter_inspection_plans(id),
    revision integer NOT NULL CHECK (revision > 0),
    scheduled_on date NOT NULL,
    focus text NOT NULL CHECK (focus IN ('ROUTINE', 'SNOW', 'ICE')),
    assignee text,
    note text,
    status text NOT NULL CHECK (status IN ('PLANNED', 'CANCELLED')),
    author text NOT NULL REFERENCES admin_accounts(username),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (plan_id, revision)
);

CREATE TABLE winter_maintenance_actions (
    id uuid PRIMARY KEY,
    plan_id uuid NOT NULL REFERENCES winter_inspection_plans(id),
    created_by text NOT NULL REFERENCES admin_accounts(username),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX winter_maintenance_actions_plan_idx
    ON winter_maintenance_actions(plan_id, created_at);

CREATE TABLE winter_maintenance_action_revisions (
    action_id uuid NOT NULL REFERENCES winter_maintenance_actions(id),
    revision integer NOT NULL CHECK (revision > 0),
    action_type text NOT NULL CHECK (
        action_type IN ('SNOW_CLEARANCE', 'ICE_TREATMENT', 'TEMPORARY_CONTROL', 'OTHER')
    ),
    planned_on date NOT NULL,
    status text NOT NULL CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    completed_at timestamptz,
    note text,
    author text NOT NULL REFERENCES admin_accounts(username),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (action_id, revision),
    CHECK ((status = 'COMPLETED' AND completed_at IS NOT NULL)
        OR (status <> 'COMPLETED' AND completed_at IS NULL))
);

CREATE FUNCTION reject_winter_management_history_change() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER winter_inspection_plans_immutable
    BEFORE UPDATE OR DELETE ON winter_inspection_plans
    FOR EACH ROW EXECUTE FUNCTION reject_winter_management_history_change();
CREATE TRIGGER winter_inspection_plan_revisions_immutable
    BEFORE UPDATE OR DELETE ON winter_inspection_plan_revisions
    FOR EACH ROW EXECUTE FUNCTION reject_winter_management_history_change();
CREATE TRIGGER winter_maintenance_actions_immutable
    BEFORE UPDATE OR DELETE ON winter_maintenance_actions
    FOR EACH ROW EXECUTE FUNCTION reject_winter_management_history_change();
CREATE TRIGGER winter_maintenance_action_revisions_immutable
    BEFORE UPDATE OR DELETE ON winter_maintenance_action_revisions
    FOR EACH ROW EXECUTE FUNCTION reject_winter_management_history_change();

CREATE TRIGGER winter_inspection_plans_no_truncate
    BEFORE TRUNCATE ON winter_inspection_plans
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER winter_inspection_plan_revisions_no_truncate
    BEFORE TRUNCATE ON winter_inspection_plan_revisions
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER winter_maintenance_actions_no_truncate
    BEFORE TRUNCATE ON winter_maintenance_actions
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
CREATE TRIGGER winter_maintenance_action_revisions_no_truncate
    BEFORE TRUNCATE ON winter_maintenance_action_revisions
    FOR EACH STATEMENT EXECUTE FUNCTION reject_confirmed_data_truncate();
