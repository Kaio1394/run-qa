import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    app_name: str = "run-qa-api-python"
    app_version: str = "0.1.0"
    git_commit: str = os.getenv("GIT_COMMIT", "local")
    port: int = int(os.getenv("APP_PORT", "8091"))
    db_path: str = os.getenv("APP_DB_PATH", "./data/run_qa_db.sqlite")
    jwt_secret: str = os.getenv(
        "JWT_SECRET",
        "run-qa-default-secret-key-must-be-at-least-32-bytes-long",
    )
    jwt_issuer: str = os.getenv("JWT_ISSUER", "run-qa-api")
    jwt_expiration_ms: int = int(os.getenv("JWT_EXPIRATION", "86400000"))
    cors_origins: str = os.getenv("APP_CORS_ORIGINS", "*")
    registration_enabled: bool = os.getenv("APP_REGISTRATION_ENABLED", "false").lower() == "true"


def get_settings() -> Settings:
    return Settings()
