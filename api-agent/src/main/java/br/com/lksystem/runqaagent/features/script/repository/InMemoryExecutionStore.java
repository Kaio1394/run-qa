package br.com.lksystem.runqaagent.features.script.repository;

import br.com.lksystem.runqaagent.features.script.enums.ExecutionStatus;
import br.com.lksystem.runqaagent.features.script.model.ScriptExecutionJob;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

@Repository
public class InMemoryExecutionStore {

    @Value("${agent.script.history-limit:100}")
    private int historyLimit;

    private final Map<UUID, ScriptExecutionJob> jobs = new ConcurrentHashMap<>();
    private final Deque<UUID> order = new ConcurrentLinkedDeque<>();

    public void save(ScriptExecutionJob job) {
        jobs.put(job.getExecutionId(), job);
        order.addFirst(job.getExecutionId());
        evictIfNeeded();
    }

    public Optional<ScriptExecutionJob> findById(UUID executionId) {
        return Optional.ofNullable(jobs.get(executionId));
    }

    public List<ScriptExecutionJob> findAllRecent() {
        List<ScriptExecutionJob> result = new ArrayList<>();
        for (UUID id : order) {
            ScriptExecutionJob job = jobs.get(id);
            if (job != null) {
                result.add(job);
            }
        }
        return result;
    }

    public long countActive() {
        return jobs.values().stream()
                .filter(j -> j.getStatus() == ExecutionStatus.QUEUED || j.getStatus() == ExecutionStatus.RUNNING)
                .count();
    }

    private void evictIfNeeded() {
        int limit = Math.max(10, historyLimit);
        while (order.size() > limit) {
            UUID oldest = order.pollLast();
            if (oldest != null) {
                ScriptExecutionJob candidate = jobs.get(oldest);
                if (candidate != null && !candidate.getStatus().isTerminal()) {
                    order.addLast(oldest);
                    break;
                }
                jobs.remove(oldest);
            }
        }
    }
}
