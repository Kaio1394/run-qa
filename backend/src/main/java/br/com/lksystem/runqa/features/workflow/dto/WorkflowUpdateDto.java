package br.com.lksystem.runqa.features.workflow.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record WorkflowUpdateDto(
        @NotNull(message = "ID do workflow é obrigatório.")
        UUID id,
        @Size(max = 150, message = "Nome do workflow deve ter no máximo 150 caracteres.")
        String name,
        String description,
        String nodesJson,
        Boolean active
) {
}
