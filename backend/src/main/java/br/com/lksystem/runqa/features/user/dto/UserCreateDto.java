package br.com.lksystem.runqa.features.user.dto;

import br.com.lksystem.runqa.features.user.enums.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UserCreateDto(
        @NotBlank(message = "Nome de usuário é obrigatório.")
        @Size(max = 100, message = "Nome de usuário deve ter no máximo 100 caracteres.")
        String username,
        @NotBlank(message = "Senha é obrigatória.")
        @Size(min = 6, message = "Senha deve ter pelo menos 6 caracteres.")
        String password,
        @Size(max = 150, message = "Nome completo deve ter no máximo 150 caracteres.")
        String fullName,
        Role role
) {
}
