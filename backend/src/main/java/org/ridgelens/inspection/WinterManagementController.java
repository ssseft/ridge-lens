package org.ridgelens.inspection;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.ridgelens.admin.AdminSessions;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.service.TrailService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/mountains/{mountain}/winter-plans")
class WinterManagementController {
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final TrailService trails;

  WinterManagementController(JdbcTemplate db, TransactionTemplate tx, TrailService trails) {
    this.db = db;
    this.tx = tx;
    this.trails = trails;
  }

  @GetMapping
  List<Plan> list(@PathVariable String mountain) {
    requireMountain(mountain);
    ResultSetExtractor<List<Plan>> extractor = rows -> collectPlans(rows, mountain);
    return db.query(
        """
        SELECT p.id,p.mountain_id,p.segment_id,p.source_version,
               pr.revision,pr.scheduled_on,pr.focus,pr.assignee,pr.note,pr.status,
               pr.author AS plan_author,pr.recorded_at AS plan_recorded_at,
               a.id AS action_id,ar.revision AS action_revision,ar.action_type,
               ar.planned_on AS action_planned_on,ar.status AS action_status,
               ar.completed_at,ar.note AS action_note,ar.author AS action_author,
               ar.recorded_at AS action_recorded_at
        FROM winter_inspection_plans p
        JOIN LATERAL (
            SELECT * FROM winter_inspection_plan_revisions
            WHERE plan_id=p.id ORDER BY revision DESC LIMIT 1
        ) pr ON true
        LEFT JOIN winter_maintenance_actions a ON a.plan_id=p.id
        LEFT JOIN LATERAL (
            SELECT * FROM winter_maintenance_action_revisions
            WHERE action_id=a.id ORDER BY revision DESC LIMIT 1
        ) ar ON true
        WHERE p.mountain_id=?
        ORDER BY pr.scheduled_on,p.created_at,a.created_at
        """,
        extractor,
        mountain);
  }

  Key createPlan(
      @PathVariable String mountain, @RequestBody PlanInput input, HttpServletRequest request) {
    requireMountain(mountain);
    validate(input);
    long segmentId = parseSegmentId(input.segmentId());
    trails.requireSegment(mountain, segmentId);
    String sourceVersion =
        db.queryForObject(
            "SELECT source_version FROM trail_segments WHERE mountain_id=? AND id=?",
            String.class,
            mountain,
            segmentId);
    String actor = AdminSessions.actor(request);
    return tx.execute(
        status -> {
          UUID id = UUID.randomUUID();
          db.update(
              "INSERT INTO winter_inspection_plans(id,mountain_id,segment_id,source_version,created_by) VALUES (?,?,?,?,?)",
              id,
              mountain,
              segmentId,
              sourceVersion,
              actor);
          insertPlanRevision(
              id,
              1,
              input.scheduledOn(),
              input.focus(),
              input.assignee(),
              input.note(),
              PlanStatus.PLANNED,
              actor);
          return new Key(id, 1);
        });
  }

  @PostMapping("/{planId}/revisions")
  Key revisePlan(
      @PathVariable String mountain,
      @PathVariable UUID planId,
      @RequestParam int expectedRevision,
      @RequestBody PlanRevisionInput input,
      HttpServletRequest request) {
    requireMountain(mountain);
    validate(input);
    String actor = AdminSessions.actor(request);
    return tx.execute(
        status -> {
          int latest = lockPlan(mountain, planId);
          requireRevision(expectedRevision, latest);
          insertPlanRevision(
              planId,
              latest + 1,
              input.scheduledOn(),
              input.focus(),
              input.assignee(),
              input.note(),
              input.status(),
              actor);
          return new Key(planId, latest + 1);
        });
  }

  @PostMapping("/{planId}/actions")
  Key createAction(
      @PathVariable String mountain,
      @PathVariable UUID planId,
      @RequestBody ActionInput input,
      HttpServletRequest request) {
    validate(input);
    String actor = AdminSessions.actor(request);
    return tx.execute(
        status -> {
          int planRevision = lockPlan(mountain, planId);
          String planStatus =
              db.queryForObject(
                  "SELECT status FROM winter_inspection_plan_revisions WHERE plan_id=? AND revision=?",
                  String.class,
                  planId,
                  planRevision);
          if (PlanStatus.CANCELLED.name().equals(planStatus))
            throw ApiException.badRequest("Cannot add an action to a cancelled plan");
          UUID id = UUID.randomUUID();
          db.update(
              "INSERT INTO winter_maintenance_actions(id,plan_id,created_by) VALUES (?,?,?)",
              id,
              planId,
              actor);
          insertActionRevision(
              id,
              1,
              input.actionType(),
              input.plannedOn(),
              ActionStatus.PLANNED,
              null,
              input.note(),
              actor);
          return new Key(id, 1);
        });
  }

