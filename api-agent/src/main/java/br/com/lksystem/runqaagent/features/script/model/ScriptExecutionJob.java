package br.com.lksystem.runqaagent.features.script.model;

import br.com.lksystem.runqaagent.features.script.dto.ScriptExecutionStatusDto;
import br.com.lksystem.runqaagent.features.script.enums.ExecutionStatus;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;

public class ScriptExecutionJob {

    private final UUID executionId;
    private final String script;
    private final String shell;
    private final String workingDirectory;
    private final int timeoutSeconds;
    private final Map<String, String> environment;
    private final String requestedBy;
    private final int maxOutputBytes;
    private final LocalDateTime createdAt;

    private volatile ExecutionStatus status = ExecutionStatus.QUEUED;
    private volatile Integer exitCode;
    private volatile LocalDateTime startedAt;
    private volatile LocalDateTime finishedAt;
    private volatile boolean truncated;
    private volatile boolean cancelRequested;
    private volatile Process activeProcess;

    private final StringBuilder stdout = new StringBuilder();
    private final StringBuilder stderr = new StringBuilder();
    private final StringBuilder combined = new StringBuilder();
    private int currentBytes = 0;

    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();

    public ScriptExecutionJob(
            UUID executionId,
            String script,
            String shell,
            String workingDirectory,
            int timeoutSeconds,
            Map<String, String> environment,
            String requestedBy,
            int maxOutputBytes
    ) {
        this.executionId = executionId;
        this.script = script;
        this.shell = shell;
        this.workingDirectory = workingDirectory;
        this.timeoutSeconds = timeoutSeconds;
        this.environment = environment;
        this.requestedBy = requestedBy;
        this.maxOutputBytes = maxOutputBytes;
        this.createdAt = LocalDateTime.now();
    }

    public UUID getExecutionId() {
        return executionId;
    }

    public String getScript() {
        return script;
    }

    public String getShell() {
        return shell;
    }

    public String getWorkingDirectory() {
        return workingDirectory;
    }

    public int getTimeoutSeconds() {
        return timeoutSeconds;
    }

    public Map<String, String> getEnvironment() {
        return environment;
    }

    public String getRequestedBy() {
        return requestedBy;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public ExecutionStatus getStatus() {
        return status;
    }

    public boolean isCancelRequested() {
        return cancelRequested;
    }

    public synchronized void markRunning(Process process) {
        this.activeProcess = process;
        this.startedAt = LocalDateTime.now();
        this.status = ExecutionStatus.RUNNING;
    }

    public synchronized void appendLine(boolean isError, String line) {
        String text = line + "\n";
        int byteLen = text.getBytes(StandardCharsets.UTF_8).length;
        if (currentBytes + byteLen <= maxOutputBytes) {
            if (isError) {
                stderr.append(text);
            } else {
                stdout.append(text);
            }
            combined.append(text);
            currentBytes += byteLen;
        } else {
            truncated = true;
        }

        String eventName = isError ? "stderr" : "stdout";
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name(eventName).data(line));
            } catch (IOException ex) {
                emitters.remove(emitter);
            }
        }
    }

    public synchronized void markFinished(ExecutionStatus finalStatus, Integer code) {
        if (!this.status.isTerminal()) {
            this.status = finalStatus;
            this.exitCode = code;
            this.finishedAt = LocalDateTime.now();
        }
        this.activeProcess = null;

        ScriptExecutionStatusDto snapshot = toStatusDto();
        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event().name("done").data(snapshot));
                emitter.complete();
            } catch (IOException ignored) {
                // client disconnected
            }
        }
        emitters.clear();
    }

    public synchronized void requestCancel() {
        this.cancelRequested = true;
        if (this.status == ExecutionStatus.QUEUED) {
            markFinished(ExecutionStatus.CANCELLED, null);
            return;
        }
        Process p = this.activeProcess;
        if (p != null && p.isAlive()) {
            p.descendants().forEach(ProcessHandle::destroyForcibly);
            p.destroyForcibly();
        }
    }

    public synchronized SseEmitter attachEmitter() {
        SseEmitter emitter = new SseEmitter(0L);
        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> emitters.remove(emitter));
        emitter.onError(ex -> emitters.remove(emitter));

        try {
            if (!combined.isEmpty()) {
                emitter.send(SseEmitter.event().name("snapshot").data(combined.toString()));
            }
            if (status.isTerminal()) {
                emitter.send(SseEmitter.event().name("done").data(toStatusDto()));
                emitter.complete();
            } else {
                emitters.add(emitter);
            }
        } catch (IOException ex) {
            emitter.completeWithError(ex);
        }
        return emitter;
    }

    public synchronized ScriptExecutionStatusDto toStatusDto() {
        Long durationMs = null;
        if (startedAt != null) {
            LocalDateTime end = finishedAt != null ? finishedAt : LocalDateTime.now();
            durationMs = Duration.between(startedAt, end).toMillis();
        }
        return new ScriptExecutionStatusDto(
                executionId,
                status,
                exitCode,
                stdout.toString(),
                stderr.toString(),
                combined.toString(),
                truncated,
                workingDirectory,
                requestedBy,
                createdAt,
                startedAt,
                finishedAt,
                durationMs
        );
    }
}
