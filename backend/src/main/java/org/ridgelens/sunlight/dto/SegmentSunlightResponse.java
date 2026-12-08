package org.ridgelens.sunlight.dto;

public record SegmentSunlightResponse(
    String analysisId,
    String terrainVersion,
    String from,
    String to,
    SunlightSegmentResponse segment) {}
