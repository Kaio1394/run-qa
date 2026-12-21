package br.com.lksystem.runqaagent.features.script.service;

import br.com.lksystem.runqaagent.features.script.enums.ExecutionStatus;
import br.com.lksystem.runqaagent.features.script.model.ScriptExecutionJob;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

@Component
public class ScriptExecutionRunner {

    private static final Logger log = LoggerFactory.getLogger(ScriptExecutionRunner.class);

    @Value("${agent.script.shell:auto}")
    private String configuredShell;

    @Value("${agent.script.shell-flag:-c}")
    private String configuredShellFlag;

    @Async("scriptExecutor")
    public void runAsync(ScriptExecutionJob job) {
        if (job.isCancelRequested() || job.getStatus().isTerminal()) {
            return;
        }

        try {
            ProcessBuilder pb = new ProcessBuilder(resolveCommand(job.getShell(), job.getScript()));
            if (job.getWorkingDirectory() != null && !job.getWorkingDirectory().isBlank()) {
                pb.directory(new File(job.getWorkingDirectory()));
            }
            if (job.getEnvironment() != null && !job.getEnvironment().isEmpty()) {
                pb.environment().putAll(job.getEnvironment());
            }

            Process process = pb.start();
            job.markRunning(process);

            Thread stdoutReader = new Thread(() -> readStream(process.getInputStream(), job, false),
                    "stdout-" + job.getExecutionId());
            Thread stderrReader = new Thread(() -> readStream(process.getErrorStream(), job, true),
                    "stderr-" + job.getExecutionId());
            stdoutReader.start();
            stderrReader.start();

            boolean completed = process.waitFor(job.getTimeoutSeconds(), TimeUnit.SECONDS);
            if (!completed) {
                process.descendants().forEach(ProcessHandle::destroyForcibly);
                process.destroyForcibly();
                stdoutReader.join(2000);
                stderrReader.join(2000);
                job.markFinished(ExecutionStatus.TIMED_OUT, null);
                log.warn("Script execution {} timed out after {}s (requestedBy={})",
                        job.getExecutionId(), job.getTimeoutSeconds(), job.getRequestedBy());
                return;
            }

            stdoutReader.join(5000);
            stderrReader.join(5000);

            if (job.isCancelRequested()) {
                job.markFinished(ExecutionStatus.CANCELLED, process.exitValue());
                log.info("Script execution {} cancelled (requestedBy={})",
                        job.getExecutionId(), job.getRequestedBy());
                return;
            }

            int exitCode = process.exitValue();
            ExecutionStatus finalStatus = exitCode == 0 ? ExecutionStatus.SUCCEEDED : ExecutionStatus.FAILED;
            job.markFinished(finalStatus, exitCode);
            log.info("Script execution {} finished with status={} exitCode={} (requestedBy={})",
                    job.getExecutionId(), finalStatus, exitCode, job.getRequestedBy());
        } catch (Exception ex) {
            job.appendLine(true, "Erro ao executar script: " + ex.getMessage());
            job.markFinished(ExecutionStatus.FAILED, -1);
            log.error("Script execution {} failed with exception: {}", job.getExecutionId(), ex.getMessage());
        }
    }

    private List<String> resolveCommand(String requestedShell, String script) {
        String choice = (requestedShell != null && !requestedShell.isBlank())
                ? requestedShell.trim().toLowerCase(Locale.ROOT)
                : (configuredShell != null ? configuredShell.trim().toLowerCase(Locale.ROOT) : "auto");

        boolean isWindowsHost = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");

        return switch (choice) {
            case "powershell", "pwsh" -> List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script);
            case "cmd", "cmd.exe" -> List.of("cmd.exe", "/c", script);
            case "bash", "/bin/bash" -> List.of("/bin/bash", "-c", script);
            case "sh", "/bin/sh" -> List.of("/bin/sh", "-c", script);
            case "auto", "" -> isWindowsHost
                    ? List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script)
                    : List.of("/bin/bash", "-c", script);
            default -> List.of(configuredShell, configuredShellFlag, script);
        };
    }

    private void readStream(InputStream stream, ScriptExecutionJob job, boolean isError) {
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                job.appendLine(isError, line);
            }
        } catch (Exception ignored) {
            // Stream closed on process termination
        }
    }
}
