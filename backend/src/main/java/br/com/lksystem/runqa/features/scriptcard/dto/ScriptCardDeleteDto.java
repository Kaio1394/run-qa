package br.com.lksystem.runqa.features.scriptcard.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record ScriptCardDeleteDto(
        @NotNull(message = "ID do card é obrigatório.")
        UUID id
) {
}
