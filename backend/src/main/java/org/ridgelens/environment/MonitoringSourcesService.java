package org.ridgelens.environment;

import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.ridgelens.analysis.snapshot.service.SeasonCalendar;
import org.ridgelens.raster.repository.RasterRepository;
import org.ridgelens.sunlight.dto.DailySunlightResponse.DateStatus;
import org.ridgelens.sunlight.service.DailySunlightService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
class MonitoringSourcesService {
  private final RasterRepository rasters;
  private final DailySunlightService sunlight;
  private final Clock clock;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  MonitoringSourcesResponse sources(String mountainId) {
    var season = SeasonCalendar.forCurrentDate(clock);
    var ndviSources =
        rasters.monitoringSources(mountainId).stream()
            .map(
                source ->
                    new MonitoringSourcesResponse.NdviSource(
                        source.assetId(),
                        source.season(),
                        source.seasonYear(),
                        source.observedOn(),
                        source.sourceVersion(),
                        source.sha256(),
                        source.sourceLabel(),
                        source.qualityStatus(),
                        source.publicationStatus(),
                        source.publicationRevision(),
                        source.analysisId(),
                        source.algorithmVersion(),
                        source.configHash(),
                        source.statsCount(),
                        source.verifiedStatsCount(),
                        source.unknownStatsCount(),
                        source.provider(),
                        source.collection(),
                        source.itemId(),
                        List.of("PUBLISHED", "REFERENCE_ONLY").contains(source.publicationStatus())
                            ? "/api/raster-assets/"
                                + source.assetId()
                                + "/content?revision="
                                + source.publicationRevision()
                            : null))
            .toList();
    UUID defaultNdvi =
        ndviSources.stream()
            .filter(source -> source.publicationStatus().equals("PUBLISHED"))
            .filter(source -> source.season().equals(season.season()))
            .filter(source -> source.seasonYear() == season.seasonYear())
            .sorted(
                java.util.Comparator.comparing(
                    MonitoringSourcesResponse.NdviSource::observedOn,
                    java.util.Comparator.nullsLast(java.util.Comparator.reverseOrder())))
            .map(MonitoringSourcesResponse.NdviSource::assetId)
            .findFirst()
            .orElse(null);
    List<DateStatus> sunlightDates = sunlight.dates(mountainId);
    LocalDate suggestedSunlight =
        sunlightDates.stream()
            .filter(date -> date.publicationStatus().equals("PUBLISHED"))
            .map(DateStatus::simulationDate)
            .max(LocalDate::compareTo)
            .orElse(null);
    return new MonitoringSourcesResponse(
        mountainId,
        new MonitoringSourcesResponse.DefaultSeason(season.season(), season.seasonYear()),
        defaultNdvi,
        suggestedSunlight,
        ndviSources,
        sunlightDates);
  }
}
