package org.ridgelens.mountain.service;

import java.util.List;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.dto.MountainResponse;
import org.ridgelens.mountain.repository.MountainRepository;
import org.springframework.stereotype.Service;

@Service
public class MountainService {
  private final MountainRepository repository;

  public MountainService(MountainRepository repository) {
    this.repository = repository;
  }

  public List<MountainResponse> list() {
    return repository.list();
  }

  public void requireMountain(String mountainId) {
    if (!repository.exists(mountainId)) throw ApiException.notFound("Mountain not found");
  }
}
