package org.ridgelens.mountain;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
class KmaWeather {
  static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
  static final String PROVIDER = "KMA";
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("uuuuMMddHHmm");
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
  private final String key;
  private final JsonMapper json;

  KmaWeather(@Value("${KMA_API_KEY:}") String key, JsonMapper json) {
    this.key = key;
    this.json = json;
  }

  List<Sample> observations(int station, OffsetDateTime from, OffsetDateTime to) {
    String data =
        fetch(
            "typ01/url/kma_sfctm3.php?help=0&stn="
                + station
                + "&tm1="
                + format(from)
                + "&tm2="
                + format(to));
    if (!data.contains("#START7777") || !data.contains("#7777END")) {
      throw new Failure("invalid_response");
    }
    return parseObservations(data, station);
  }

  static List<Sample> parseObservations(String data, int station) {
    List<Sample> samples = new ArrayList<>();
    for (String line : data.lines().toList()) {
      String raw = line.strip();
      if (raw.isEmpty() || raw.startsWith("#")) continue;
      String[] fields = raw.split("\\s+");
      if (fields.length < 22 || !fields[1].equals(Integer.toString(station))) {
        throw new Failure("invalid_response");
      }
      OffsetDateTime at = parseTime(fields[0]);
      // ASOS RN is a 3-hour accumulation in November–March and hourly otherwise.
      int rainMinutes = at.getMonthValue() <= 3 || at.getMonthValue() >= 11 ? 180 : 60;
      samples.add(observation(at, "temperature", fields[11], "°C", 0, raw));
      samples.add(observation(at, "rain", fields[15], "mm", rainMinutes, raw));
      samples.add(observation(at, "fresh_snow", fields[19], "cm", 180, raw));
      samples.add(observation(at, "snow_depth", fields[21], "cm", 0, raw));
    }
    return samples;
  }

  private static Sample observation(
      OffsetDateTime at, String element, String value, String unit, int minutes, String raw) {
    // Negative winter temperatures are valid. ASOS reserves -99/-99.9 for missing temperature.
    Double number = numeric(value);
    if (number != null && (element.equals("temperature") ? number <= -90 : number < 0))
      number = null;
    return new Sample(
        element, at, at, number, unit, minutes, number == null ? "missing" : "numeric", raw);
  }

  List<Sample> forecast(Grid grid, OffsetDateTime issue) {
    String time = format(issue);
    String raw =
        fetch(
            "typ02/openApi/VilageFcstInfoService_2.0/getVilageFcst?pageNo=1&numOfRows=1000&dataType=JSON"
                + "&base_date="
                + time.substring(0, 8)
                + "&base_time="
                + time.substring(8)
                + "&nx="
                + grid.x()
                + "&ny="
                + grid.y());
    JsonNode response = json.readTree(raw).path("response");
    String code = response.path("header").path("resultCode").asText();
    if (code.equals("03")) return List.of();
    if (!code.equals("00"))
      throw new Failure(code.equals("22") ? "rate_limited" : "provider_error");
    return parseForecast(response.path("body"), grid, issue);
  }

  static List<Sample> parseForecast(JsonNode body, Grid grid, OffsetDateTime issue) {
    JsonNode items = body.path("items").path("item");
    if (!items.isArray() || body.path("totalCount").asInt() != items.size()) {
      throw new Failure("invalid_response");
    }
    List<Sample> samples = new ArrayList<>();
    for (JsonNode item : items) {
      String category = item.path("category").asText();
      if (!List.of("TMP", "PCP", "SNO").contains(category)) continue;
      OffsetDateTime issued =
          parseTime(item.path("baseDate").asText() + item.path("baseTime").asText());
      OffsetDateTime valid =
          parseTime(item.path("fcstDate").asText() + item.path("fcstTime").asText());
      if (!issued.isEqual(issue)
          || valid.isBefore(issued)
          || item.path("nx").asInt() != grid.x()
          || item.path("ny").asInt() != grid.y()) {
        throw new Failure("invalid_response");
      }
      String value = item.path("fcstValue").asText().strip();
      String element =
          switch (category) {
            case "TMP" -> "temperature";
            case "PCP" -> "rain";
            default -> "fresh_snow";
          };
      String unit =
          switch (category) {
            case "TMP" -> "°C";
            case "PCP" -> "mm";
            default -> "cm";
          };
      Double number = numeric(value.replaceFirst("\\s*(mm|cm)$", ""));
      if (value.equals("강수없음") || value.equals("적설없음")) number = 0.0;
      if (number != null && (element.equals("temperature") ? number <= -90 : number < 0))
        number = null;
      String status =
          number != null ? "numeric" : value.matches(".*(미만|이상|~).*") ? "range" : "missing";
      samples.add(
          new Sample(
              element,
              issued,
              valid,
              number,
              unit,
              category.equals("TMP") ? 0 : 60,
              status,
              item.toString()));
    }
    return samples;
  }

  private String fetch(String path) {
    if (key.isBlank()) throw new Failure("key_missing");
    URI uri =
        URI.create(
            "https://apihub.kma.go.kr/api/"
                + path
                + "&authKey="
                + URLEncoder.encode(key, StandardCharsets.UTF_8));
    try {
      var response =
          http.send(
              HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).GET().build(),
              HttpResponse.BodyHandlers.ofString(
                  path.startsWith("typ01/")
                      ? java.nio.charset.Charset.forName("MS949")
                      : StandardCharsets.UTF_8));
      if (response.statusCode() == 429) throw new Failure("rate_limited");
      if (response.statusCode() == 401 || response.statusCode() == 403)
        throw new Failure("access_denied");
      if (response.statusCode() != 200) throw new Failure("provider_error");
      return response.body();
    } catch (java.net.http.HttpTimeoutException e) {
      throw new Failure("timeout");
    } catch (IOException e) {
      throw new Failure("provider_error");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new Failure("interrupted");
    }
  }

  private static Double numeric(String raw) {
    try {
      double value = Double.parseDouble(raw);
      return Double.isFinite(value) ? value : null;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  static OffsetDateTime parseTime(String time) {
    return LocalDateTime.parse(time, TIME).atZone(SEOUL).toOffsetDateTime();
  }

  private static String format(OffsetDateTime time) {
    return TIME.format(time.atZoneSameInstant(SEOUL));
  }

  static Grid grid(double longitude, double latitude) {
    // KMA DFS Lambert conformal conic, 5 km spacing and the provider's 1-based origin.
    double p1 = Math.toRadians(30), p2 = Math.toRadians(60);
    double n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(tangent(p2) / tangent(p1));
    double scale = (6371.00877 / 5) * Math.cos(p1) * Math.pow(tangent(p1), n) / n;
    double origin = scale / Math.pow(tangent(Math.toRadians(38)), n);
    double radius = scale / Math.pow(tangent(Math.toRadians(latitude)), n);
    double angle = Math.toRadians(longitude - 126) * n;
    return new Grid(
        (int) Math.floor(radius * Math.sin(angle) + 43.5),
        (int) Math.floor(origin - radius * Math.cos(angle) + 136.5));
  }

  private static double tangent(double latitude) {
    return Math.tan(Math.PI / 4 + latitude / 2);
  }

  record Grid(int x, int y) {
    String code() {
      return x + "," + y;
    }
  }

  record Sample(
      String element,
      OffsetDateTime issued,
      OffsetDateTime valid,
      Double value,
      String unit,
      int minutes,
      String status,
      String raw) {}

  static class Failure extends RuntimeException {
    Failure(String code) {
      super(code);
    }
  }
}