  @PostMapping("/{planId}/actions/{actionId}/revisions")
  Key reviseAction(
      @PathVariable String mountain,
      @PathVariable UUID planId,
      @PathVariable UUID actionId,
      @RequestParam int expectedRevision,
      @RequestBody ActionRevisionInput input,
      HttpServletRequest request) {
    validate(input);
    String actor = AdminSessions.actor(request);
    return tx.execute(
        status -> {
          lockPlan(mountain, planId);
          int latest = lockAction(planId, actionId);
          requireRevision(expectedRevision, latest);
          insertActionRevision(
              actionId,
              latest + 1,
              input.actionType(),
              input.plannedOn(),
              input.status(),
              input.completedAt(),
              input.note(),
              actor);
          return new Key(actionId, latest + 1);
        });
  }

  private List<Plan> collectPlans(ResultSet rows, String mountain) throws SQLException {
    Map<UUID, PlanBuilder> plans = new LinkedHashMap<>();
    while (rows.next()) {
      UUID id = rows.getObject("id", UUID.class);
      PlanBuilder plan =
          plans.computeIfAbsent(
              id,
              ignored -> {
                try {
                  return new PlanBuilder(
                      id,
                      mountain,
                      Long.toString(rows.getLong("segment_id")),
                      rows.getString("source_version"),
                      rows.getInt("revision"),
                      rows.getObject("scheduled_on", LocalDate.class),
                      Focus.valueOf(rows.getString("focus")),
                      rows.getString("assignee"),
                      rows.getString("note"),
                      PlanStatus.valueOf(rows.getString("status")),
                      rows.getString("plan_author"),
                      rows.getObject("plan_recorded_at", OffsetDateTime.class));
                } catch (SQLException exception) {
                  throw new IllegalStateException(exception);
                }
              });
      UUID actionId = rows.getObject("action_id", UUID.class);
      if (actionId != null) {
        plan.actions.add(
            new Action(
                actionId,
                rows.getInt("action_revision"),
                ActionType.valueOf(rows.getString("action_type")),
                rows.getObject("action_planned_on", LocalDate.class),
                ActionStatus.valueOf(rows.getString("action_status")),
                rows.getObject("completed_at", OffsetDateTime.class),
                rows.getString("action_note"),
                rows.getString("action_author"),
                rows.getObject("action_recorded_at", OffsetDateTime.class)));
      }
    }
    return plans.values().stream().map(PlanBuilder::build).toList();
  }

  private void insertPlanRevision(
      UUID id,
      int revision,
      LocalDate scheduledOn,
      Focus focus,
      String assignee,
      String note,
      PlanStatus planStatus,
      String actor) {
    db.update(
        """
        INSERT INTO winter_inspection_plan_revisions
          (plan_id,revision,scheduled_on,focus,assignee,note,status,author)
        VALUES (?,?,?,?,?,?,?,?)
        """,
        id,
        revision,
        scheduledOn,
        focus.name(),
        clean(assignee),
        clean(note),
        planStatus.name(),
        actor);
  }

  private void insertActionRevision(
      UUID id,
      int revision,
      ActionType actionType,
      LocalDate plannedOn,
      ActionStatus actionStatus,
      OffsetDateTime completedAt,
      String note,
      String actor) {
    db.update(
        """
        INSERT INTO winter_maintenance_action_revisions
          (action_id,revision,action_type,planned_on,status,completed_at,note,author)
        VALUES (?,?,?,?,?,?,?,?)
        """,
        id,
        revision,
        actionType.name(),
        plannedOn,
        actionStatus.name(),
        completedAt,
        clean(note),
        actor);
  }

  private int lockPlan(String mountain, UUID planId) {
    var found =
        db.query(
            "SELECT id FROM winter_inspection_plans WHERE mountain_id=? AND id=? FOR UPDATE",
            (row, index) -> row.getObject(1, UUID.class),
            mountain,
            planId);
    if (found.isEmpty()) throw ApiException.notFound("Winter inspection plan not found");
    return db.queryForObject(
        "SELECT max(revision) FROM winter_inspection_plan_revisions WHERE plan_id=?",
        Integer.class,
        planId);
  }

  private int lockAction(UUID planId, UUID actionId) {
    var found =
        db.query(
            "SELECT id FROM winter_maintenance_actions WHERE plan_id=? AND id=? FOR UPDATE",
            (row, index) -> row.getObject(1, UUID.class),
            planId,
            actionId);
    if (found.isEmpty()) throw ApiException.notFound("Winter maintenance action not found");
    return db.queryForObject(
        "SELECT max(revision) FROM winter_maintenance_action_revisions WHERE action_id=?",
        Integer.class,
        actionId);
  }

