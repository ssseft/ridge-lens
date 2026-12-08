package org.ridgelens.sunlight.dto;

import java.util.Map;

public record SunlightWindowResponse(
    String analysisId,
    String terrainVersion,
    String from,
    String to,
    Map<String, SunlightSegmentResponse> segments) {}
