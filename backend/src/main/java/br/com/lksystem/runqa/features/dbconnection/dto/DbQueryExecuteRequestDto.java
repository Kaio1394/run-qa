package br.com.lksystem.runqa.features.dbconnection.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record DbQueryExecuteRequestDto(
        @NotNull(message = "connectionId é obrigatório.")
        UUID connectionId,

        @NotBlank(message = "A query SQL é obrigatória.")
        String query,

        Integer timeoutSeconds,
        Integer maxRows,
        String sessionKey
) {
}
