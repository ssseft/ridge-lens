package org.ridgelens.stac.service;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.List;
import org.ridgelens.global.error.ApiException;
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
  private final HttpClient http = HttpClient.newHttpClient();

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

  public Object search(String mountain, LocalDate start, LocalDate end, int limit, int offset) {
    mountains.requireMountain(mountain);
    if (start.isAfter(end) || limit < 1 || limit > 100 || offset < 0)
      throw ApiException.badRequest("Invalid date range or pagination");
    String aoi =
        jdbc.queryForObject(
            "SELECT ST_AsGeoJSON(analysis_area) FROM mountains WHERE id=? AND analysis_area IS NOT NULL",
            String.class,
            mountain);
    if (aoi == null) throw ApiException.badRequest("Mountain has no analysis AOI");
    String payload =
        "{\"collections\":[\""
            + collection
            + "\"],\"intersects\":"
            + aoi
            + ",\"datetime\":\""
            + start
            + "T00:00:00Z/"
            + end
            + "T23:59:59Z\",\"limit\":100} ";
    try {
      URI next = URI.create(endpoint + "/search");
      String method = "POST";
      String body = payload;
      int pages = 0;
      while (next != null && pages++ < 1000) {
        HttpRequest request =
            HttpRequest.newBuilder(next)
                .header("Content-Type", "application/json")
                .header("Accept", "application/geo+json, application/json")
                .method(method, HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 401 || response.statusCode() == 403)
          throw ApiException.badRequest("STAC catalog authentication failed");
        if (response.statusCode() < 200 || response.statusCode() >= 300)
          throw ApiException.badRequest("STAC catalog returned HTTP " + response.statusCode());
        JsonNode doc = json.readTree(response.body());
        for (JsonNode item : doc.path("features")) save(mountain, item);
        next = null;
        for (JsonNode link : doc.path("links")) {
          if (link.path("rel").asText().equals("next")) {
            String href = link.path("href").asText();
            next = URI.create(nextUri(next, href));
            method = link.path("method").asText("GET");
            body =
                link.path("body").isMissingNode() ? "" : json.writeValueAsString(link.path("body"));
            break;
          }
        }
      }
      int total =
          jdbc.queryForObject(
              "SELECT count(*) FROM stac_items i JOIN mountain_stac_items m USING(provider,collection,item_id) WHERE m.mountain_id=? AND i.datetime >= ? AND i.datetime < (?::date + interval '1 day')",
              Integer.class,
              mountain,
              start,
              end);
      List<String> items =
          jdbc.query(
              "SELECT i.item::text FROM stac_items i JOIN mountain_stac_items m USING(provider,collection,item_id) WHERE m.mountain_id=? AND i.datetime >= ? AND i.datetime < (?::date + interval '1 day') ORDER BY i.datetime DESC NULLS LAST,i.item_id LIMIT ? OFFSET ?",
              (rs, row) -> rs.getString(1),
              mountain,
              start,
              end,
              limit,
              offset);
      return java.util.Map.of(
          "mountain_id",
          mountain,
          "collection",
          collection,
          "total",
          total,
          "limit",
          limit,
          "offset",
          offset,
          "items",
          items.stream()
              .map(
                  s -> {
                    try {
                      return json.readTree(s);
                    } catch (Exception e) {
                      throw new IllegalStateException(e);
                    }
                  })
              .toList());
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      throw ApiException.badRequest("STAC catalog request failed");
    }
  }

  private String nextUri(URI current, String href) {
    return URI.create(endpoint + "/search").resolve(href).toString();
  }

  private void save(String mountain, JsonNode item) throws Exception {
    String id = item.path("id").asText();
    if (id.isBlank() || item.path("geometry").isMissingNode()) return;
    JsonNode props = item.path("properties");
    JsonNode assets = item.path("assets");
    jdbc.update(
        """
        INSERT INTO stac_items(provider,collection,item_id,datetime,cloud_cover,footprint,properties,assets,item)
        VALUES ('earth-search',?,?,?::timestamptz,?,ST_SetSRID(ST_GeomFromGeoJSON(?),4326),?::jsonb,?::jsonb,?::jsonb)
        ON CONFLICT(provider,collection,item_id) DO UPDATE SET datetime=excluded.datetime,
        cloud_cover=excluded.cloud_cover,footprint=excluded.footprint,properties=excluded.properties,
        assets=excluded.assets,item=excluded.item
        """,
        collection,
        id,
        props.path("datetime").asText(null),
        props.path("eo:cloud_cover").isNumber() ? props.path("eo:cloud_cover").asDouble() : null,
        json.writeValueAsString(item.path("geometry")),
        json.writeValueAsString(props),
        json.writeValueAsString(assets),
        json.writeValueAsString(item));
    jdbc.update(
        "INSERT INTO mountain_stac_items VALUES (?, 'earth-search', ?, ?) ON CONFLICT DO NOTHING",
        mountain,
        collection,
        id);
  }
}
