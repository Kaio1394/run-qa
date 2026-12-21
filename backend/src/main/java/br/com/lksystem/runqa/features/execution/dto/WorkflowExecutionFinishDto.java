package br.com.lksystem.runqa.features.execution.dto;

import br.com.lksystem.runqa.features.execution.enums.ExecutionStatus;
import jakarta.validation.constraints.NotNull;

public record WorkflowExecutionFinishDto(
        @NotNull(message = "Status final é obrigatório.")
        ExecutionStatus status,
        String consoleOutput,
        String errorMessage,
        Long durationMs
) {
}
