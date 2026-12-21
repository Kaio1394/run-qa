package br.com.lksystem.runqa.features.workflow.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record WorkflowCreateDto(
        @NotBlank(message = "Nome do workflow é obrigatório.")
        @Size(max = 150, message = "Nome do workflow deve ter no máximo 150 caracteres.")
        String name,
        String description,
        @NotBlank(message = "A definição dos nós do workflow é obrigatória.")
        String nodesJson,
        Boolean active
) {
}
