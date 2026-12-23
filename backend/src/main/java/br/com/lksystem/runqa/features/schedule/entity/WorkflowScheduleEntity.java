package br.com.lksystem.runqa.features.schedule.entity;

import br.com.lksystem.runqa.common.entity.BaseEntity;
import br.com.lksystem.runqa.features.schedule.enums.ScheduleType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.UUID;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Entity
@Table(name = "tb_workflow_schedules")
public class WorkflowScheduleEntity extends BaseEntity {

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "workflow_id", nullable = false)
    private UUID workflowId;

    @Column(name = "target_agent_id")
    private UUID targetAgentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "schedule_type", nullable = false, length = 30)
    @Builder.Default
    private ScheduleType scheduleType = ScheduleType.DAILY;

    @Column(name = "cron_expression", length = 100)
    private String cronExpression;

    @Column(name = "interval_minutes")
    private Integer intervalMinutes;

    @Column(name = "time_of_day", length = 10)
    private String timeOfDay;

    @Column(name = "days_of_week", length = 60)
    private String daysOfWeek;

    @Column(name = "run_at")
    private LocalDateTime runAt;

    @Column(name = "timezone", nullable = false, length = 64)
    @Builder.Default
    private String timezone = "America/Sao_Paulo";

    @Column(name = "input_overrides_json", columnDefinition = "TEXT")
    private String inputOverridesJson;

    @Column(name = "active", nullable = false)
    @Builder.Default
    private Boolean active = true;

    @Column(name = "next_run_at")
    private LocalDateTime nextRunAt;

    @Column(name = "last_run_at")
    private LocalDateTime lastRunAt;

    @Column(name = "last_status", length = 30)
    private String lastStatus;

    @Column(name = "last_execution_id")
    private UUID lastExecutionId;

    @Column(name = "created_by", length = 100)
    private String createdBy;
}
