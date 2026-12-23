package br.com.lksystem.runqa.features.schedule.dto;

import br.com.lksystem.runqa.features.schedule.entity.WorkflowScheduleEntity;
import br.com.lksystem.runqa.features.schedule.enums.ScheduleType;

import java.time.LocalDateTime;
import java.util.UUID;

public record WorkflowScheduleGetDto(
        UUID id,
        String name,
        UUID workflowId,
        String workflowName,
        UUID targetAgentId,
        String targetAgentName,
        ScheduleType scheduleType,
        String cronExpression,
        Integer intervalMinutes,
        String timeOfDay,
        String daysOfWeek,
        LocalDateTime runAt,
        String timezone,
        String inputOverridesJson,
        Boolean active,
        boolean runningNow,
        LocalDateTime nextRunAt,
        LocalDateTime lastRunAt,
        String lastStatus,
        UUID lastExecutionId,
        String createdBy,
        LocalDateTime createdAt,
        LocalDateTime updatedAt
) {
    public static WorkflowScheduleGetDto fromEntity(
            WorkflowScheduleEntity e,
            String workflowName,
            String targetAgentName,
            boolean runningNow
    ) {
        return new WorkflowScheduleGetDto(
                e.getId(),
                e.getName(),
                e.getWorkflowId(),
                workflowName,
                e.getTargetAgentId(),
                targetAgentName,
                e.getScheduleType(),
                e.getCronExpression(),
                e.getIntervalMinutes(),
                e.getTimeOfDay(),
                e.getDaysOfWeek(),
                e.getRunAt(),
                e.getTimezone(),
                e.getInputOverridesJson(),
                e.getActive(),
                runningNow,
                e.getNextRunAt(),
                e.getLastRunAt(),
                e.getLastStatus(),
                e.getLastExecutionId(),
                e.getCreatedBy(),
                e.getCreatedAt(),
                e.getUpdatedAt()
        );
    }
}
