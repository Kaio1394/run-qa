import platform
import socket
import time
from datetime import datetime
from typing import List

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from app.config import get_settings
from app.file_service import execute_file_action
from app.models import (
    ErrorResponseDto,
    FileActionRequestDto,
    FileActionResponseDto,
    HealthResponseDto,
    ScriptExecuteAcceptedDto,
    ScriptExecuteRequestDto,
    ScriptExecutionStatusDto,
)
from app.script_service import execution_manager
from app.security import AuthenticatedPrincipal, get_current_principal

START_TIME = time.monotonic()

settings = get_settings()

app = FastAPI(
    title="Run-QA Agent (Python)",
    version=settings.app_version,
    description="Agente REST stateless em Python/FastAPI para execução assíncrona de scripts e ações em arquivos (Linux e Windows).",
)

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if "*" in origins or not origins else origins,
    allow_origin_regex=".*" if "*" in origins or not origins else None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    payload = ErrorResponseDto(httpCode=exc.status_code, message=str(exc.detail))
    return JSONResponse(status_code=exc.status_code, content=payload.model_dump())


# --- Public Endpoints ---
@app.get("/api/v1/public/health", response_model=HealthResponseDto, tags=["Public"])
def health() -> HealthResponseDto:
    cfg = get_settings()
    return HealthResponseDto(
        status="UP",
        service=cfg.app_name,
        version=cfg.app_version,
        hostname=socket.gethostname(),
        osName=platform.system(),
        osArch=platform.machine(),
        uptimeSeconds=int(time.monotonic() - START_TIME),
        activeExecutions=execution_manager.count_active(),
        timestamp=datetime.now().isoformat(),
    )


@app.get("/api/v1/public/version", tags=["Public"])
def version():
    cfg = get_settings()
    return {
        "name": cfg.app_name,
        "version": cfg.app_version,
        "commit": cfg.git_commit,
        "buildTime": None,
    }


# --- Async Script Execution Endpoints (JWT protected) ---
@app.post(
    "/api/v1/scripts/execute",
    response_model=ScriptExecuteAcceptedDto,
    status_code=status.HTTP_202_ACCEPTED,
    tags=["Scripts"],
)
def execute_script(
    body: ScriptExecuteRequestDto,
    principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ScriptExecuteAcceptedDto:
    return execution_manager.submit(body, principal.username)


@app.get("/api/v1/scripts", response_model=List[ScriptExecutionStatusDto], tags=["Scripts"])
def list_scripts(
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> List[ScriptExecutionStatusDto]:
    return execution_manager.list_recent()


@app.get("/api/v1/scripts/{execution_id}", response_model=ScriptExecutionStatusDto, tags=["Scripts"])
def get_script_status(
    execution_id: str,
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ScriptExecutionStatusDto:
    return execution_manager.get_job(execution_id).to_status_dto()


@app.get("/api/v1/scripts/{execution_id}/stream", tags=["Scripts"])
async def stream_script(
    execution_id: str,
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> StreamingResponse:
    job = execution_manager.get_job(execution_id)
    return StreamingResponse(job.stream_events(), media_type="text/event-stream")


@app.post(
    "/api/v1/scripts/{execution_id}/cancel",
    response_model=ScriptExecutionStatusDto,
    tags=["Scripts"],
)
def cancel_script(
    execution_id: str,
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> ScriptExecutionStatusDto:
    return execution_manager.cancel(execution_id)


# --- Cross-Platform File Actions Endpoint (JWT protected) ---
@app.post("/api/v1/files/action", response_model=FileActionResponseDto, tags=["Files"])
def file_action(
    body: FileActionRequestDto,
    _principal: AuthenticatedPrincipal = Depends(get_current_principal),
) -> FileActionResponseDto:
    return execute_file_action(body)
