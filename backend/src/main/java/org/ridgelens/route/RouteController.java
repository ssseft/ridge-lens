package org.ridgelens.route;

import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.admin.AdminSessions;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/admin/mountains/{mountain}/routes")
public class RouteController {
  private final RouteService routes;

  @GetMapping
  public RouteService.Catalog list(@PathVariable String mountain) {
    return routes.list(mountain);
  }

  @PostMapping
  public UUID register(
      @PathVariable String mountain,
      @RequestBody RouteService.Draft input,
      HttpServletRequest request) {
    return routes.register(mountain, input, AdminSessions.actor(request));
  }

  @PostMapping("/{id}/verify")
  public void verify(
      @PathVariable String mountain,
      @PathVariable UUID id,
      @RequestBody RouteService.Review review,
      HttpServletRequest request) {
    routes.verify(mountain, id, review, AdminSessions.actor(request));
  }
}
