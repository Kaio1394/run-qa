package br.com.lksystem.runqa.features.dbconnection.dto;

import java.util.UUID;

public record DbConnectionTestRequestDto(
        UUID connectionId,
        String dbType,
        String host,
        Integer port,
        String databaseName,
        String jdbcUrl,
        String username,
        String password
) {
}
