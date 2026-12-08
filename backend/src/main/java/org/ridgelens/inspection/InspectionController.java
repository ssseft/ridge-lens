package org.ridgelens.inspection;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.ridgelens.admin.AdminSessions;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.service.TrailService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
class InspectionController {
  private final JdbcTemplate db;
  private final TransactionTemplate tx;
  private final TrailService trails;

  InspectionController(JdbcTemplate db, TransactionTemplate tx, TrailService trails) {
    this.db = db;
    this.tx = tx;
    this.trails = trails;
  }

  @GetMapping("/api/mountains/{mountain}/trails/{segment}/inspections")
  List<PublicInspection> published(@PathVariable String mountain, @PathVariable long segment) {
    trails.requireSegment(mountain, segment);
    return db.query(
        """
        SELECT observed_at,snow_state,ice_state,action_summary FROM (
            SELECT DISTINCT ON (i.id) r.* FROM trail_inspections i
            JOIN inspection_revisions r ON r.inspection_id=i.id
            WHERE i.segment_id=? AND r.reviewed_at IS NOT NULL
            ORDER BY i.id,r.revision DESC
        ) visible ORDER BY observed_at DESC,inspection_id
        """,
        (row, i) ->
            new PublicInspection(
                row.getObject("observed_at", OffsetDateTime.class),
                row.getString("snow_state"),
                row.getString("ice_state"),
                row.getString("action_summary")),
        segment);
  }

  @GetMapping("/api/admin/mountains/{mountain}/trails/{segment}/inspections")
  List<Revision> history(@PathVariable String mountain, @PathVariable long segment) {
    trails.requireSegment(mountain, segment);
    return db.query(
        """
        SELECT r.* FROM trail_inspections i JOIN inspection_revisions r ON r.inspection_id=i.id
        WHERE i.segment_id=? ORDER BY observed_at DESC,inspection_id,revision DESC
        """,
        (row, index) ->
            new Revision(
                row.getObject("inspection_id", UUID.class),
                row.getInt("revision"),
                read(row),
                row.getString("author"),
                row.getObject("reviewed_at", OffsetDateTime.class)),
        segment);
  }

  @PostMapping("/api/admin/mountains/{mountain}/trails/{segment}/inspections")
  Key create(
      @PathVariable String mountain,
      @PathVariable long segment,
      @RequestBody Observation input,
      HttpServletRequest request) {
    trails.requireSegment(mountain, segment);
    validate(input);
    String actor = AdminSessions.actor(request);
    return tx.execute(
        status -> {
          UUID id = UUID.randomUUID();
          db.update(
              "INSERT INTO trail_inspections(id,segment_id,created_by) VALUES (?,?,?)",
              id,
              segment,
              actor);
          insert(id, 1, input, actor);
          return new Key(id, 1);
        });
  }

  @PostMapping("/api/admin/mountains/{mountain}/trails/{segment}/inspections/{id}/revisions")
  Key revise(
      @PathVariable String mountain,
      @PathVariable long segment,
      @PathVariable UUID id,
      @RequestParam int expectedRevision,
      @RequestBody Observation input,
      HttpServletRequest request) {
    validate(input);
    return tx.execute(
        status -> {
          requireRevision(mountain, segment, id, expectedRevision);
          insert(id, expectedRevision + 1, input, AdminSessions.actor(request));
          return new Key(id, expectedRevision + 1);
        });
  }

  @PostMapping("/api/admin/mountains/{mountain}/trails/{segment}/inspections/{id}/review")
  void review(
      @PathVariable String mountain,
      @PathVariable long segment,
      @PathVariable UUID id,
      @RequestParam int expectedRevision,
      HttpServletRequest request) {
    tx.executeWithoutResult(
        status -> {
          requireRevision(mountain, segment, id, expectedRevision);
          db.update(
              "UPDATE inspection_revisions SET reviewed_by=?,reviewed_at=now() WHERE inspection_id=? AND revision=? AND reviewed_at IS NULL",
              AdminSessions.actor(request),
              id,
              expectedRevision);
        });
  }

  private void requireRevision(String mountain, long segment, UUID id, int expected) {
    var locked =
        db.query(
            """
        SELECT i.id FROM trail_inspections i JOIN trail_segments t ON t.id=i.segment_id
        WHERE t.mountain_id=? AND t.id=? AND i.id=? FOR UPDATE OF i
        """,
            (row, i) -> row.getObject(1, UUID.class),
            mountain,
            segment,
            id);
    if (locked.isEmpty()) throw ApiException.notFound("Inspection not found");
    if (db.queryForObject(
            "SELECT max(revision) FROM inspection_revisions WHERE inspection_id=?",
            Integer.class,
            id)
        != expected) throw ApiException.conflict("Inspection revision changed");
  }

  private void insert(UUID id, int revision, Observation o, String actor) {
    db.update(
        """
        INSERT INTO inspection_revisions(inspection_id,revision,observed_at,observed_until,longitude,latitude,
          snow_state,ice_state,facility_note,private_note,action_at,action_status,action_summary,author)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        """,
        id,
        revision,
        o.observedAt(),
        o.observedUntil(),
        o.longitude(),
        o.latitude(),
        o.snowState().name(),
        o.iceState().name(),
        o.facilityNote(),
        o.privateNote(),
        o.actionAt(),
        o.actionStatus().name(),
        o.actionSummary(),
        actor);
  }

  private static void validate(Observation o) {
    if (o.observedAt() == null
        || (o.observedUntil() != null && o.observedUntil().isBefore(o.observedAt()))
        || o.snowState() == null
        || o.iceState() == null
        || o.actionStatus() == null
        || (o.longitude() == null) != (o.latitude() == null)
        || (o.longitude() != null
            && !(Math.abs(o.longitude()) <= 180 && Math.abs(o.latitude()) <= 90))) {
      throw ApiException.badRequest("Invalid observation or location");
    }
  }

  private static Observation read(ResultSet row) throws SQLException {
    return new Observation(
        row.getObject("observed_at", OffsetDateTime.class),
        row.getObject("observed_until", OffsetDateTime.class),
        row.getObject("longitude", Double.class),
        row.getObject("latitude", Double.class),
        State.valueOf(row.getString("snow_state")),
        State.valueOf(row.getString("ice_state")),
        row.getString("facility_note"),
        row.getString("private_note"),
        row.getObject("action_at", OffsetDateTime.class),
        Action.valueOf(row.getString("action_status")),
        row.getString("action_summary"));
  }

  enum State {
    PRESENT,
    ABSENT,
    UNKNOWN
  }

  enum Action {
    NONE,
    OPEN,
    DONE
  }

  record Observation(
      OffsetDateTime observedAt,
      OffsetDateTime observedUntil,
      Double longitude,
      Double latitude,
      State snowState,
      State iceState,
      String facilityNote,
      String privateNote,
      OffsetDateTime actionAt,
      Action actionStatus,
      String actionSummary) {}

  record PublicInspection(
      OffsetDateTime observedAt, String snowState, String iceState, String actionSummary) {}

  record Revision(
      UUID id, int revision, Observation observation, String author, OffsetDateTime reviewedAt) {}

  record Key(UUID id, int revision) {}
}
