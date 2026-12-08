package org.ridgelens.weather.model;

import java.time.OffsetDateTime;

public record WeatherSample(
    String element,
    OffsetDateTime issued,
    OffsetDateTime valid,
    Double value,
    String unit,
    int minutes,
    String status,
    String raw) {}
