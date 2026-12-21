import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from typing import List
from urllib.parse import urlparse

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import get_conn, init_db
from app.models import (
    AgentApiCreateDto,
    AgentApiGetDto,
    AgentApiUpdateDto,
    AgentDiscoverRequestDto,
    AgentDiscoverResponseDto,
    AuthResponseDto,
    BootstrapStatusDto,
    ErrorResponseDto,
    ExecutionStatus,
    HttpProxyRequestDto,
    HttpProxyResponseDto,
    IdDeleteDto,
    LoginRequestDto,
    RegisterRequestDto,
    Role,
    UserCreateDto,
    UserGetDto,
    UserUpdateDto,
    WorkflowCreateDto,
    WorkflowExecutionFinishDto,
    WorkflowExecutionGetDto,
    WorkflowExecutionStartDto,
    WorkflowGetDto,
    WorkflowUpdateDto,
)
from app.security import (
    create_access_token,
    get_current_user,
    hash_password,
    require_admin,
    row_to_user,
    verify_password,
)

ALLOWED_HTTP_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"}
RESTRICTED_HEADERS = {"host", "content-length", "connection", "transfer-encoding"}


def now_iso() -> str:
    return datetime.now().isoformat()


def norm_opt(val: str | None) -> str | None:
    if val is None or not val.strip():
        return None
    return val.strip()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


settings = get_settings()

app = FastAPI(
    title="Run-QA API (Python)",
    version=settings.app_version,
    description="Backend Single-Tenant em Python (FastAPI + SQLite) 100% compatível com o frontend Run-QA e os agentes.",
    lifespan=lifespan,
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


# --- Public / Version / Health ---
@app.get("/api/v1/public/version", tags=["Public"])
def public_version():
    cfg = get_settings()
    return {
        "name": cfg.app_name,
        "version": cfg.app_version,
        "commit": cfg.git_commit,
        "buildTime": None,
    }


@app.get("/actuator/health", tags=["Public"])
def actuator_health():
    return {"status": "UP"}


# --- Auth & Me ---
@app.get("/api/v1/auth/bootstrap-status", response_model=BootstrapStatusDto, tags=["Auth"])
def bootstrap_status() -> BootstrapStatusDto:
    cfg = get_settings()
    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) FROM tb_users").fetchone()[0]
    first_user = count == 0
    return BootstrapStatusDto(
        registrationOpen=cfg.registration_enabled or first_user,
        firstUserBootstrap=first_user,
    )


