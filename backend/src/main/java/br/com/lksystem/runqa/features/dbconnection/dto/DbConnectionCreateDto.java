package br.com.lksystem.runqa.features.dbconnection.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DbConnectionCreateDto(
        @NotBlank(message = "Nome da conexão é obrigatório.")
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
