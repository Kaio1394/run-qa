package br.com.lksystem.runqa.features.execution.service;

import br.com.lksystem.runqa.common.security.CurrentUser;
import br.com.lksystem.runqa.exception.ResourceNotFoundException;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionFinishDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionGetDto;
import br.com.lksystem.runqa.features.execution.dto.WorkflowExecutionStartDto;
import br.com.lksystem.runqa.features.execution.entity.WorkflowExecutionEntity;
import br.com.lksystem.runqa.features.execution.enums.ExecutionStatus;
import br.com.lksystem.runqa.features.execution.repository.WorkflowExecutionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class WorkflowExecutionServiceImpl implements WorkflowExecutionService {

    private final WorkflowExecutionRepository executionRepository;

    public WorkflowExecutionServiceImpl(WorkflowExecutionRepository executionRepository) {
        this.executionRepository = executionRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public List<WorkflowExecutionGetDto> findAll() {
        return executionRepository.findTop200ByOrderByStartedAtDesc().stream()
                .map(WorkflowExecutionGetDto::fromEntity)
                .toList();
    }

    @Override
    @Transactional
    public WorkflowExecutionGetDto start(WorkflowExecutionStartDto dto) {
        WorkflowExecutionEntity entity = WorkflowExecutionEntity.builder()
                .workflowId(dto.workflowId())
                .workflowName(dto.workflowName().trim())
                .executedBy(CurrentUser.get().getUsername())
                .status(ExecutionStatus.RUNNING)
                .startedAt(LocalDateTime.now())
                .build();

        return WorkflowExecutionGetDto.fromEntity(executionRepository.save(entity));
    }

    @Override
    @Transactional
    public WorkflowExecutionGetDto finish(UUID id, WorkflowExecutionFinishDto dto) {
        WorkflowExecutionEntity entity = executionRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Execução não encontrada."));

        LocalDateTime now = LocalDateTime.now();
        entity.setStatus(dto.status());
        entity.setConsoleOutput(dto.consoleOutput());
        entity.setErrorMessage(dto.errorMessage());
        entity.setFinishedAt(now);
        long computedDuration = dto.durationMs() != null
                ? dto.durationMs()
                : Duration.between(entity.getStartedAt(), now).toMillis();
        entity.setDurationMs(Math.max(0L, computedDuration));

        return WorkflowExecutionGetDto.fromEntity(executionRepository.save(entity));
    }
}
