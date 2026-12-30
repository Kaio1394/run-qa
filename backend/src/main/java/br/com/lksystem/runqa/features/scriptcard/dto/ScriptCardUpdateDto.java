package br.com.lksystem.runqa.features.scriptcard.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record ScriptCardUpdateDto(
        @NotNull(message = "ID do card é obrigatório.")
        UUID id,

        @Size(max = 150, message = "Nome deve ter no máximo 150 caracteres.")
        String name,

        @Size(max = 40, message = "Categoria deve ter no máximo 40 caracteres.")
        String category,

        String description,

        UUID agentId,

        @Size(max = 500, message = "Caminho do script deve ter no máximo 500 caracteres.")
        String scriptPath,

        @Size(max = 500, message = "Argumentos devem ter no máximo 500 caracteres.")
        String arguments,

        @Size(max = 500, message = "Diretório de trabalho deve ter no máximo 500 caracteres.")
        String workingDirectory,

        @Min(value = 1, message = "Timeout mínimo é 1 segundo.")
        @Max(value = 3600, message = "Timeout máximo é 3600 segundos.")
        Integer timeoutSeconds
) {
}
