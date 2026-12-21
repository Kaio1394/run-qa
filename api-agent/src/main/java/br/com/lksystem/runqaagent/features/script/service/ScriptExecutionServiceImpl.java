package br.com.lksystem.runqaagent.features.script.service;

import br.com.lksystem.runqaagent.exception.BusinessException;
import br.com.lksystem.runqaagent.exception.ResourceNotFoundException;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteAcceptedDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecuteRequestDto;
import br.com.lksystem.runqaagent.features.script.dto.ScriptExecutionStatusDto;
import br.com.lksystem.runqaagent.features.script.model.ScriptExecutionJob;
import br.com.lksystem.runqaagent.features.script.repository.InMemoryExecutionStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

@Service
public class ScriptExecutionServiceImpl implements ScriptExecutionService {

    private final InMemoryExecutionStore store;
    private final ScriptExecutionRunner runner;

    @Value("${agent.script.default-timeout-seconds:300}")
    private int defaultTimeoutSeconds;

    @Value("${agent.script.max-timeout-seconds:1800}")
    private int maxTimeoutSeconds;

    @Value("${agent.script.max-output-bytes:1048576}")
    private int maxOutputBytes;

    @Value("${agent.script.allowed-workdir:}")
    private String allowedWorkdir;

    public ScriptExecutionServiceImpl(InMemoryExecutionStore store, ScriptExecutionRunner runner) {
        this.store = store;
        this.runner = runner;
    }

    @Override
    public ScriptExecuteAcceptedDto submit(ScriptExecuteRequestDto request, String requestedBy) {
        int timeout = request.timeoutSeconds() != null ? request.timeoutSeconds() : defaultTimeoutSeconds;
        if (timeout > maxTimeoutSeconds) {
            throw new BusinessException("timeoutSeconds excede o limite máximo permitido de " + maxTimeoutSeconds + "s.");
        }

        String resolvedWorkdir = validateWorkdir(request.workingDirectory());

        UUID executionId = UUID.randomUUID();
        ScriptExecutionJob job = new ScriptExecutionJob(
                executionId,
                request.script(),
                request.shell(),
                resolvedWorkdir,
                timeout,
                request.environment(),
                requestedBy,
                maxOutputBytes
        );

        store.save(job);
        runner.runAsync(job);

        return new ScriptExecuteAcceptedDto(
                executionId,
                job.getStatus(),
                requestedBy,
                job.getCreatedAt(),
                "/api/v1/scripts/" + executionId,
                "/api/v1/scripts/" + executionId + "/stream"
        );
    }

    @Override
    public ScriptExecutionStatusDto getStatus(UUID executionId) {
        return findJob(executionId).toStatusDto();
    }

    @Override
    public List<ScriptExecutionStatusDto> listRecent() {
        return store.findAllRecent().stream()
                .map(ScriptExecutionJob::toStatusDto)
                .toList();
    }

    @Override
    public ScriptExecutionStatusDto cancel(UUID executionId) {
        ScriptExecutionJob job = findJob(executionId);
        job.requestCancel();
        return job.toStatusDto();
    }

    @Override
    public SseEmitter stream(UUID executionId) {
        return findJob(executionId).attachEmitter();
    }

    private ScriptExecutionJob findJob(UUID executionId) {
        return store.findById(executionId)
                .orElseThrow(() -> new ResourceNotFoundException("Execução não encontrada: " + executionId));
    }

    private String validateWorkdir(String rawWorkdir) {
        if (rawWorkdir == null || rawWorkdir.isBlank()) {
            if (allowedWorkdir != null && !allowedWorkdir.isBlank()) {
                return allowedWorkdir.trim();
            }
            return null;
        }

        Path target = Path.of(rawWorkdir.trim());
        if (!Files.exists(target) || !Files.isDirectory(target)) {
            throw new BusinessException("workingDirectory inválido ou inexistente: " + rawWorkdir);
        }

        if (allowedWorkdir != null && !allowedWorkdir.isBlank()) {
            try {
                Path baseReal = Path.of(allowedWorkdir.trim()).toRealPath();
                Path targetReal = target.toRealPath();
                if (!targetReal.startsWith(baseReal)) {
                    throw new BusinessException("workingDirectory fora do diretório permitido pelo agente.");
                }
                return targetReal.toString();
            } catch (IOException ex) {
                throw new BusinessException("Não foi possível validar o diretório de trabalho: " + ex.getMessage());
            }
        }
        return target.toAbsolutePath().toString();
    }
}
