package br.com.lksystem.runqaagent.features.script.dto;

import br.com.lksystem.runqaagent.features.script.enums.ExecutionStatus;

import java.time.LocalDateTime;
import java.util.UUID;

public record ScriptExecuteAcceptedDto(
        UUID executionId,
        ExecutionStatus status,
        String requestedBy,
        LocalDateTime createdAt,
        String statusUrl,
        String streamUrl
) {
}
