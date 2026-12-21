package br.com.lksystem.runqa.features.dbconnection.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record DbConnectionUpdateDto(
        @NotNull(message = "ID da conexão é obrigatório.")
        UUID id,

        @Size(max = 150, message = "Nome da conexão deve ter no máximo 150 caracteres.")
        String name,

        String dbType,
        String host,
        Integer port,
        String databaseName,
        String jdbcUrl,
        String username,
        String password,
        String description,
        Boolean active
) {
}
