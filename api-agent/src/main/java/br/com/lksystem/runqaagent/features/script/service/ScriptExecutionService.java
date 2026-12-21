package br.com.lksystem.runqaagent.features.script.service;

import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteAcceptedDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteRequestDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecutionStatusDto;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;

public interface ScriptExecutionService {
    ScriptExecuteAcceptedDto submit(ScriptExecuteRequestDto request, String requestedBy);
    ScriptExecutionStatusDto getStatus(UUID executionId);
    List<ScriptExecutionStatusDto> listRecent();
    ScriptExecutionStatusDto cancel(UUID executionId);
    SseEmitter stream(UUID executionId);
}
