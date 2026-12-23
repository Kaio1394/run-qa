package br.com.lksystem.runqa.features.schedule.repository;

import br.com.lksystem.runqa.features.schedule.entity.WorkflowScheduleEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

public interface WorkflowScheduleRepository extends JpaRepository<WorkflowScheduleEntity, UUID> {
    List<WorkflowScheduleEntity> findAllByOrderByCreatedAtDesc();
    List<WorkflowScheduleEntity> findByActiveTrueAndNextRunAtLessThanEqual(LocalDateTime now);
}
