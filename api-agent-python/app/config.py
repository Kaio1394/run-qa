import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    app_name: str = "run-qa-agent-python"
    app_version: str = "0.1.0"
    git_commit: str = os.getenv("GIT_COMMIT", "local")
    port: int = int(os.getenv("APP_PORT", "8093"))
    jwt_secret: str = os.getenv(
        "JWT_SECRET",
        "run-qa-default-secret-key-must-be-at-least-32-bytes-long",
    )
    jwt_issuer: str = os.getenv("JWT_ISSUER", "run-qa-api")
    cors_origins: str = os.getenv("APP_CORS_ORIGINS", "*")
    script_shell: str = os.getenv("AGENT_SCRIPT_SHELL", "auto")
    default_timeout_seconds: int = int(os.getenv("AGENT_SCRIPT_DEFAULT_TIMEOUT", "300"))
    max_timeout_seconds: int = int(os.getenv("AGENT_SCRIPT_MAX_TIMEOUT", "1800"))
    max_output_bytes: int = int(os.getenv("AGENT_SCRIPT_MAX_OUTPUT_BYTES", "1048576"))
    history_limit: int = int(os.getenv("AGENT_SCRIPT_HISTORY_LIMIT", "100"))
    allowed_workdir: str = os.getenv("AGENT_SCRIPT_ALLOWED_WORKDIR", "").strip()


def get_settings() -> Settings:
    return Settings()
