package org.ridgelens.raster.dto;

import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

public record RasterRegistrationRequest(JsonNode manifest, MultipartFile file) {}
