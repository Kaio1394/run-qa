package br.com.lksystem.runqa.features.agentapi.dto;

import br.com.lksystem.runqa.features.agentapi.entity.AgentApiEntity;

import java.time.LocalDateTime;
import java.util.UUID;

public record AgentApiGetDto(
        UUID id,
        String name,
        String url,
        Integer port,
        String description,
        Boolean active,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static AgentApiGetDto fromEntity(AgentApiEntity entity) {
        return new AgentApiGetDto(
                entity.getId(),
                entity.getName(),
                entity.getUrl(),
                entity.getPort(),
                entity.getDescription(),
                entity.getActive(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
