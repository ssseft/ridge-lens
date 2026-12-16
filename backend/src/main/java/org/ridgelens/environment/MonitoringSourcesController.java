package org.ridgelens.environment;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class MonitoringSourcesController {
  private final MonitoringSourcesService service;

  @GetMapping("/api/admin/mountains/{mountainId}/monitoring-sources")
  MonitoringSourcesResponse sources(@PathVariable String mountainId) {
    return service.sources(mountainId);
  }
}
