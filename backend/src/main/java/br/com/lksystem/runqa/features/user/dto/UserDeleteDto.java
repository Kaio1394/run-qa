package br.com.lksystem.runqa.features.user.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record UserDeleteDto(
        @NotNull(message = "ID do usuário é obrigatório.")
        UUID id
) {
}
