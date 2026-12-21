package br.com.lksystem.runqa.features.agentapi.dto;

public record AgentDiscoverResponseDto(
        boolean reachable,
        Integer statusCode,
        String resolvedUrl,
        String message
) {
}
