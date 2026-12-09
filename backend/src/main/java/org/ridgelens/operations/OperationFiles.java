package org.ridgelens.operations;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import org.ridgelens.global.error.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class OperationFiles {
  private final JdbcTemplate db;
  private final TransactionTemplate transactions;
  private final Path root;

  OperationFiles(
      JdbcTemplate db,
      TransactionTemplate transactions,
      @Value("${RIDGELENS_OPERATIONS_DIR:./data/operations}") String root) {
    this.db = db;
    this.transactions = transactions;
    this.root = Path.of(root).toAbsolutePath().normalize();
  }

  Path path(String relative) {
    Path result = root.resolve(relative).normalize();
    if (!result.startsWith(root)) throw ApiException.badRequest("Invalid operation path");
    return result;
  }

  Uploaded upload(String name, long size, InputStream input, String actor) throws IOException {
    if (name == null
        || name.isBlank()
        || name.length() > 240
        || size <= 0
        || size > 512L * 1024 * 1024) {
      throw ApiException.badRequest("Expected a named file of at most 512 MB with a known length");
    }
    UUID id = UUID.randomUUID();
    Path target = path("sources/" + id);
    Files.createDirectories(target.getParent());
    var digest = digest();
    boolean saved = false;
    try {
      try (var hashed = new DigestInputStream(input, digest)) {
        if (Files.copy(hashed, target) != size)
          throw ApiException.badRequest("Upload length changed");
      }
      String sha = HexFormat.of().formatHex(digest.digest());
      var upload =
          transactions.execute(
              status -> {
                db.query(
                    "SELECT pg_advisory_xact_lock(hashtextextended(?,0))",
                    r -> {},
                    "source/" + sha);
                var previous =
                    db.query(
                        "SELECT id,original_name FROM source_files WHERE sha256=? AND size_bytes=? ORDER BY uploaded_at,id",
                        (row, i) ->
                            new Uploaded(row.getObject(1, UUID.class), sha, size, row.getString(2)),
                        sha,
                        size);
                for (Uploaded match : previous) {
                  try {
                    if (checksum(path("sources/" + match.id())).equals(sha)) return match;
                  } catch (IOException ignored) {
                    // Recover the source from the new upload if its old file is unavailable.
                  }
                }
                db.update(
                    "INSERT INTO source_files(id,sha256,size_bytes,original_name,uploaded_by) VALUES(?,?,?,?,?)",
                    id,
                    sha,
                    size,
                    name,
                    actor);
                return new Uploaded(id, sha, size, name);
              });
      saved = upload.id().equals(id);
      return upload;
    } finally {
      if (!saved) Files.deleteIfExists(target);
    }
  }

  static String checksum(Path path) throws IOException {
    try (var in = new DigestInputStream(Files.newInputStream(path), digest())) {
      in.transferTo(java.io.OutputStream.nullOutputStream());
      return HexFormat.of().formatHex(in.getMessageDigest().digest());
    }
  }

  static MessageDigest digest() {
    try {
      return MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  record Uploaded(UUID id, String sha256, long sizeBytes, String name) {}
}
