package br.com.lksystem.runqa.features.tibcotemplate.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record TibcoTemplateUpdateDto(
        @NotNull(message = "ID do template é obrigatório.")
        UUID id,

        @Size(max = 150, message = "Nome do template deve ter no máximo 150 caracteres.")
        String name,

        String description,

        String configJson
) {
}
