package br.com.lksystem.runqa.features.workflow.dto;

import br.com.lksystem.runqa.features.workflow.entity.WorkflowEntity;

import java.time.LocalDateTime;
import java.util.UUID;

public record WorkflowGetDto(
        UUID id,
        String name,
        String description,
        String nodesJson,
        Boolean active,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static WorkflowGetDto fromEntity(WorkflowEntity entity) {
        return new WorkflowGetDto(
                entity.getId(),
                entity.getName(),
                entity.getDescription(),
                entity.getNodesJson(),
                entity.getActive(),
                entity.getCreatedBy(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
