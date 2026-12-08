package org.ridgelens.mountain;

import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

@Repository
class WeatherStore {
  private final JdbcTemplate db;
  private final TransactionTemplate transaction;

  WeatherStore(JdbcTemplate db, TransactionTemplate transaction) {
    this.db = db;
    this.transaction = transaction;
  }

  Source source(String mountain) {
    return db.query(
        """
        SELECT m.longitude, m.latitude, m.elevation_m AS mountain_elevation,
               s.id, s.name, s.elevation_m,
               ST_Distance(ST_Point(m.longitude, m.latitude, 4326)::geography,
                           ST_Point(s.longitude, s.latitude, 4326)::geography) AS distance_m,
               ms.override_station_id IS NOT NULL AS overridden, ms.selection_reason
        FROM mountains m
        LEFT JOIN mountain_weather_station ms ON ms.mountain_id = m.id
        LEFT JOIN weather_station s ON s.id = COALESCE(ms.override_station_id, ms.station_id)
        WHERE m.id = ?
        """,
        rows -> {
          if (!rows.next()) return null;
          return new Source(
              rows.getDouble("longitude"),
              rows.getDouble("latitude"),
              rows.getObject("mountain_elevation", Double.class),
              rows.getObject("id", Integer.class),
              rows.getString("name"),
              rows.getObject("elevation_m", Double.class),
              rows.getObject("distance_m", Double.class),
              rows.getBoolean("overridden"),
              rows.getString("selection_reason"));
        },
        mountain);
  }

  void registerNearestStation(String mountain) {
    db.update(
        """
        INSERT INTO mountain_weather_station (mountain_id, station_id, selection_reason)
        SELECT m.id, s.id, 'nearest_registered_asos'
        FROM mountains m CROSS JOIN weather_station s WHERE m.id = ?
        ORDER BY ST_Distance(ST_Point(m.longitude, m.latitude, 4326)::geography,
                             ST_Point(s.longitude, s.latitude, 4326)::geography),
                 abs(m.elevation_m - s.elevation_m) NULLS LAST, s.id LIMIT 1
        ON CONFLICT (mountain_id) DO NOTHING
        """,
        mountain);
  }

  void save(
      String kind,
      String code,
      OffsetDateTime from,
      OffsetDateTime to,
      List<KmaWeather.Sample> batch) {
    transaction.executeWithoutResult(
        status -> {
          db.query(
              "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))",
              rows -> {},
              "KMA/" + kind + "/" + code);
          for (var sample : batch) {
            db.update(
                """
            INSERT INTO weather_sample
              (provider, kind, source_code, element, issued_at, valid_at, value, unit,
               duration_minutes, status, raw_record)
            SELECT 'KMA', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            WHERE ? IS DISTINCT FROM (
              SELECT raw_record FROM weather_sample
              WHERE provider = 'KMA' AND kind = ? AND source_code = ? AND element = ?
                AND issued_at = ? AND valid_at = ?
              ORDER BY collected_at DESC, id DESC LIMIT 1)
            """,
                kind,
                code,
                sample.element(),
                sample.issued(),
                sample.valid(),
                sample.value(),
                sample.unit(),
                sample.minutes(),
                sample.status(),
                sample.raw(),
                sample.raw(),
                kind,
                code,
                sample.element(),
                sample.issued(),
                sample.valid());
          }
          attempt(kind, code, from, to, batch.isEmpty() ? "no_data" : "ok");
        });
  }

  void attempt(String kind, String code, OffsetDateTime from, OffsetDateTime to, String status) {
    db.update(
        """
        INSERT INTO weather_fetch_status
          (provider, kind, source_code, requested_from, requested_to, status)
        VALUES ('KMA', ?, ?, ?, ?, ?)
        ON CONFLICT (provider, kind, source_code) DO UPDATE SET
          requested_from = EXCLUDED.requested_from, requested_to = EXCLUDED.requested_to,
          status = EXCLUDED.status, attempted_at = EXCLUDED.attempted_at
        """,
        kind,
        code,
        from,
        to,
        status);
  }

  List<Reading> readings(
      String kind,
      String code,
      OffsetDateTime from,
      OffsetDateTime to,
      OffsetDateTime asOf,
      boolean replay) {
    return db.query(
        """
        WITH available AS (
          SELECT * FROM weather_sample WHERE provider = 'KMA' AND kind = ? AND source_code = ?
            AND valid_at BETWEEN ? AND ? AND issued_at <= ?
            AND (NOT ? OR collected_at <= ?)
        )
        SELECT DISTINCT ON (element, valid_at) id, element, issued_at, valid_at, collected_at,
               value, unit, duration_minutes, status,
               CASE WHEN status = 'range' THEN raw_record::jsonb ->> 'fcstValue' END AS range_label
        FROM available WHERE kind = 'observation' OR issued_at = (SELECT max(issued_at) FROM available)
        ORDER BY element, valid_at, issued_at DESC, collected_at DESC, id DESC
        """,
        (row, i) ->
            new Reading(
                row.getString("id"),
                row.getString("element"),
                row.getObject("issued_at", OffsetDateTime.class),
                row.getObject("valid_at", OffsetDateTime.class),
                row.getObject("collected_at", OffsetDateTime.class),
                row.getObject("value", Double.class),
                row.getString("unit"),
                row.getInt("duration_minutes"),
                row.getString("status"),
                row.getString("range_label")),
        kind,
        code,
        from,
        to,
        asOf,
        replay,
        asOf);
  }

  Attempt lastAttempt(
      String kind, String code, OffsetDateTime from, OffsetDateTime to, OffsetDateTime asOf) {
    return db.query(
        """
        SELECT status, attempted_at FROM weather_fetch_status
        WHERE provider = 'KMA' AND kind = ? AND source_code = ?
          AND requested_from <= ? AND requested_to >= ? AND attempted_at <= ?
        """,
        rows ->
            rows.next()
                ? new Attempt(
                    rows.getString("status"), rows.getObject("attempted_at", OffsetDateTime.class))
                : null,
        kind,
        code,
        to,
        from,
        asOf);
  }

  record Source(
      double longitude,
      double latitude,
      Double mountainElevationM,
      Integer stationId,
      String stationName,
      Double elevationM,
      Double distanceM,
      boolean overridden,
      String selectionReason) {
    KmaWeather.Grid grid() {
      return KmaWeather.grid(longitude, latitude);
    }
  }

  record Reading(
      String id,
      String element,
      OffsetDateTime issuedAt,
      OffsetDateTime validAt,
      OffsetDateTime collectedAt,
      Double value,
      String unit,
      int durationMinutes,
      String status,
      String rangeLabel) {}

  record Attempt(String status, OffsetDateTime attemptedAt) {}
}
