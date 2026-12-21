package br.com.lksystem.runqa.features.workflow.repository;

import br.com.lksystem.runqa.features.workflow.entity.WorkflowEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WorkflowRepository extends JpaRepository<WorkflowEntity, UUID> {
    List<WorkflowEntity> findAllByOrderByUpdatedAtDesc();
    boolean existsByNameIgnoreCase(String name);
}
