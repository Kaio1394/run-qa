package br.com.lksystem.runqa.features.agentapi.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record AgentApiCreateDto(
        @NotBlank(message = "Nome da API Agente é obrigatório.")
        @Size(max = 150, message = "Nome deve ter no máximo 150 caracteres.")
        String name,
        @NotBlank(message = "URL da API Agente é obrigatória.")
        @Size(max = 255, message = "URL deve ter no máximo 255 caracteres.")
        String url,
        @Min(value = 1, message = "Porta deve ser entre 1 e 65535.")
        @Max(value = 65535, message = "Porta deve ser entre 1 e 65535.")
        Integer port,
        String description,
        Boolean active
) {
}
