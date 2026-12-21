from datetime import datetime
from enum import Enum
from typing import Dict, Optional
from pydantic import BaseModel, Field


class Role(str, Enum):
    ADMIN = "ADMIN"
    COMMON = "COMMON"


class ExecutionStatus(str, Enum):
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class ErrorResponseDto(BaseModel):
    httpCode: int
    message: str
    timestamp: str = Field(default_factory=lambda: datetime.now().isoformat())


# --- Auth & Users ---
class BootstrapStatusDto(BaseModel):
    registrationOpen: bool
    firstUserBootstrap: bool


class RegisterRequestDto(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=6)
    fullName: Optional[str] = Field(default=None, max_length=150)


class LoginRequestDto(BaseModel):
    username: str = Field(..., min_length=1)
    password: str = Field(..., min_length=1)


class UserGetDto(BaseModel):
    id: str
    username: str
    fullName: Optional[str] = None
    role: Role
    active: bool
    createdAt: str
    updatedAt: str


class AuthResponseDto(BaseModel):
    user: UserGetDto
    token: str
    expiresIn: int


class UserCreateDto(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=6)
    fullName: Optional[str] = Field(default=None, max_length=150)
    role: Optional[Role] = Role.COMMON


class UserUpdateDto(BaseModel):
    id: str
    username: Optional[str] = Field(default=None, max_length=100)
    password: Optional[str] = Field(default=None, min_length=6)
    fullName: Optional[str] = Field(default=None, max_length=150)
    role: Optional[Role] = None
    active: Optional[bool] = None


class IdDeleteDto(BaseModel):
    id: str


# --- Agent APIs ---
class AgentApiCreateDto(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    url: str = Field(..., min_length=1, max_length=255)
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    description: Optional[str] = None
    active: Optional[bool] = True


class AgentApiUpdateDto(BaseModel):
    id: str
    name: Optional[str] = Field(default=None, max_length=150)
    url: Optional[str] = Field(default=None, max_length=255)
    port: Optional[int] = Field(default=None, ge=1, le=65535)
    description: Optional[str] = None
    active: Optional[bool] = None


class AgentApiGetDto(BaseModel):
    id: str
    name: str
    url: str
    port: Optional[int] = None
    description: Optional[str] = None
    active: bool
    createdAt: str
    updatedAt: str


class AgentDiscoverRequestDto(BaseModel):
    url: str = Field(..., min_length=1)
    port: Optional[int] = Field(default=None, ge=1, le=65535)


class AgentDiscoverResponseDto(BaseModel):
    reachable: bool
    statusCode: Optional[int] = None
    resolvedUrl: str
    message: str


# --- Workflows & HTTP Proxy ---
class WorkflowCreateDto(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    description: Optional[str] = None
    nodesJson: str = Field(..., min_length=1)
    active: Optional[bool] = True


class WorkflowUpdateDto(BaseModel):
    id: str
    name: Optional[str] = Field(default=None, max_length=150)
    description: Optional[str] = None
    nodesJson: Optional[str] = None
    active: Optional[bool] = None


class WorkflowGetDto(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    nodesJson: str
    active: bool
    createdBy: Optional[str] = None
    createdAt: str
    updatedAt: str


class HttpProxyRequestDto(BaseModel):
    method: str = Field(..., min_length=1)
    url: str = Field(..., min_length=1)
    headers: Optional[Dict[str, str]] = None
    body: Optional[str] = None
    timeoutSeconds: Optional[int] = Field(default=30, ge=1, le=120)


class HttpProxyResponseDto(BaseModel):
    success: bool
    statusCode: Optional[int] = None
    responseBody: str
    durationMs: int
    error: Optional[str] = None


# --- Executions ---
class WorkflowExecutionStartDto(BaseModel):
    workflowId: Optional[str] = None
    workflowName: str = Field(..., min_length=1, max_length=150)


class WorkflowExecutionFinishDto(BaseModel):
    status: ExecutionStatus
    consoleOutput: Optional[str] = None
    errorMessage: Optional[str] = None
    durationMs: Optional[int] = None


class WorkflowExecutionGetDto(BaseModel):
    id: str
    workflowId: Optional[str] = None
    workflowName: str
    executedBy: str
    status: ExecutionStatus
    consoleOutput: Optional[str] = None
    errorMessage: Optional[str] = None
    startedAt: str
    finishedAt: Optional[str] = None
    durationMs: Optional[int] = None
