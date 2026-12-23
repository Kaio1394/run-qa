package br.com.lksystem.runqa.features.schedule.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record WorkflowScheduleDeleteDto(
        @NotNull(message = "ID do agendamento é obrigatório.")
        UUID id
) {
}
