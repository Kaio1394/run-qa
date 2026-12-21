CREATE TABLE tb_db_connections (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    db_type VARCHAR(30) NOT NULL DEFAULT 'ORACLE',
    host VARCHAR(255),
    port INTEGER,
    database_name VARCHAR(255),
    jdbc_url VARCHAR(500),
    username VARCHAR(150),
    password VARCHAR(255),
    description TEXT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(100),
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_db_connections_name UNIQUE (name)
);

CREATE INDEX idx_db_connections_active ON tb_db_connections(active);
