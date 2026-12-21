package br.com.lksystem.runqa.features.execution.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record WorkflowExecutionStartDto(
        UUID workflowId,
        @NotBlank(message = "Nome do workflow é obrigatório.")
        @Size(max = 150, message = "Nome do workflow deve ter no máximo 150 caracteres.")
        String workflowName
) {
}
