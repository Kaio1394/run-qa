CREATE TABLE tb_workflow_executions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    workflow_id UUID,
    workflow_name VARCHAR(150) NOT NULL,
    executed_by VARCHAR(100) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'RUNNING',
    console_output TEXT,
    error_message TEXT,
    started_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMP WITHOUT TIME ZONE,
    duration_ms BIGINT,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_workflow_executions_workflow
        FOREIGN KEY (workflow_id) REFERENCES tb_workflows(id) ON DELETE SET NULL
);

CREATE INDEX idx_workflow_executions_started_at ON tb_workflow_executions(started_at DESC);
CREATE INDEX idx_workflow_executions_executed_by ON tb_workflow_executions(executed_by);
