package br.com.lksystem.runqa.features.dbconnection.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record DbConnectionDeleteDto(
        @NotNull(message = "ID da conexão é obrigatório.")
        UUID id
) {
}