  private void requireMountain(String mountain) {
    if (!Boolean.TRUE.equals(
        db.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM mountains WHERE id=?)", Boolean.class, mountain)))
      throw ApiException.notFound("Mountain not found");
  }

  private static void requireRevision(int expected, int latest) {
    if (expected != latest) throw ApiException.conflict("Winter management revision changed");
  }

  private static void validate(PlanInput input) {
    if (input.segmentId() == null
        || input.segmentId().isBlank()
        || input.scheduledOn() == null
        || input.focus() == null
        || !validText(input.assignee(), 120)
        || !validText(input.note(), 2000))
      throw ApiException.badRequest("Invalid winter inspection plan");
  }

  private static void validate(PlanRevisionInput input) {
    if (input.scheduledOn() == null
        || input.focus() == null
        || input.status() == null
        || !validText(input.assignee(), 120)
        || !validText(input.note(), 2000))
      throw ApiException.badRequest("Invalid winter inspection plan revision");
  }

  private static void validate(ActionInput input) {
    if (input.actionType() == null || input.plannedOn() == null || !validText(input.note(), 2000))
      throw ApiException.badRequest("Invalid winter maintenance action");
  }

  private static void validate(ActionRevisionInput input) {
    if (input.actionType() == null
        || input.plannedOn() == null
        || input.status() == null
        || ((input.status() == ActionStatus.COMPLETED) != (input.completedAt() != null))
        || !validText(input.note(), 2000))
      throw ApiException.badRequest("Invalid winter maintenance action revision");
  }

  private static boolean validText(String value, int maxLength) {
    return value == null || value.length() <= maxLength;
  }

  private static long parseSegmentId(String value) {
    try {
      long id = Long.parseLong(value);
      if (id <= 0) throw ApiException.badRequest("Invalid trail segment ID");
      return id;
    } catch (NumberFormatException exception) {
      throw ApiException.badRequest("Invalid trail segment ID");
    }
  }

  private static String clean(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  enum Focus {
    ROUTINE,
    SNOW,
    ICE
  }

  enum PlanStatus {
    PLANNED,
    CANCELLED
  }

  enum ActionType {
    SNOW_CLEARANCE,
    ICE_TREATMENT,
    TEMPORARY_CONTROL,
    OTHER
  }

  enum ActionStatus {
    PLANNED,
    IN_PROGRESS,
    COMPLETED,
    CANCELLED
  }

  record PlanInput(
      String segmentId, LocalDate scheduledOn, Focus focus, String assignee, String note) {}

  record PlanRevisionInput(
      LocalDate scheduledOn, Focus focus, String assignee, String note, PlanStatus status) {}

  record ActionInput(ActionType actionType, LocalDate plannedOn, String note) {}

  record ActionRevisionInput(
      ActionType actionType,
      LocalDate plannedOn,
      ActionStatus status,
      OffsetDateTime completedAt,
      String note) {}

  record Plan(
      UUID id,
      String mountainId,
      String segmentId,
      String sourceVersion,
      int revision,
      LocalDate scheduledOn,
      Focus focus,
      String assignee,
      String note,
      PlanStatus status,
      String author,
      OffsetDateTime recordedAt,
      List<Action> actions) {}

  record Action(
      UUID id,
      int revision,
      ActionType actionType,
      LocalDate plannedOn,
      ActionStatus status,
      OffsetDateTime completedAt,
      String note,
      String author,
      OffsetDateTime recordedAt) {}

  record Key(UUID id, int revision) {}

  private static final class PlanBuilder {
    private final UUID id;
    private final String mountainId;
    private final String segmentId;
    private final String sourceVersion;
    private final int revision;
    private final LocalDate scheduledOn;
    private final Focus focus;
    private final String assignee;
    private final String note;
    private final PlanStatus status;
    private final String author;
    private final OffsetDateTime recordedAt;
    private final List<Action> actions = new ArrayList<>();

    private PlanBuilder(
        UUID id,
        String mountainId,
        String segmentId,
        String sourceVersion,
        int revision,
        LocalDate scheduledOn,
        Focus focus,
        String assignee,
        String note,
        PlanStatus status,
        String author,
        OffsetDateTime recordedAt) {
      this.id = id;
      this.mountainId = mountainId;
      this.segmentId = segmentId;
      this.sourceVersion = sourceVersion;
      this.revision = revision;
      this.scheduledOn = scheduledOn;
      this.focus = focus;
      this.assignee = assignee;
      this.note = note;
      this.status = status;
      this.author = author;
      this.recordedAt = recordedAt;
    }

    private Plan build() {
      return new Plan(
          id,
          mountainId,
          segmentId,
          sourceVersion,
          revision,
          scheduledOn,
          focus,
          assignee,
          note,
          status,
          author,
          recordedAt,
          List.copyOf(actions));
    }
  }
}
