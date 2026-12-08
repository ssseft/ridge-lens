package org.ridgelens.trail.service;

import org.ridgelens.global.error.ApiException;
import org.ridgelens.trail.dto.TrailCollectionResponse;
import org.ridgelens.trail.repository.TrailRepository;
import org.springframework.stereotype.Service;

@Service
public class TrailService {
  private final TrailRepository repository;

  public TrailService(TrailRepository repository) {
    this.repository = repository;
  }

  public TrailCollectionResponse list(String mountainId) {
    var collection = repository.find(mountainId);
    if (collection == null) throw ApiException.notFound("Mountain not found");
    return new TrailCollectionResponse("FeatureCollection", collection);
  }

  public void requireSegment(String mountainId, long segmentId) {
    if (!repository.exists(mountainId, segmentId))
      throw ApiException.notFound("Trail segment not found");
  }
}
