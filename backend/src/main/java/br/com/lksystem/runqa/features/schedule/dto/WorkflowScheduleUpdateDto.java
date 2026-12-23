package br.com.lksystem.runqa.features.schedule.dto;

import br.com.lksystem.runqa.features.schedule.enums.ScheduleType;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDateTime;
import java.util.UUID;

public record WorkflowScheduleUpdateDto(
        @NotNull(message = "ID do agendamento é obrigatório.")
        UUID id,

        String name,
        UUID workflowId,
        UUID targetAgentId,
        Boolean clearTargetAgent,
        ScheduleType scheduleType,
        String cronExpression,
        Integer intervalMinutes,
        String timeOfDay,
        String daysOfWeek,
        LocalDateTime runAt,
        String timezone,
        String inputOverridesJson,
        Boolean active
) {
}
