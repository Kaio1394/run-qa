package br.com.lksystem.runqa.features.agentapi.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record AgentApiDeleteDto(
        @NotNull(message = "ID da API Agente é obrigatório.")
        UUID id
) {
}
