package org.ridgelens.weather.dto;

import java.time.OffsetDateTime;

public record WeatherAttemptResponse(String status, OffsetDateTime attemptedAt) {}
