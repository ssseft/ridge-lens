package org.ridgelens.environment;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.ridgelens.sunlight.dto.DailySunlightResponse.DateStatus;

public record MonitoringSourcesResponse(
    String mountainId,
    DefaultSeason defaultSeason,
    UUID defaultNdviAssetId,
    LocalDate suggestedSunlightDate,
    List<NdviSource> ndviSources,
    List<DateStatus> sunlightDates) {
  public record DefaultSeason(String season, int seasonYear) {}

  public record NdviSource(
      UUID assetId,
      String season,
      int seasonYear,
      LocalDate observedOn,
      String sourceVersion,
      String sha256,
      String sourceLabel,
      String qualityStatus,
      String publicationStatus,
      int publicationRevision,
      UUID analysisId,
      String algorithmVersion,
      String configHash,
      long statsCount,
      long verifiedStatsCount,
      long unknownStatsCount,
      String provider,
      String collection,
      String itemId,
      String rasterUrl) {}
}
