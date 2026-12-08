package org.ridgelens.sunlight.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.time.OffsetDateTime;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.sunlight.dto.SegmentSunlightResponse;
import org.ridgelens.sunlight.dto.SunlightWindowResponse;
import org.ridgelens.sunlight.repository.SunlightRepository;
import org.ridgelens.trail.service.TrailService;
import org.springframework.stereotype.Service;

@Service
public class SunlightService {
  private final SunlightRepository repository;
  private final TrailService trails;

  public SunlightService(SunlightRepository repository, TrailService trails) {
    this.repository = repository;
    this.trails = trails;
  }

  public SunlightWindowResponse window(String mountainId, OffsetDateTime from, OffsetDateTime to) {
    if (!from.isBefore(to)) throw ApiException.badRequest("Invalid sunlight window");
    var result = repository.find(mountainId, from, to);
    if (result == null) throw ApiException.notFound("Mountain not found");
    return new SunlightWindowResponse(
        result.analysisId(), result.terrainVersion(), seoul(from), seoul(to), result.segments());
  }

  public SegmentSunlightResponse segment(
      String mountainId, long segmentId, OffsetDateTime from, OffsetDateTime to) {
    trails.requireSegment(mountainId, segmentId);
    var result = window(mountainId, from, to);
    return new SegmentSunlightResponse(
        result.analysisId(),
        result.terrainVersion(),
        result.from(),
        result.to(),
        result.segments().get(Long.toString(segmentId)));
  }

  private static String seoul(OffsetDateTime time) {
    return time.atZoneSameInstant(SEOUL).toOffsetDateTime().toString();
  }
}
