package br.com.lksystem.runqa.features.auth.dto;

import jakarta.validation.constraints.NotBlank;

public record LoginRequestDto(
        @NotBlank(message = "Nome de usuário é obrigatório.")
        String username,
        @NotBlank(message = "Senha é obrigatória.")
        String password
) {
}
