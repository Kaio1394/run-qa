package br.com.lksystem.runqaagent.features.script.controller;

import br.com.lksystem.runqaagent.common.security.AuthenticatedPrincipal;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteAcceptedDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteRequestDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecutionStatusDto;
import br.com.lksystem.runqaagent.features.script.service.ScriptExecutionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/scripts")
public class ScriptExecutionController {

    private final ScriptExecutionService scriptExecutionService;

    public ScriptExecutionController(ScriptExecutionService scriptExecutionService) {
        this.scriptExecutionService = scriptExecutionService;
    }

    @PostMapping("/execute")
    public ResponseEntity<ScriptExecuteAcceptedDto> execute(
            @Valid @RequestBody ScriptExecuteRequestDto request,
            Authentication authentication
    ) {
        String username = (authentication != null && authentication.getPrincipal() instanceof AuthenticatedPrincipal p)
                ? p.username()
                : (authentication != null ? authentication.getName() : "unknown");

        ScriptExecuteAcceptedDto accepted = scriptExecutionService.submit(request, username);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(accepted);
    }

    @GetMapping
    public ResponseEntity<List<ScriptExecutionStatusDto>> listRecent() {
        return ResponseEntity.ok(scriptExecutionService.listRecent());
    }

    @GetMapping("/{executionId}")
    public ResponseEntity<ScriptExecutionStatusDto> getStatus(@PathVariable UUID executionId) {
        return ResponseEntity.ok(scriptExecutionService.getStatus(executionId));
    }

    @GetMapping(value = "/{executionId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@PathVariable UUID executionId) {
        return scriptExecutionService.stream(executionId);
    }

    @PostMapping("/{executionId}/cancel")
    public ResponseEntity<ScriptExecutionStatusDto> cancel(@PathVariable UUID executionId) {
        return ResponseEntity.ok(scriptExecutionService.cancel(executionId));
    }
}
