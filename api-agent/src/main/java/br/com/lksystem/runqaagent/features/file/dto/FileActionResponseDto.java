package br.com.lksystem.runqaagent.features.file.dto;

import br.com.lksystem.runqaagent.features.file.enums.FileActionType;

import java.util.List;

public record FileActionResponseDto(
        boolean success,
        FileActionType action,
        String path,
        String message,
        String content,
        Boolean exists,
        List<String> entries
) {
}
