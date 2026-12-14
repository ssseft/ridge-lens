package org.ridgelens.route;

import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
@RequiredArgsConstructor
@Transactional(isolation = Isolation.REPEATABLE_READ)
public class RouteService {
  private final JdbcTemplate db;
  private final JsonMapper json;

  public record Member(Integer seq, String segmentId, String direction) {}

  public record Draft(
      String topologyVersion,
      UUID groupId,
      String label,
      String accessCondition,
      String startNode,
      String endNode,
      String name,
      int routeVersion,
      String sourceRefs,
      List<Member> members) {}

  public record Review(String topologyVersion, boolean accessConfirmed, boolean makeDefault) {}

  public record Endpoint(
      String segmentId, String sourceVersion, String startNode, String endNode) {}

  public record Catalog(String topologyVersion, List<Endpoint> endpoints, List<JsonNode> groups) {}

  private String topology(String mountain) {
    var versions =
        db.queryForList(
            """
            SELECT encode(sha256(convert_to(coalesce(string_agg(jsonb_build_array(t.id,t.source_dataset,
            t.source_version,t.source_mountain_code,t.source_id,t.part_no,ST_AsHEXEWKB(t.geom),t.length_m)::text,
            ',' ORDER BY t.id) FILTER (WHERE t.id IS NOT NULL),''),'UTF8')),'hex')
            FROM mountains m LEFT JOIN trail_segments t ON t.mountain_id=m.id WHERE m.id=? GROUP BY m.id
            """,
            String.class,
            mountain);
    if (versions.isEmpty()) throw ApiException.notFound();
    return versions.get(0);
  }

  public Catalog list(String mountain) {
    var version = topology(mountain);
    var endpoints =
        db.query(
            """
            SELECT id,source_version,ST_AsHEXEWKB(ST_StartPoint(geom)),ST_AsHEXEWKB(ST_EndPoint(geom))
            FROM trail_segments WHERE mountain_id=? ORDER BY id
            """,
            (r, i) -> new Endpoint(r.getString(1), r.getString(2), r.getString(3), r.getString(4)),
            mountain);
    var groups =
        db.query(
            """
            WITH routes AS (
            SELECT r.*,CASE WHEN g.topology_version<>? THEN 'STALE' ELSE r.status END effective,
            sum(s.length_m ORDER BY s.seq) metres,
            jsonb_agg(jsonb_build_object('type','Feature','geometry',ST_AsGeoJSON(s.geom,17)::jsonb,
            'properties',jsonb_build_object('seq',s.seq,'segmentId',s.segment_id::text,
            'direction',s.direction,'lengthM',s.length_m,'sourceVersion',s.source_version,
            'entryNode',ST_AsHEXEWKB(ST_StartPoint(s.geom)),'exitNode',ST_AsHEXEWKB(ST_EndPoint(s.geom))))
            ORDER BY s.seq) features
            FROM trail_routes r JOIN trail_route_groups g ON g.id=r.group_id
            JOIN trail_route_segments s ON s.route_id=r.id WHERE g.mountain_id=? GROUP BY r.id,g.id
            )
            SELECT jsonb_build_object('groupId',g.id,'label',g.label,'accessCondition',g.access_condition,
            'startNode',g.start_node,'endNode',g.end_node,'topologyVersion',g.topology_version,
            'isDefault',g.is_default AND g.topology_version=?,'approvedBy',g.approved_by,'approvedAt',g.approved_at,
            'comparisonStatus',CASE count(*) FILTER(WHERE effective='VERIFIED')
            WHEN 0 THEN 'NO_VERIFIED_ROUTES' WHEN 1 THEN 'INSUFFICIENT_ROUTES' ELSE 'COMPARABLE' END,
            'routes',jsonb_agg(jsonb_build_object('routeId',r.id,'name',r.name,'routeVersion',r.route_version,
            'status',effective,'sourceRefs',r.source_refs,'createdBy',r.created_by,'createdAt',r.created_at,
            'reviewedBy',r.reviewed_by,'reviewedAt',r.reviewed_at,'lengthM',metres,
            'members',jsonb_build_object('type','FeatureCollection','features',features)) ORDER BY r.name,r.route_version))
            FROM trail_route_groups g JOIN routes r ON g.id=r.group_id GROUP BY g.id ORDER BY g.id
            """,
            (r, i) -> json.readTree(r.getString(1)),
            version,
            mountain,
            version);
    return new Catalog(version, endpoints, groups);
  }

  private void checkVersion(String mountain, String version) {
    if (!topology(mountain).equals(version)) throw ApiException.conflict("STALE_TOPOLOGY");
  }

  private static boolean blank(String s) {
    return s == null || s.isBlank();
  }

