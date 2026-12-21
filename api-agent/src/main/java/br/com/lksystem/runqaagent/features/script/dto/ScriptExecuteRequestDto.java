package br.com.lksystem.runqaagent.features.script.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.util.Map;

public record ScriptExecuteRequestDto(
        @NotBlank(message = "O campo script é obrigatório.")
        String script,
        String workingDirectory,
        @Min(value = 1, message = "timeoutSeconds deve ser maior que zero.")
        Integer timeoutSeconds,
        Map<String, String> environment,
        String shell
) {
}
