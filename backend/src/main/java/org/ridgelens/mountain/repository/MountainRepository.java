package org.ridgelens.mountain.repository;

import java.util.List;
import org.ridgelens.mountain.dto.MountainResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MountainRepository {
  private final JdbcTemplate jdbc;

  public MountainRepository(JdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  public List<MountainResponse> list() {
    return jdbc.query(
        "SELECT id, name, longitude, latitude FROM mountains ORDER BY name, id",
        (row, index) ->
            new MountainResponse(
                row.getString("id"),
                row.getString("name"),
                row.getDouble("longitude"),
                row.getDouble("latitude")));
  }

  public boolean exists(String mountainId) {
    return !jdbc.queryForList("SELECT id FROM mountains WHERE id = ?", String.class, mountainId)
        .isEmpty();
  }
}
