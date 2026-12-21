package br.com.lksystem.runqaagent.features.file.dto;

import br.com.lksystem.runqaagent.features.file.enums.FileActionType;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public record FileActionRequestDto(
        @NotNull(message = "Ação de arquivo é obrigatória.")
        FileActionType action,
        @NotBlank(message = "Caminho do arquivo/pasta é obrigatório.")
        String path,
        String destinationPath,
        String content,
        Boolean overwrite
) {
}
