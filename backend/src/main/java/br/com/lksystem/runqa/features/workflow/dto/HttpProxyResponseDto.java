package br.com.lksystem.runqa.features.workflow.dto;

public record HttpProxyResponseDto(
        boolean success,
        Integer statusCode,
        String responseBody,
        long durationMs,
        String error
) {
}
