package org.ridgelens.mountain.controller;

import java.util.List;
import org.ridgelens.mountain.dto.MountainResponse;
import org.ridgelens.mountain.service.MountainService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class MountainController {
  private final MountainService service;

  public MountainController(MountainService service) {
    this.service = service;
  }

  @GetMapping("/api/mountains")
  public List<MountainResponse> list() {
    return service.list();
  }
}