@app.post(
    "/api/v1/auth/register",
    response_model=AuthResponseDto,
    status_code=status.HTTP_201_CREATED,
    tags=["Auth"],
)
def register(body: RegisterRequestDto) -> AuthResponseDto:
    cfg = get_settings()
    username = body.username.strip()
    if not username:
        raise HTTPException(status_code=400, detail="Nome de usuário é obrigatório.")

    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) FROM tb_users").fetchone()[0]
        first_user = count == 0
        if not cfg.registration_enabled and not first_user:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="O cadastro público está desativado. Solicite acesso a um administrador.",
            )

        existing = conn.execute("SELECT id FROM tb_users WHERE username = ?", (username,)).fetchone()
        if existing is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"O nome de usuário '{username}' já está em uso.",
            )

        uid = str(uuid.uuid4())
        ts = now_iso()
        role = Role.ADMIN if first_user else Role.COMMON
        conn.execute(
            """
            INSERT INTO tb_users (id, username, password, full_name, role, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (uid, username, hash_password(body.password), norm_opt(body.fullName), role.value, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()

    user = row_to_user(row)
    return AuthResponseDto(user=user, token=create_access_token(user), expiresIn=cfg.jwt_expiration_ms)


@app.post("/api/v1/auth/login", response_model=AuthResponseDto, tags=["Auth"])
def login(body: LoginRequestDto) -> AuthResponseDto:
    cfg = get_settings()
    username = body.username.strip()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE username = ?", (username,)).fetchone()

    if row is None or not bool(row["active"]) or not verify_password(body.password, row["password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuário ou senha inválidos.",
        )

    user = row_to_user(row)
    return AuthResponseDto(user=user, token=create_access_token(user), expiresIn=cfg.jwt_expiration_ms)


@app.get("/api/v1/me", response_model=UserGetDto, tags=["Auth"])
def me(user: UserGetDto = Depends(get_current_user)) -> UserGetDto:
    return user


# --- Users (ADMIN only) ---
@app.get("/api/v1/users", response_model=List[UserGetDto], tags=["Users"])
def list_users(_admin: UserGetDto = Depends(require_admin)) -> List[UserGetDto]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_users ORDER BY LOWER(username) ASC").fetchall()
    return [row_to_user(r) for r in rows]


@app.post(
    "/api/v1/users",
    response_model=UserGetDto,
    status_code=status.HTTP_201_CREATED,
    tags=["Users"],
)
def create_user(body: UserCreateDto, _admin: UserGetDto = Depends(require_admin)) -> UserGetDto:
    username = body.username.strip()
    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_users WHERE username = ?", (username,)).fetchone():
            raise HTTPException(status_code=409, detail=f"O nome de usuário '{username}' já está em uso.")
        uid = str(uuid.uuid4())
        ts = now_iso()
        role = (body.role or Role.COMMON).value
        conn.execute(
            """
            INSERT INTO tb_users (id, username, password, full_name, role, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (uid, username, hash_password(body.password), norm_opt(body.fullName), role, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()
    return row_to_user(row)


@app.put("/api/v1/users", response_model=UserGetDto, tags=["Users"])
def update_user(body: UserUpdateDto, _admin: UserGetDto = Depends(require_admin)) -> UserGetDto:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (body.id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado.")

        username = row["username"]
        if body.username is not None and body.username.strip():
            new_u = body.username.strip()
            if new_u.lower() != username.lower():
                if conn.execute("SELECT id FROM tb_users WHERE username = ?", (new_u,)).fetchone():
                    raise HTTPException(status_code=409, detail=f"O nome de usuário '{new_u}' já está em uso.")
            username = new_u

        password = hash_password(body.password) if (body.password and body.password.strip()) else row["password"]
        full_name = norm_opt(body.fullName) if body.fullName is not None else row["full_name"]
        role = body.role.value if body.role is not None else row["role"]
        active = int(body.active) if body.active is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_users
               SET username = ?, password = ?, full_name = ?, role = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (username, password, full_name, role, active, ts, body.id),
        )
        updated = conn.execute("SELECT * FROM tb_users WHERE id = ?", (body.id,)).fetchone()
    return row_to_user(updated)


@app.delete("/api/v1/users", status_code=status.HTTP_204_NO_CONTENT, tags=["Users"])
def delete_user(body: IdDeleteDto, _admin: UserGetDto = Depends(require_admin)) -> Response:
    with get_conn() as conn:
        row = conn.execute("SELECT id FROM tb_users WHERE id = ?", (body.id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado.")
        conn.execute("DELETE FROM tb_users WHERE id = ?", (body.id,))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Agent APIs ---
def row_to_agent(row) -> AgentApiGetDto:
    return AgentApiGetDto(
        id=row["id"],
        name=row["name"],
        url=row["url"],
        port=row["port"],
        description=row["description"],
        active=bool(row["active"]),
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


@app.get("/api/v1/agent-apis", response_model=List[AgentApiGetDto], tags=["Agent APIs"])
def list_agent_apis(_user: UserGetDto = Depends(get_current_user)) -> List[AgentApiGetDto]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_agent_apis ORDER BY LOWER(name) ASC").fetchall()
    return [row_to_agent(r) for r in rows]


@app.post("/api/v1/agent-apis/discover", response_model=AgentDiscoverResponseDto, tags=["Agent APIs"])
def discover_agent_api(
    body: AgentDiscoverRequestDto,
    _user: UserGetDto = Depends(get_current_user),
) -> AgentDiscoverResponseDto:
    raw = body.url.strip()
    with_scheme = raw if (raw.startswith("http://") or raw.startswith("https://")) else f"http://{raw}"
    parsed = urlparse(with_scheme)
    if not parsed.hostname:
        return AgentDiscoverResponseDto(
            reachable=False, statusCode=None, resolvedUrl=raw, message="URL inválida: Host não identificado."
        )
    final_port = body.port if body.port is not None else parsed.port
    port_part = f":{final_port}" if final_port else ""
    path = parsed.path if parsed.path else "/"
    query = f"?{parsed.query}" if parsed.query else ""
    resolved_url = f"{parsed.scheme}://{parsed.hostname}{port_part}{path}{query}"

    try:
        with httpx.Client(timeout=4.0, follow_redirects=True) as client:
            resp = client.get(resolved_url)
        return AgentDiscoverResponseDto(
            reachable=True,
            statusCode=resp.status_code,
            resolvedUrl=resolved_url,
            message=f"Conexão estabelecida com resposta HTTP {resp.status_code}.",
        )
    except Exception as exc:
        return AgentDiscoverResponseDto(
            reachable=False,
            statusCode=None,
            resolvedUrl=resolved_url,
            message=f"Não foi possível conectar ao agente: {exc}",
        )


@app.post(
    "/api/v1/agent-apis",
    response_model=AgentApiGetDto,
    status_code=status.HTTP_201_CREATED,
    tags=["Agent APIs"],
)
def create_agent_api(body: AgentApiCreateDto, _admin: UserGetDto = Depends(require_admin)) -> AgentApiGetDto:
    name = body.name.strip()
    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_agent_apis WHERE name = ?", (name,)).fetchone():
            raise HTTPException(
                status_code=400, detail=f"Já existe uma API Agente cadastrada com o nome '{name}'."
            )
        aid = str(uuid.uuid4())
        ts = now_iso()
        active = 1 if (body.active is None or body.active) else 0
        conn.execute(
            """
            INSERT INTO tb_agent_apis (id, name, url, port, description, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (aid, name, body.url.strip(), body.port, norm_opt(body.description), active, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (aid,)).fetchone()
    return row_to_agent(row)


@app.put("/api/v1/agent-apis", response_model=AgentApiGetDto, tags=["Agent APIs"])
def update_agent_api(body: AgentApiUpdateDto, _admin: UserGetDto = Depends(require_admin)) -> AgentApiGetDto:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (body.id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="API Agente não encontrada.")

        name = row["name"]
        if body.name is not None and body.name.strip():
            new_n = body.name.strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_agent_apis WHERE name = ?", (new_n,)).fetchone():
                    raise HTTPException(
                        status_code=400, detail=f"Já existe uma API Agente cadastrada com o nome '{new_n}'."
                    )
            name = new_n

        url = body.url.strip() if (body.url is not None and body.url.strip()) else row["url"]
        port = body.port if body.port is not None else row["port"]
        desc = norm_opt(body.description) if body.description is not None else row["description"]
        active = int(body.active) if body.active is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_agent_apis
               SET name = ?, url = ?, port = ?, description = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, url, port, desc, active, ts, body.id),
        )
        updated = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (body.id,)).fetchone()
    return row_to_agent(updated)


@app.delete("/api/v1/agent-apis", status_code=status.HTTP_204_NO_CONTENT, tags=["Agent APIs"])
def delete_agent_api(body: IdDeleteDto, _admin: UserGetDto = Depends(require_admin)) -> Response:
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_agent_apis WHERE id = ?", (body.id,)).fetchone():
            raise HTTPException(status_code=404, detail="API Agente não encontrada.")
        conn.execute("DELETE FROM tb_agent_apis WHERE id = ?", (body.id,))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Workflows & HTTP Proxy ---
def row_to_workflow(row) -> WorkflowGetDto:
    return WorkflowGetDto(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        nodesJson=row["nodes_json"],
        active=bool(row["active"]),
        createdBy=row["created_by"],
        createdAt=row["created_at"],
        updatedAt=row["updated_at"],
    )


@app.get("/api/v1/workflows", response_model=List[WorkflowGetDto], tags=["Workflows"])
def list_workflows(_user: UserGetDto = Depends(get_current_user)) -> List[WorkflowGetDto]:
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_workflows ORDER BY updated_at DESC").fetchall()
    return [row_to_workflow(r) for r in rows]


@app.post(
    "/api/v1/workflows",
    response_model=WorkflowGetDto,
    status_code=status.HTTP_201_CREATED,
    tags=["Workflows"],
)
def create_workflow(body: WorkflowCreateDto, user: UserGetDto = Depends(get_current_user)) -> WorkflowGetDto:
    name = body.name.strip()
    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_workflows WHERE name = ?", (name,)).fetchone():
            raise HTTPException(
                status_code=400, detail=f"Já existe um workflow cadastrado com o nome '{name}'."
            )
        wid = str(uuid.uuid4())
        ts = now_iso()
        active = 1 if (body.active is None or body.active) else 0
        conn.execute(
            """
            INSERT INTO tb_workflows (id, name, description, nodes_json, active, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (wid, name, norm_opt(body.description), body.nodesJson, active, user.username, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (wid,)).fetchone()
    return row_to_workflow(row)


@app.put("/api/v1/workflows", response_model=WorkflowGetDto, tags=["Workflows"])
def update_workflow(body: WorkflowUpdateDto, _user: UserGetDto = Depends(get_current_user)) -> WorkflowGetDto:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (body.id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Workflow não encontrado.")

        name = row["name"]
        if body.name is not None and body.name.strip():
            new_n = body.name.strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_workflows WHERE name = ?", (new_n,)).fetchone():
                    raise HTTPException(
                        status_code=400, detail=f"Já existe um workflow cadastrado com o nome '{new_n}'."
                    )
            name = new_n

        desc = norm_opt(body.description) if body.description is not None else row["description"]
        nodes_json = body.nodesJson if (body.nodesJson is not None and body.nodesJson.strip()) else row["nodes_json"]
        active = int(body.active) if body.active is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_workflows
               SET name = ?, description = ?, nodes_json = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, desc, nodes_json, active, ts, body.id),
        )
        updated = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (body.id,)).fetchone()
    return row_to_workflow(updated)


@app.delete("/api/v1/workflows", status_code=status.HTTP_204_NO_CONTENT, tags=["Workflows"])
def delete_workflow(body: IdDeleteDto, _user: UserGetDto = Depends(get_current_user)) -> Response:
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_workflows WHERE id = ?", (body.id,)).fetchone():
            raise HTTPException(status_code=404, detail="Workflow não encontrado.")
        conn.execute("DELETE FROM tb_workflows WHERE id = ?", (body.id,))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/v1/workflows/http-request", response_model=HttpProxyResponseDto, tags=["Workflows"])
def execute_http_proxy(
    body: HttpProxyRequestDto,
    _user: UserGetDto = Depends(get_current_user),
) -> HttpProxyResponseDto:
    start = time.monotonic()
    method = body.method.strip().upper()
    if method not in ALLOWED_HTTP_METHODS:
        return HttpProxyResponseDto(
            success=False, statusCode=None, responseBody="", durationMs=0, error=f"Método não suportado: {method}"
        )

    raw = body.url.strip()
    url = raw if (raw.startswith("http://") or raw.startswith("https://")) else f"https://{raw}"
    parsed = urlparse(url)
    if not parsed.hostname:
        return HttpProxyResponseDto(
            success=False, statusCode=None, responseBody="", durationMs=0, error="URL inválida."
        )

    headers = {}
    if body.headers:
        for k, v in body.headers.items():
            if k and k.strip().lower() not in RESTRICTED_HEADERS and v is not None:
                headers[k.strip()] = str(v)

    timeout = float(body.timeoutSeconds or 30)
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True) as client:
            content = body.body.encode("utf-8") if (body.body and method not in {"GET", "HEAD"}) else None
            resp = client.request(method, url, headers=headers, content=content)
        duration = int((time.monotonic() - start) * 1000)
        return HttpProxyResponseDto(
            success=True,
            statusCode=resp.status_code,
            responseBody=resp.text,
            durationMs=duration,
            error=None,
        )
    except Exception as exc:
        duration = int((time.monotonic() - start) * 1000)
        return HttpProxyResponseDto(
            success=False,
            statusCode=None,
            responseBody="",
            durationMs=duration,
            error=f"Falha na requisição HTTP: {exc}",
        )


# --- Workflow Executions (Global Audit History) ---
def row_to_execution(row) -> WorkflowExecutionGetDto:
    return WorkflowExecutionGetDto(
        id=row["id"],
        workflowId=row["workflow_id"],
        workflowName=row["workflow_name"],
        executedBy=row["executed_by"],
        status=ExecutionStatus(row["status"]),
        consoleOutput=row["console_output"],
        errorMessage=row["error_message"],
        startedAt=row["started_at"],
        finishedAt=row["finished_at"],
        durationMs=row["duration_ms"],
    )


@app.get("/api/v1/executions", response_model=List[WorkflowExecutionGetDto], tags=["Executions"])
def list_executions(_user: UserGetDto = Depends(get_current_user)) -> List[WorkflowExecutionGetDto]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM tb_workflow_executions ORDER BY started_at DESC LIMIT 200"
        ).fetchall()
    return [row_to_execution(r) for r in rows]


@app.post(
    "/api/v1/executions",
    response_model=WorkflowExecutionGetDto,
    status_code=status.HTTP_201_CREATED,
    tags=["Executions"],
)
def start_execution(
    body: WorkflowExecutionStartDto,
    user: UserGetDto = Depends(get_current_user),
) -> WorkflowExecutionGetDto:
    eid = str(uuid.uuid4())
    ts = now_iso()
    with get_conn() as conn:
        wf_id = body.workflowId
        if wf_id and not conn.execute("SELECT id FROM tb_workflows WHERE id = ?", (wf_id,)).fetchone():
            wf_id = None
        conn.execute(
            """
            INSERT INTO tb_workflow_executions
                (id, workflow_id, workflow_name, executed_by, status, started_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (eid, wf_id, body.workflowName.strip(), user.username, ExecutionStatus.RUNNING.value, ts, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (eid,)).fetchone()
    return row_to_execution(row)


@app.put("/api/v1/executions/{execution_id}/finish", response_model=WorkflowExecutionGetDto, tags=["Executions"])
def finish_execution(
    execution_id: str,
    body: WorkflowExecutionFinishDto,
    _user: UserGetDto = Depends(get_current_user),
) -> WorkflowExecutionGetDto:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (execution_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Execução não encontrada.")
        ts = now_iso()
        duration = body.durationMs
        if duration is None:
            try:
                started = datetime.fromisoformat(row["started_at"])
                duration = max(0, int((datetime.now() - started).total_seconds() * 1000))
            except ValueError:
                duration = 0
        conn.execute(
            """
            UPDATE tb_workflow_executions
               SET status = ?, console_output = ?, error_message = ?,
                   finished_at = ?, duration_ms = ?, updated_at = ?
             WHERE id = ?
            """,
            (body.status.value, body.consoleOutput, body.errorMessage, ts, duration, ts, execution_id),
        )
        updated = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (execution_id,)).fetchone()
    return row_to_execution(updated)
