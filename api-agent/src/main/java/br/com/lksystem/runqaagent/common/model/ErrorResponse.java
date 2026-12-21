package br.com.lksystem.runqaagent.common.model;

import java.time.LocalDateTime;

public record ErrorResponse(int httpCode, String message, LocalDateTime timestamp) {
}
