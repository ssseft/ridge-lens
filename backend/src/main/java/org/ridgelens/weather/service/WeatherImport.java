package org.ridgelens.weather.service;

import static org.ridgelens.global.time.ServiceTime.SEOUL;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.function.Supplier;
import org.ridgelens.weather.client.KmaWeatherClient;
import org.ridgelens.weather.model.WeatherSample;
import org.ridgelens.weather.repository.WeatherRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.JacksonException;

@Component
@ConditionalOnProperty(name = "ridgelens.weather.import", havingValue = "true")
class WeatherImport implements ApplicationRunner {
  private static final Logger LOG = LoggerFactory.getLogger(WeatherImport.class);
  private final KmaWeatherClient kma;
  private final WeatherRepository store;
  private final TransactionTemplate transaction;

  WeatherImport(KmaWeatherClient kma, WeatherRepository store, TransactionTemplate transaction) {
    this.kma = kma;
    this.store = store;
    this.transaction = transaction;
  }

  @Override
  public void run(ApplicationArguments args) {
    String mountain = argument(args, "mountain");
    store.registerNearestStation(mountain);
    var source = store.source(mountain);
    if (source == null) throw new IllegalArgumentException("Unknown mountain");
    OffsetDateTime now = OffsetDateTime.now();
    boolean success = true;
    if (args.containsOption("from") || args.containsOption("to")) {
      var from = OffsetDateTime.parse(argument(args, "from"));
      var to = OffsetDateTime.parse(argument(args, "to"));
      if (!from.isBefore(to)
          || to.isAfter(now)
          || Duration.between(from, to).compareTo(Duration.ofDays(31)) > 0
          || source.stationId() == null) {
        throw new IllegalArgumentException(
            "Observation import needs a mapped station and a past interval of at most 31 days");
      }
      success =
          collect(
              "observation",
              source.stationId().toString(),
              from,
              to,
              () -> kma.observations(source.stationId(), from, to));
    }
    if (args.containsOption("issue")) {
      var issue =
          OffsetDateTime.parse(argument(args, "issue")).atZoneSameInstant(SEOUL).toOffsetDateTime();
      if (issue.isAfter(now)
          || !List.of(2, 5, 8, 11, 14, 17, 20, 23).contains(issue.getHour())
          || issue.getMinute() != 0
          || issue.getSecond() != 0
          || issue.getNano() != 0) {
        throw new IllegalArgumentException("Use a past KMA village forecast issue time");
      }
      var grid = source.grid();
      success =
          collect(
                  "forecast",
                  grid.code(),
                  issue,
                  issue.plusDays(3),
                  () -> kma.forecast(grid, issue))
              && success;
    }
    if (!args.containsOption("from") && !args.containsOption("issue")) {
      throw new IllegalArgumentException("Supply an observation interval or a forecast issue");
    }
    if (!success)
      throw new IllegalStateException("Some weather imports failed; see recorded status");
  }

  private boolean collect(
      String kind,
      String code,
      OffsetDateTime from,
      OffsetDateTime to,
      Supplier<List<WeatherSample>> request) {
    List<WeatherSample> samples;
    try {
      samples = request.get();
    } catch (KmaWeatherClient.Failure e) {
      return failure(kind, code, from, to, e.getMessage());
    } catch (JacksonException | DateTimeParseException e) {
      return failure(kind, code, from, to, "invalid_response");
    }
    transaction.executeWithoutResult(
        status -> {
          store.save(kind, code, samples);
          store.attempt(kind, code, from, to, samples.isEmpty() ? "no_data" : "ok");
        });
    LOG.info("KMA {} {} received {} element records", kind, code, samples.size());
    return true;
  }

  private boolean failure(
      String kind, String code, OffsetDateTime from, OffsetDateTime to, String reason) {
    store.attempt(kind, code, from, to, reason);
    LOG.warn("KMA {} {} import status {}", kind, code, reason);
    return false;
  }

  private static String argument(ApplicationArguments args, String key) {
    List<String> values = args.getOptionValues(key);
    if (values == null || values.size() != 1)
      throw new IllegalArgumentException("Expected one --" + key);
    return values.get(0);
  }
}
