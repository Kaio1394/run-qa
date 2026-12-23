CREATE TABLE tb_workflow_schedules (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    workflow_id UUID NOT NULL,
    target_agent_id UUID,
    schedule_type VARCHAR(30) NOT NULL DEFAULT 'DAILY',
    cron_expression VARCHAR(100),
    interval_minutes INTEGER,
    time_of_day VARCHAR(10),
    days_of_week VARCHAR(60),
    run_at TIMESTAMP WITHOUT TIME ZONE,
    timezone VARCHAR(64) NOT NULL DEFAULT 'America/Sao_Paulo',
    input_overrides_json TEXT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    next_run_at TIMESTAMP WITHOUT TIME ZONE,
    last_run_at TIMESTAMP WITHOUT TIME ZONE,
    last_status VARCHAR(30),
    last_execution_id UUID,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_schedules_active_next ON tb_workflow_schedules(active, next_run_at);
CREATE INDEX idx_workflow_schedules_workflow ON tb_workflow_schedules(workflow_id);
