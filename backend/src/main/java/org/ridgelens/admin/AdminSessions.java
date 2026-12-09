package org.ridgelens.admin;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.UUID;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;

@Component
public class AdminSessions extends OncePerRequestFilter {
  private final JdbcTemplate db;

  public AdminSessions(JdbcTemplate db) {
    this.db = db;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    var path = request.getServletPath();
    return !path.startsWith("/api/admin/")
        && !(path.equals("/api/raster-assets") && request.getMethod().equals("POST"));
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    response.setHeader("Cache-Control", "no-store");
    var session = request.getSession(false);
    if (request.getServletPath().equals("/api/admin/session")
        && request.getMethod().equals("POST")) {
      if (!"1".equals(request.getHeader("X-RidgeLens-Login"))) {
        response.sendError(403);
        return;
      }
    } else {
      if (session == null
          || !(session.getAttribute("admin") instanceof String user)
          || !Boolean.TRUE.equals(
              db.queryForObject(
                  "SELECT EXISTS (SELECT 1 FROM admin_accounts WHERE username=? AND enabled)",
                  Boolean.class,
                  user))) {
        response.sendError(401);
        return;
      }
      if (!request.getMethod().equals("GET")
          && !request.getMethod().equals("HEAD")
          && !session.getAttribute("csrf").equals(request.getHeader("X-RidgeLens-CSRF"))) {
        response.sendError(403);
        return;
      }
    }
    chain.doFilter(request, response);
  }

  boolean authenticate(String username, String password) {
    if (username == null || password == null || username.length() > 100 || password.length() > 256)
      return false;
    var credential =
        db.query(
            "SELECT salt,password_hash FROM admin_accounts WHERE username=? AND enabled",
            rows -> rows.next() ? new Credential(rows.getBytes(1), rows.getBytes(2)) : null,
            username);
    var spec =
        new PBEKeySpec(
            password.toCharArray(),
            credential == null ? new byte[16] : credential.salt(),
            600_000,
            256);
    try {
      byte[] actual =
          SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
      return credential != null && MessageDigest.isEqual(credential.hash(), actual);
    } catch (GeneralSecurityException error) {
      throw new IllegalStateException("Password verification unavailable", error);
    } finally {
      spec.clearPassword();
    }
  }

  private record Credential(byte[] salt, byte[] hash) {}

  public static String actor(HttpServletRequest request) {
    return (String) request.getSession(false).getAttribute("admin");
  }
}

@RestController
class AdminSessionController {
  private final AdminSessions sessions;

  AdminSessionController(AdminSessions sessions) {
    this.sessions = sessions;
  }

  @PostMapping("/api/admin/session")
  SessionResponse login(@RequestBody Login input, HttpServletRequest request) {
    if (!sessions.authenticate(input.username(), input.password()))
      throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    if (request.getSession(false) != null) request.getSession(false).invalidate();
    var session = request.getSession(true);
    session.setAttribute("admin", input.username());
    session.setAttribute("csrf", UUID.randomUUID().toString());
    return current(request);
  }

  @GetMapping("/api/admin/session")
  SessionResponse current(HttpServletRequest request) {
    return new SessionResponse(
        AdminSessions.actor(request), (String) request.getSession(false).getAttribute("csrf"));
  }

  @PostMapping("/api/admin/logout")
  void logout(HttpServletRequest request) {
    request.getSession(false).invalidate();
  }

  record Login(String username, String password) {}

  record SessionResponse(String username, String csrf) {}
}
