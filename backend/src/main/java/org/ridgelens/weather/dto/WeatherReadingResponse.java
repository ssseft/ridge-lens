package org.ridgelens.weather.dto;

import java.time.OffsetDateTime;

public record WeatherReadingResponse(
    String id,
    String element,
    OffsetDateTime issuedAt,
    OffsetDateTime validAt,
    OffsetDateTime collectedAt,
    Double value,
    String unit,
    int durationMinutes,
    String status,
    String rangeLabel) {}
