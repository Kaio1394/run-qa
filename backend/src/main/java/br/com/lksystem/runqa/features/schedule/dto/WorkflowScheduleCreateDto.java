package br.com.lksystem.runqa.features.schedule.dto;

import br.com.lksystem.runqa.features.schedule.enums.ScheduleType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDateTime;
import java.util.UUID;

public record WorkflowScheduleCreateDto(
        @NotBlank(message = "Informe o nome do agendamento.")
        @Size(max = 150)
        String name,

        @NotNull(message = "Selecione o fluxo a ser agendado.")
        UUID workflowId,

        UUID targetAgentId,

        @NotNull(message = "Informe o tipo de agendamento.")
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
