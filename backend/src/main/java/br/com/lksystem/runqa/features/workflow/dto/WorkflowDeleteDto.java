package br.com.lksystem.runqa.features.workflow.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record WorkflowDeleteDto(
        @NotNull(message = "ID do workflow é obrigatório.")
        UUID id
) {
}
