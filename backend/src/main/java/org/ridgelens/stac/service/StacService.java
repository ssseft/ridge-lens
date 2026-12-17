package org.ridgelens.stac.service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Predicate;
import org.ridgelens.global.error.ApiException;
import org.ridgelens.global.time.ServiceTime;
import org.ridgelens.mountain.service.MountainService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class StacService {
  private final JdbcTemplate jdbc;
  private final MountainService mountains;
  private final JsonMapper json;
  private final String endpoint;
  private final String collection;
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  public StacService(
      JdbcTemplate jdbc,
      MountainService mountains,
      JsonMapper json,
      @Value("${RIDGELENS_STAC_URL:https://earth-search.aws.element84.com/v1}") String endpoint,
      @Value("${RIDGELENS_STAC_COLLECTION:sentinel-2-l2a}") String collection) {
    this.jdbc = jdbc;
    this.mountains = mountains;
    this.json = json;
    this.endpoint = endpoint.replaceAll("/$", "");
    this.collection = collection;
  }

  record Window(OffsetDateTime from, OffsetDateTime until) {}

  static Window window(LocalDate start, LocalDate end, Integer maxCloud) {
    if (start.isAfter(end)
        || ChronoUnit.DAYS.between(start, end) >= 366
        || start.getYear() < 1
        || end.getYear() > 9999
        || maxCloud != null && (maxCloud < 0 || maxCloud > 100))
      throw ApiException.badRequest("Invalid date range or cloud cover");
    return new Window(
        start.atStartOfDay(ServiceTime.SEOUL).toOffsetDateTime(),
        end.plusDays(1).atStartOfDay(ServiceTime.SEOUL).toOffsetDateTime());
  }

  public Object cached(
      String mountain, LocalDate start, LocalDate end, int limit, int offset, Integer maxCloud) {
    Window w = window(start, end, maxCloud);
    if (limit < 1 || limit > 100 || offset < 0) throw ApiException.badRequest("Invalid pagination");
    mountains.requireMountain(mountain);
    String filter =
        """
        FROM stac_items i JOIN mountain_stac_items m USING(provider,collection,item_id)
        WHERE m.mountain_id=? AND i.provider='earth-search' AND i.collection=?
        AND i.datetime>=? AND i.datetime<? AND (?::integer IS NULL OR i.cloud_cover<=?)
        """;
    var count =
        jdbc.queryForObject(
            "SELECT count(*) " + filter,
            Integer.class,
            mountain,
            collection,
            w.from,
            w.until,
            maxCloud,
            maxCloud);
    var items =
        jdbc.query(
            "SELECT i.item::text "
                + filter
                + " ORDER BY i.datetime DESC,i.item_id LIMIT ? OFFSET ?",
            (r, i) -> json.readTree(r.getString(1)),
            mountain,
            collection,
            w.from,
            w.until,
            maxCloud,
            maxCloud,
            limit,
            offset);
    return Map.of(
        "mountain_id",
        mountain,
        "collection",
        collection,
        "total",
        count,
        "limit",
        limit,
        "offset",
        offset,
        "items",
        items);
  }

  record Page(URI url, String method, String body) {}

  record Result(String status, String reason, int pages, List<JsonNode> items) {}

  private final Set<String> collecting = ConcurrentHashMap.newKeySet();

  public Object collect(String mountain, LocalDate start, LocalDate end, Integer maxCloud) {
    Window w = window(start, end, maxCloud);
    mountains.requireMountain(mountain);
    String aoi =
        jdbc.queryForObject(
            "SELECT ST_AsGeoJSON(stac_search_area) FROM mountains WHERE id=?",
            String.class,
            mountain);
    if (aoi == null) throw ApiException.badRequest("Mountain has no satellite search AOI");
    if (!collecting.add(mountain)) throw ApiException.conflict("Search already running");
    try {
      var query = json.createObjectNode();
      query.putArray("collections").add(collection);
      query.set("intersects", json.readTree(aoi));
      query.put("datetime", w.from.toInstant() + "/" + w.until.toInstant());
      query.put("limit", 100);
      if (maxCloud != null)
        query.putObject("query").putObject("eo:cloud_cover").put("lte", maxCloud);
      return fetch(
          new Page(URI.create(endpoint + "/search"), "POST", query.toString()),
          w,
          maxCloud,
          item -> save(mountain, item));
    } finally {
      collecting.remove(mountain);
    }
  }

  Result fetch(Page page, Window w, Integer maxCloud, Predicate<JsonNode> store) {
    var items = new ArrayList<JsonNode>();
    var ids = new HashSet<String>();
    var seen = new HashSet<Page>();
    int pages = 0;
    String reason = "";
    try {
      while (page != null) {
        if (!seen.add(page)) {
          reason = "CURSOR";
          break;
        }
        if (pages == 10) {
          reason = "LIMIT";
          break;
        }
        var request =
            HttpRequest.newBuilder(page.url)
                .timeout(Duration.ofSeconds(12))
                .header("Content-Type", "application/json")
                .header("Accept", "application/geo+json, application/json")
                .method(
                    page.method,
                    page.method.equals("GET")
                        ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(page.body))
                .build();
        var response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
          reason = "HTTP_" + response.statusCode();
          break;
        }
        JsonNode doc = json.readTree(response.body());
        var features = doc.path("features");
        if (!features.isArray() || features.size() > 100) {
          reason = "INVALID";
          break;
        }
        pages++;
        for (var item : features) {
          var props = item.path("properties");
          var cloud = props.path("eo:cloud_cover");
          String id = item.path("id").asText("");
          if (id.isBlank()
              || !collection.equals(item.path("collection").asText())
              || !item.path("geometry").isObject()
              || !item.path("assets").isObject()) {
            reason = "INVALID";
            continue;
          }
          var time = OffsetDateTime.parse(props.path("datetime").asText());
          if (time.isBefore(w.from)
              || !time.isBefore(w.until)
              || maxCloud != null && (!cloud.isNumber() || cloud.asDouble() > maxCloud)
              || !ids.add(id)) continue;
          if (!store.test(item)) {
            reason = "INVALID";
            continue;
          }
          var summary = json.createObjectNode();
          summary.put("id", id).put("collection", collection);
          summary.set(
              "bbox", item.path("bbox").isArray() ? item.get("bbox") : json.createArrayNode());
          var metadata = summary.putObject("properties");
          for (String name : List.of("datetime", "eo:cloud_cover", "platform"))
            if (props.has(name)) metadata.set(name, props.get(name));
          var bands = summary.putObject("assets");
          for (String band : List.of("red", "nir", "scl", "thumbnail", "rendered_preview")) {
            var href = item.path("assets").path(band).path("href");
            if (href.isString()) bands.putObject(band).put("href", href.asText());
          }
          items.add(summary);
        }
        page = next(page, doc.path("links"));
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      reason = "INTERRUPTED";
    } catch (java.net.http.HttpTimeoutException e) {
      reason = "TIMEOUT";
    } catch (java.io.IOException e) {
      reason = "NETWORK";
    } catch (org.springframework.dao.DataAccessException e) {
      reason = "SAVE";
    } catch (IllegalArgumentException
        | java.time.DateTimeException
        | tools.jackson.core.JacksonException e) {
      reason = "INVALID";
    }
    return new Result(
        reason.isEmpty() ? "COMPLETE" : items.isEmpty() ? "FAILED" : "PARTIAL",
        reason,
        pages,
        items);
  }

  private Page next(Page current, JsonNode links) {
    for (var link : links) {
      if (!"next".equals(link.path("rel").asText())) continue;
      String href = link.path("href").asText("");
      URI uri =
          href.startsWith("?")
              ? URI.create(current.url.toString().split("[?]", 2)[0] + href)
              : current.url.resolve(href);
      String method = link.path("method").asText("GET");
      if (href.isBlank()
          || !current.url.getScheme().equalsIgnoreCase(uri.getScheme())
          || !current.url.getAuthority().equalsIgnoreCase(uri.getAuthority())
          || uri.getFragment() != null
          || !List.of("GET", "POST").contains(method)) throw new IllegalArgumentException();
      if (method.equals("GET")) {
        if (link.hasNonNull("body")) throw new IllegalArgumentException();
        return new Page(uri, method, "");
      }
      if (!link.path("body").isObject()) throw new IllegalArgumentException();
      var body = json.createObjectNode();
      if (link.path("merge").asBoolean(false)) {
        if (!current.method.equals("POST")) throw new IllegalArgumentException();
        json.readTree(current.body).properties().forEach(e -> body.set(e.getKey(), e.getValue()));
      }
      link.path("body").properties().forEach(e -> body.set(e.getKey(), e.getValue()));
      return new Page(uri, method, body.toString());
    }
    return null;
  }

  private boolean save(String mountain, JsonNode item) {
    var props = item.path("properties");
    return Boolean.TRUE.equals(
        jdbc.queryForObject(
            """
      WITH candidate AS (
        SELECT ST_SetSRID(ST_GeomFromGeoJSON(?),4326) AS geom
      ), saved AS (
        INSERT INTO stac_items(provider,collection,item_id,datetime,cloud_cover,footprint,properties,assets,item)
        SELECT 'earth-search',?,?,?::timestamptz,?,geom,?::jsonb,?::jsonb,?::jsonb
        FROM candidate WHERE ST_IsValid(geom) AND ST_Intersects(geom,(SELECT stac_search_area FROM mountains WHERE id=?))
        ON CONFLICT(provider,collection,item_id) DO UPDATE SET datetime=excluded.datetime,
          cloud_cover=excluded.cloud_cover,footprint=excluded.footprint,properties=excluded.properties,
          assets=excluded.assets,item=excluded.item
        RETURNING provider,collection,item_id
      ), linked AS (
        INSERT INTO mountain_stac_items(mountain_id,provider,collection,item_id)
        SELECT ?,provider,collection,item_id FROM saved ON CONFLICT DO NOTHING
      ) SELECT EXISTS(SELECT 1 FROM saved)
      """,
            Boolean.class,
            item.get("geometry").toString(),
            collection,
            item.get("id").asText(),
            props.get("datetime").asText(),
            props.path("eo:cloud_cover").isNumber() ? props.get("eo:cloud_cover").asDouble() : null,
            props.toString(),
            item.get("assets").toString(),
            item.toString(),
            mountain,
            mountain));
  }
}
