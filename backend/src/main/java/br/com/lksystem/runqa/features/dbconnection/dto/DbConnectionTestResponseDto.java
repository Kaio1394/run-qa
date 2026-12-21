package br.com.lksystem.runqa.features.dbconnection.dto;

public record DbConnectionTestResponseDto(
        boolean reachable,
        String resolvedJdbcUrl,
        long durationMs,
        String message
) {
}
