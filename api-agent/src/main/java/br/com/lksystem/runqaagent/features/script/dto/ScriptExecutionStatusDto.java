package br.com.lksystem.runqaagent.features.script.dto;

import br.com.lksystem.runqaagent.features.script.enums.ExecutionStatus;

import java.time.LocalDateTime;
import java.util.UUID;

public record ScriptExecutionStatusDto(
        UUID executionId,
        ExecutionStatus status,
        Integer exitCode,
        String stdout,
        String stderr,
        String combinedOutput,
        boolean truncated,
        String workingDirectory,
        String requestedBy,
        LocalDateTime createdAt,
        LocalDateTime startedAt,
        LocalDateTime finishedAt,
        Long durationMs
) {
}
