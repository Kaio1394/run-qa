package br.com.lksystem.runqa.features.agentapi.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record AgentApiUpdateDto(
        @NotNull(message = "ID da API Agente é obrigatório.")
        UUID id,
        @Size(max = 150, message = "Nome deve ter no máximo 150 caracteres.")
        String name,
        @Size(max = 255, message = "URL deve ter no máximo 255 caracteres.")
        String url,
        @Min(value = 1, message = "Porta deve ser entre 1 e 65535.")
        @Max(value = 65535, message = "Porta deve ser entre 1 e 65535.")
        Integer port,
        String description,
        Boolean active
) {
}