  public UUID register(String mountain, Draft d, String actor) {
    checkVersion(mountain, d.topologyVersion);
    if (blank(d.name)
        || blank(d.sourceRefs)
        || blank(d.accessCondition)
        || blank(d.startNode)
        || blank(d.endNode)
        || d.startNode.equals(d.endNode)
        || d.routeVersion < 1
        || d.members == null
        || d.members.isEmpty()) throw ApiException.badRequest();
    try {
      UUID group = d.groupId;
      if (group == null) {
        if (blank(d.label)) throw ApiException.badRequest();
        group =
            db.queryForObject(
                """
                INSERT INTO trail_route_groups(mountain_id,topology_version,start_node,end_node,access_condition,label)
                VALUES (?,?,?,?,?,?) RETURNING id
                """,
                UUID.class,
                mountain,
                d.topologyVersion,
                d.startNode,
                d.endNode,
                d.accessCondition,
                d.label);
      } else if (!db.queryForObject(
          """
          SELECT EXISTS(SELECT FROM trail_route_groups WHERE id=? AND mountain_id=? AND topology_version=?
          AND start_node=? AND end_node=? AND access_condition=?)
          """,
          Boolean.class,
          group,
          mountain,
          d.topologyVersion,
          d.startNode,
          d.endNode,
          d.accessCondition)) throw ApiException.badRequest();
      UUID id =
          db.queryForObject(
              """
              INSERT INTO trail_routes(group_id,name,route_version,source_refs,created_by) VALUES(?,?,?,?,?) RETURNING id
              """,
              UUID.class,
              group,
              d.name,
              d.routeVersion,
              d.sourceRefs,
              actor);
      int seq = 0;
      for (Member m : d.members) {
        if (m == null
            || m.seq == null
            || m.seq != ++seq
            || blank(m.segmentId)
            || !m.segmentId.matches("[1-9][0-9]*")
            || !("FORWARD".equals(m.direction) || "REVERSE".equals(m.direction)))
          throw ApiException.badRequest();
        if (db.update(
                """
                INSERT INTO trail_route_segments(route_id,seq,segment_id,direction,source_version,geom,length_m)
                SELECT ?,?,id,?,source_version,CASE WHEN ? THEN ST_Reverse(geom) ELSE geom END,length_m
                FROM trail_segments WHERE mountain_id=? AND id::text=?
                """,
                id,
                m.seq,
                m.direction,
                "REVERSE".equals(m.direction),
                mountain,
                m.segmentId)
            != 1) throw ApiException.badRequest();
      }
      validate(id);
      return id;
    } catch (DuplicateKeyException e) {
      throw ApiException.conflict("DUPLICATE_ROUTE_OR_MEMBER");
    }
  }

  private void validate(UUID id) {
    if (!db.queryForObject("SELECT trail_route_path_valid(?)", Boolean.class, id))
      throw ApiException.badRequest("INVALID_PATH");
  }

  public void verify(String mountain, UUID id, Review review, String actor) {
    checkVersion(mountain, review.topologyVersion);
    if (!review.accessConfirmed) throw ApiException.badRequest("ACCESS_UNCONFIRMED");
    var groups =
        db.queryForList(
            """
            SELECT g.id FROM trail_route_groups g JOIN trail_routes r ON g.id=r.group_id
            WHERE g.mountain_id=? AND g.topology_version=? AND r.id=? AND r.status='DRAFT'
            """,
            UUID.class,
            mountain,
            review.topologyVersion,
            id);
    if (groups.isEmpty()) throw ApiException.conflict("NOT_CURRENT_DRAFT");
    validate(id);
    var group = groups.get(0);
    try {
      if (review.makeDefault)
        db.update(
            """
            UPDATE trail_route_groups SET is_default=false WHERE mountain_id=? AND topology_version=? AND is_default
            """,
            mountain,
            review.topologyVersion);
      db.update(
          """
          UPDATE trail_route_groups SET approved_by=?,approved_at=now(),is_default=is_default OR ? WHERE id=?
          """,
          actor,
          review.makeDefault,
          group);
      db.update(
          """
          UPDATE trail_routes old SET status='RETIRED' FROM trail_routes draft
          WHERE draft.id=? AND old.group_id=draft.group_id AND old.name=draft.name
          AND old.route_version<draft.route_version AND old.status='VERIFIED'
          """,
          id);
      if (db.update(
              """
              UPDATE trail_routes SET status='VERIFIED',reviewed_by=?,reviewed_at=now()
              WHERE id=? AND NOT EXISTS (
              SELECT FROM trail_routes other WHERE other.group_id=? AND other.status='VERIFIED'
              AND (SELECT array_agg(segment_id ORDER BY seq) FROM trail_route_segments WHERE route_id=other.id)
              = (SELECT array_agg(segment_id ORDER BY seq) FROM trail_route_segments WHERE route_id=?))
              """,
              actor,
              id,
              group,
              id)
          != 1) throw ApiException.conflict("DUPLICATE_PATH");
    } catch (DuplicateKeyException | PessimisticLockingFailureException e) {
      throw ApiException.conflict("ROUTE_VERSION_CONFLICT");
    }
  }
}
