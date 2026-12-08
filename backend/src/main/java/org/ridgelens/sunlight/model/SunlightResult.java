package org.ridgelens.sunlight.model;

import java.util.Map;
import org.ridgelens.sunlight.dto.SunlightSegmentResponse;

public record SunlightResult(
    String analysisId, String terrainVersion, Map<String, SunlightSegmentResponse> segments) {}
