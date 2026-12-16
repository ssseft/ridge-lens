package org.ridgelens.weather.repository;

import java.time.OffsetDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.ridgelens.weather.dto.WeatherAttemptResponse;
import org.ridgelens.weather.dto.WeatherReadingResponse;
import org.ridgelens.weather.model.MountainWeatherSource;
import org.ridgelens.weather.model.WeatherSample;
import org.ridgelens.weather.model.WeatherSnapshot;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class WeatherRepository {
  private final JdbcTemplate jdbc;

  public MountainWeatherSource source(String mountain) {
    return jdbc.query(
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
          return new MountainWeatherSource(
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

  public WeatherSnapshot snapshot(String mountain, OffsetDateTime asOf, boolean explicitAsOf) {
    MountainWeatherSource source = source(mountain);
    if (source == null)
      return new WeatherSnapshot(
          "mountain_unavailable", "UNAVAILABLE", null, null, null, null, null, null);
    String grid = source.grid().code();
    WeatherSnapshot.Reading observation =
        source.stationId() == null
            ? null
            : latest("observation", source.stationId().toString(), asOf);
    WeatherSnapshot.Reading forecast = latest("forecast", grid, asOf);
    WeatherSnapshot.Attempt observationAttempt =
        source.stationId() == null
            ? null
            : latestAttempt("observation", source.stationId().toString(), asOf);
    WeatherSnapshot.Attempt forecastAttempt = latestAttempt("forecast", grid, asOf);
    boolean hasSample = observation != null || forecast != null;
    boolean failedAttempt = failed(observationAttempt) || failed(forecastAttempt);
    String status =
        hasSample
            ? "available"
            : failedAttempt
                ? "external_lookup_failed"
                : source.stationId() == null ? "source_unmapped" : "not_available";
    String mappingStatus =
        explicitAsOf ? "CURRENT_ONLY" : source.stationId() == null ? "NOT_MAPPED" : "CURRENT";
    return new WeatherSnapshot(
        status,
        mappingStatus,
        source.stationId(),
        grid,
        observation,
        forecast,
        observationAttempt,
        forecastAttempt);
  }

  public List<WeatherReadingResponse> latestObservations(String station, OffsetDateTime asOf) {
    return jdbc.query(
        """
        SELECT id,element,issued_at,valid_at,collected_at,value,unit,duration_minutes,status,
               CASE WHEN status='range' THEN raw_record::jsonb->>'fcstValue' END AS range_label
        FROM (
          SELECT DISTINCT ON (element) id,element,issued_at,valid_at,collected_at,value,unit,
                 duration_minutes,status,raw_record
          FROM weather_sample
          WHERE provider='KMA' AND kind='observation' AND source_code=?
            AND issued_at<=? AND valid_at<=? AND collected_at<=?
          ORDER BY element,valid_at DESC,collected_at DESC,id DESC
        ) latest
        ORDER BY element
        """,
        (row, i) ->
            new WeatherReadingResponse(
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
        station,
        asOf,
        asOf,
        asOf);
  }

  private WeatherSnapshot.Attempt latestAttempt(String kind, String code, OffsetDateTime asOf) {
    return jdbc.query(
        """
        SELECT status,attempted_at FROM weather_fetch_status
        WHERE provider='KMA' AND kind=? AND source_code=? AND attempted_at<=?
        """,
        rows ->
            rows.next()
                ? new WeatherSnapshot.Attempt(
                    rows.getString("status"), rows.getObject("attempted_at", OffsetDateTime.class))
                : null,
        kind,
        code,
        asOf);
  }

  public WeatherSnapshot.Attempt latestObservationAttempt(String station, OffsetDateTime asOf) {
    return latestAttempt("observation", station, asOf);
  }

  private static boolean failed(WeatherSnapshot.Attempt attempt) {
    return attempt != null && !List.of("ok", "no_data").contains(attempt.status());
  }

  private WeatherSnapshot.Reading latest(String kind, String code, OffsetDateTime asOf) {
    return jdbc.query(
        """
        SELECT id,issued_at,valid_at,collected_at FROM weather_sample
        WHERE provider='KMA' AND kind=? AND source_code=? AND issued_at<=? AND collected_at<=?
          AND ((?='observation' AND valid_at<=?) OR (?='forecast' AND valid_at>=?))
        ORDER BY CASE WHEN ?='observation' THEN valid_at ELSE issued_at END DESC,
                 valid_at DESC, issued_at DESC, collected_at DESC, id DESC LIMIT 1
        """,
        rows ->
            rows.next()
                ? new WeatherSnapshot.Reading(
                    rows.getString("id"),
                    rows.getObject("issued_at", OffsetDateTime.class),
                    rows.getObject("valid_at", OffsetDateTime.class),
                    rows.getObject("collected_at", OffsetDateTime.class))
                : null,
        kind,
        code,
        asOf,
        asOf,
        kind,
        asOf,
        kind,
        asOf,
        kind);
  }

  public void registerNearestStation(String mountain) {
    jdbc.update(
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

  public void save(String kind, String code, List<WeatherSample> batch) {
    jdbc.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))",
        rows -> {},
        "KMA/" + kind + "/" + code);
    for (var sample : batch) {
      jdbc.update(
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
  }

  public void attempt(
      String kind, String code, OffsetDateTime from, OffsetDateTime to, String status) {
    jdbc.update(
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

  public List<WeatherReadingResponse> readings(
      String kind,
      String code,
      OffsetDateTime from,
      OffsetDateTime to,
      OffsetDateTime asOf,
      boolean replay) {
    return jdbc.query(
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
            new WeatherReadingResponse(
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

  public WeatherAttemptResponse lastAttempt(
      String kind, String code, OffsetDateTime from, OffsetDateTime to, OffsetDateTime asOf) {
    return jdbc.query(
        """
        SELECT status, attempted_at FROM weather_fetch_status
        WHERE provider = 'KMA' AND kind = ? AND source_code = ?
          AND requested_from <= ? AND requested_to >= ? AND attempted_at <= ?
        """,
        rows ->
            rows.next()
                ? new WeatherAttemptResponse(
                    rows.getString("status"), rows.getObject("attempted_at", OffsetDateTime.class))
                : null,
        kind,
        code,
        to,
        from,
        asOf);
  }
}
