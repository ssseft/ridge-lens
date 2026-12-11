package org.ridgelens.trail.service;

import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.dto.TrailCollectionResponse;
import org.ridgelens.trail.repository.TrailRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class TrailService {
  private final TrailRepository repository;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public TrailCollectionResponse list(String mountainId) {
    var collection = repository.find(mountainId);
    if (collection == null) throw ApiException.notFound("Mountain not found");
    return new TrailCollectionResponse(
        "FeatureCollection", repository.sourceVersion(mountainId), collection);
  }

  public void requireSegment(String mountainId, long segmentId) {
    if (!repository.exists(mountainId, segmentId))
      throw ApiException.notFound("Trail segment not found");
  }
}
