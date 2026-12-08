package org.ridgelens.weather.model;

public record MountainWeatherSource(
    double longitude,
    double latitude,
    Double mountainElevationM,
    Integer stationId,
    String stationName,
    Double elevationM,
    Double distanceM,
    boolean overridden,
    String selectionReason) {
  public ForecastGrid grid() {
    return ForecastGrid.fromCoordinates(longitude, latitude);
  }
}
