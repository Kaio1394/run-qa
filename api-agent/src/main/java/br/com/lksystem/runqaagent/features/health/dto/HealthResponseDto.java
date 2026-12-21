package br.com.lksystem.runqaagent.features.health.dto;

import java.time.LocalDateTime;

public record HealthResponseDto(
        String status,
        String service,
        String version,
        String hostname,
        String osName,
        String osArch,
        long uptimeSeconds,
        long activeExecutions,
        LocalDateTime timestamp
) {
}
