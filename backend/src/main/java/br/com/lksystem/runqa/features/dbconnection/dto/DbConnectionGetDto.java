package br.com.lksystem.runqa.features.dbconnection.dto;

import br.com.lksystem.runqa.features.dbconnection.entity.DbConnectionEntity;

import java.time.LocalDateTime;
import java.util.UUID;

public record DbConnectionGetDto(
        UUID id,
        String name,
        String dbType,
        String host,
        Integer port,
        String databaseName,
        String jdbcUrl,
        String username,
        boolean hasPassword,
        String description,
        boolean active,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static DbConnectionGetDto fromEntity(DbConnectionEntity e) {
        return new DbConnectionGetDto(
                e.getId(),
                e.getName(),
                e.getDbType(),
                e.getHost(),
                e.getPort(),
                e.getDatabaseName(),
                e.getJdbcUrl(),
                e.getUsername(),
                e.getPassword() != null && !e.getPassword().isEmpty(),
                e.getDescription(),
                Boolean.TRUE.equals(e.getActive()),
                e.getCreatedBy(),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }
}
