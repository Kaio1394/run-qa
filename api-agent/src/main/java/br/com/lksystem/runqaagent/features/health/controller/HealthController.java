package br.com.lksystem.runqaagent.features.health.controller;

import br.com.lksystem.runqaagent.features.health.dto.HealthResponseDto;
import br.com.lksystem.runqaagent.features.script.repository.InMemoryExecutionStore;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.management.ManagementFactory;
import java.net.InetAddress;
import java.time.LocalDateTime;

@RestController
@RequestMapping("/api/v1/public/health")
public class HealthController {

    private final BuildProperties buildProperties;
    private final InMemoryExecutionStore executionStore;

    public HealthController(ObjectProvider<BuildProperties> buildProperties, InMemoryExecutionStore executionStore) {
        this.buildProperties = buildProperties.getIfAvailable();
        this.executionStore = executionStore;
    }

    @GetMapping
    public ResponseEntity<HealthResponseDto> health() {
        String hostname;
        try {
            hostname = InetAddress.getLocalHost().getHostName();
        } catch (Exception ex) {
            hostname = "unknown";
        }

        long uptimeSeconds = ManagementFactory.getRuntimeMXBean().getUptime() / 1000L;
        String version = buildProperties != null ? buildProperties.getVersion() : "dev";

        return ResponseEntity.ok(new HealthResponseDto(
                "UP",
                "run-qa-agent",
                version,
                hostname,
                System.getProperty("os.name"),
                System.getProperty("os.arch"),
                uptimeSeconds,
                executionStore.countActive(),
                LocalDateTime.now()
        ));
    }
}
