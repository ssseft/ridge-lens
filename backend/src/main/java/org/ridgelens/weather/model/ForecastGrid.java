package org.ridgelens.weather.model;

public record ForecastGrid(int x, int y) {
  public static ForecastGrid fromCoordinates(double longitude, double latitude) {
    // KMA DFS Lambert conformal conic, 5 km spacing and the provider's 1-based origin.
    double p1 = Math.toRadians(30), p2 = Math.toRadians(60);
    double n = Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(tangent(p2) / tangent(p1));
    double scale = (6371.00877 / 5) * Math.cos(p1) * Math.pow(tangent(p1), n) / n;
    double origin = scale / Math.pow(tangent(Math.toRadians(38)), n);
    double radius = scale / Math.pow(tangent(Math.toRadians(latitude)), n);
    double angle = Math.toRadians(longitude - 126) * n;
    return new ForecastGrid(
        (int) Math.floor(radius * Math.sin(angle) + 43.5),
        (int) Math.floor(origin - radius * Math.cos(angle) + 136.5));
  }

  private static double tangent(double latitude) {
    return Math.tan(Math.PI / 4 + latitude / 2);
  }

  public String code() {
    return x + "," + y;
  }
}
