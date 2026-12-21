CREATE TABLE tb_tibco_templates (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    config_json TEXT NOT NULL,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tibco_templates_name UNIQUE (name)
);

CREATE INDEX idx_tibco_templates_name ON tb_tibco_templates(name);
