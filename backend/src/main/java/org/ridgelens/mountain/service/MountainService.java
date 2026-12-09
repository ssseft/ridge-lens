package org.ridgelens.mountain.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.mountain.dto.MountainResponse;
import org.ridgelens.mountain.repository.MountainRepository;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class MountainService {
  private final MountainRepository repository;

  public List<MountainResponse> list() {
    return repository.list();
  }

  public void requireMountain(String mountainId) {
    if (!repository.exists(mountainId)) throw ApiException.notFound("Mountain not found");
  }
}
