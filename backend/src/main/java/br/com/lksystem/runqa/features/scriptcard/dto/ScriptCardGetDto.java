package br.com.lksystem.runqa.features.scriptcard.dto;

import br.com.lksystem.runqa.features.scriptcard.entity.ScriptCardEntity;

import java.time.LocalDateTime;
import java.util.UUID;

public record ScriptCardGetDto(
        UUID id,
        String name,
        String category,
        String description,
        UUID agentId,
        String scriptPath,
        String arguments,
        String workingDirectory,
        Integer timeoutSeconds,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static ScriptCardGetDto fromEntity(ScriptCardEntity entity) {
        return new ScriptCardGetDto(
                entity.getId(),
                entity.getName(),
                entity.getCategory(),
                entity.getDescription(),
                entity.getAgentId(),
                entity.getScriptPath(),
                entity.getArguments(),
                entity.getWorkingDirectory(),
                entity.getTimeoutSeconds(),
                entity.getCreatedBy(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
