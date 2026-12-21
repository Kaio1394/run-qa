package br.com.lksystem.runqa.features.tibcotemplate.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record TibcoTemplateCreateDto(
        @NotBlank(message = "Nome do template é obrigatório.")
        @Size(max = 150, message = "Nome do template deve ter no máximo 150 caracteres.")
        String name,

        String description,

        @NotBlank(message = "O JSON de configuração do template é obrigatório.")
        String configJson
) {
}
