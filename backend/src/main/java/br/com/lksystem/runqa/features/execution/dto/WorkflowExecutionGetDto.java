package br.com.lksystem.runqa.features.execution.dto;

import br.com.lksystem.runqa.features.execution.entity.WorkflowExecutionEntity;
import br.com.lksystem.runqa.features.execution.enums.ExecutionStatus;

import java.time.LocalDateTime;
import java.util.UUID;

public record WorkflowExecutionGetDto(
        UUID id,
        UUID workflowId,
        String workflowName,
        String executedBy,
        ExecutionStatus status,
        String consoleOutput,
        String errorMessage,
        LocalDateTime startedAt,
        LocalDateTime finishedAt,
        Long durationMs
) {
    public static WorkflowExecutionGetDto fromEntity(WorkflowExecutionEntity entity) {
        return new WorkflowExecutionGetDto(
                entity.getId(),
                entity.getWorkflowId(),
                entity.getWorkflowName(),
                entity.getExecutedBy(),
                entity.getStatus(),
                entity.getConsoleOutput(),
                entity.getErrorMessage(),
                entity.getStartedAt(),
                entity.getFinishedAt(),
                entity.getDurationMs()
        );
    }
}
