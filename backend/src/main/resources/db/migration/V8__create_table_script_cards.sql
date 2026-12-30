CREATE TABLE tb_script_cards (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'CUSTOM',
    description TEXT,
    agent_id UUID NOT NULL,
    script_path VARCHAR(500) NOT NULL,
    arguments VARCHAR(500),
    working_directory VARCHAR(500),
    timeout_seconds INTEGER NOT NULL DEFAULT 120,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_script_cards_name UNIQUE (name)
);

CREATE INDEX idx_script_cards_name ON tb_script_cards(name);
CREATE INDEX idx_script_cards_agent ON tb_script_cards(agent_id);
