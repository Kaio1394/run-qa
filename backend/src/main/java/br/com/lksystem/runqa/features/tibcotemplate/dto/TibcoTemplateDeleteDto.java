package br.com.lksystem.runqa.features.tibcotemplate.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record TibcoTemplateDeleteDto(
        @NotNull(message = "ID do template é obrigatório.")
        UUID id
) {
}
