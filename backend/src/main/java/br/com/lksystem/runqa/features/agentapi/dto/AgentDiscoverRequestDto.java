package br.com.lksystem.runqa.features.agentapi.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record AgentDiscoverRequestDto(
        @NotBlank(message = "URL é obrigatória para pesquisa.")
        String url,
        @Min(value = 1, message = "Porta deve ser entre 1 e 65535.")
        @Max(value = 65535, message = "Porta deve ser entre 1 e 65535.")
        Integer port
) {
}
