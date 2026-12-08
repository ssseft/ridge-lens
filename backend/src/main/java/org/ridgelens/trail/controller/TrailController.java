package org.ridgelens.trail.controller;

import org.ridgelens.trail.dto.TrailCollectionResponse;
import org.ridgelens.trail.service.TrailService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class TrailController {
  private final TrailService service;

  public TrailController(TrailService service) {
    this.service = service;
  }

  @GetMapping(value = "/api/mountains/{mountainId}/trails", produces = "application/geo+json")
  public TrailCollectionResponse list(@PathVariable("mountainId") String mountainId) {
    return service.list(mountainId);
  }
}
