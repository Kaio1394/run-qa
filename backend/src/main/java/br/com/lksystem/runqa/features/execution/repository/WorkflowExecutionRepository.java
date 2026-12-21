package br.com.lksystem.runqa.features.execution.repository;

import br.com.lksystem.runqa.features.execution.entity.WorkflowExecutionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WorkflowExecutionRepository extends JpaRepository<WorkflowExecutionEntity, UUID> {
    List<WorkflowExecutionEntity> findTop200ByOrderByStartedAtDesc();
}
