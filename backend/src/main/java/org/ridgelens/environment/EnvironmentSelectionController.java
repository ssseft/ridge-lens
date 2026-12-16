package org.ridgelens.environment;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
class EnvironmentSelectionController {
  private final EnvironmentSelectionService service;

  @PostMapping("/api/admin/mountains/{mountainId}/environment-selection")
  EnvironmentSelectionResponse select(
      @PathVariable String mountainId, @RequestBody EnvironmentSelectionRequest request) {
    return service.select(mountainId, request);
  }
}
