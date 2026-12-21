from datetime import datetime
from enum import Enum
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class ExecutionStatus(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    TIMED_OUT = "TIMED_OUT"
    CANCELLED = "CANCELLED"

    def is_terminal(self) -> bool:
        return self in {
            ExecutionStatus.SUCCEEDED,
            ExecutionStatus.FAILED,
            ExecutionStatus.TIMED_OUT,
            ExecutionStatus.CANCELLED,
        }


class FileActionType(str, Enum):
    READ = "READ"
    WRITE = "WRITE"
    APPEND = "APPEND"
    COPY = "COPY"
    MOVE = "MOVE"
    DELETE = "DELETE"
    EXISTS = "EXISTS"
    LIST_DIR = "LIST_DIR"
    MKDIR = "MKDIR"


class HealthResponseDto(BaseModel):
    status: str
    service: str
    version: str
    hostname: str
    osName: str
    osArch: str
    uptimeSeconds: int
    activeExecutions: int
    timestamp: str


class ScriptExecuteRequestDto(BaseModel):
    script: str = Field(..., min_length=1)
    workingDirectory: Optional[str] = None
    timeoutSeconds: Optional[int] = Field(default=None, ge=1)
    environment: Optional[Dict[str, str]] = None
    shell: Optional[str] = None


class ScriptExecuteAcceptedDto(BaseModel):
    executionId: str
    status: ExecutionStatus
    requestedBy: str
    createdAt: str
    statusUrl: str
    streamUrl: str


class ScriptExecutionStatusDto(BaseModel):
    executionId: str
    status: ExecutionStatus
    exitCode: Optional[int] = None
    stdout: str
    stderr: str
    combinedOutput: str
    truncated: bool
    workingDirectory: Optional[str] = None
    requestedBy: str
    createdAt: str
    startedAt: Optional[str] = None
    finishedAt: Optional[str] = None
    durationMs: Optional[int] = None


class FileActionRequestDto(BaseModel):
    action: FileActionType
    path: str = Field(..., min_length=1)
    destinationPath: Optional[str] = None
    content: Optional[str] = None
    overwrite: Optional[bool] = True


class FileActionResponseDto(BaseModel):
    success: bool
    action: FileActionType
    path: str
    message: str
    content: Optional[str] = None
    exists: Optional[bool] = None
    entries: Optional[List[str]] = None


class ErrorResponseDto(BaseModel):
    httpCode: int
    message: str
    timestamp: str = Field(default_factory=lambda: datetime.now().isoformat())
