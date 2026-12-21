package br.com.lksystem.runqa.features.workflow.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

import java.util.Map;

public record HttpProxyRequestDto(
        @NotBlank(message = "Método HTTP é obrigatório.")
        String method,
        @NotBlank(message = "URL da requisição é obrigatória.")
        String url,
        Map<String, String> headers,
        String body,
        @Min(value = 1, message = "timeoutSeconds deve ser entre 1 e 120.")
        @Max(value = 120, message = "timeoutSeconds deve ser entre 1 e 120.")
        Integer timeoutSeconds
) {
}
