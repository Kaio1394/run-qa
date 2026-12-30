#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Run-QA Backend — Versão Zero-Dependências (Python 3.6+ Standard Library + SQLite)
- Sem pip, sem venv, sem wheels, sem acesso à internet, sem banco externo.
- 100% compatível com Python 3.6.8+ (RHEL 8/9, CentOS, Ubuntu, Debian, Windows).
- Mesmos endpoints, JWT HS256 compartilhado com os agentes e contratos JSON do frontend Run-QA.
"""

import base64
import datetime
import hashlib
import hmac
import json
import os
import platform
import sqlite3
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib import error as urllib_error
from urllib import request as urllib_request
from urllib.parse import urlparse


APP_NAME = "run-qa-api-python"
APP_VERSION = "0.1.0"
GIT_COMMIT = os.environ.get("GIT_COMMIT", "local")
START_TIME = time.monotonic()

ALLOWED_HTTP_METHODS = set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"])
RESTRICTED_HEADERS = set(["host", "content-length", "connection", "transfer-encoding"])
VALID_ROLES = set(["ADMIN", "COMMON"])
VALID_EXEC_STATUSES = set(["RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"])

_DB_LOCK = threading.RLock()


def get_port():
    return int(os.environ.get("APP_PORT") or os.environ.get("PORT") or "8091")


def get_db_path():
    return os.environ.get("APP_DB_PATH", "./data/run_qa_db.sqlite")


def get_jwt_secret():
    return os.environ.get(
        "JWT_SECRET",
        "run-qa-default-secret-key-must-be-at-least-32-bytes-long",
    )


def get_jwt_issuer():
    return os.environ.get("JWT_ISSUER", "run-qa-api")


def get_jwt_expiration_ms():
    return int(os.environ.get("JWT_EXPIRATION", "86400000"))


def get_cors_origins():
    return os.environ.get("APP_CORS_ORIGINS") or os.environ.get("CORS_ORIGINS") or "*"


def is_registration_enabled():
    return os.environ.get("APP_REGISTRATION_ENABLED", "false").strip().lower() == "true"


def get_default_admin_username():
    return (os.environ.get("APP_ADMIN_USERNAME") or "admin").strip() or "admin"


def get_default_admin_password():
    return os.environ.get("APP_ADMIN_PASSWORD") or "admin123"


def get_default_admin_full_name():
    return (os.environ.get("APP_ADMIN_FULL_NAME") or "Administrador").strip() or "Administrador"


def now_iso():
    return datetime.datetime.now().isoformat()


def parse_iso_dt(value):
    """Python 3.6 compatible ISO datetime parser."""
    if not value:
        return None
    clean = str(value).strip()
    if clean.endswith("Z"):
        clean = clean[:-1]
    for fmt in ("%Y-%m-%dT%H:%M:%S.%f", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.datetime.strptime(clean, fmt)
        except ValueError:
            pass
    return None


def norm_opt(val):
    if val is None:
        return None
    s = str(val).strip()
    return s if s else None


# ---------------------------------------------------------------------------
# Database (SQLite3 - stdlib)
# ---------------------------------------------------------------------------
SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tb_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password TEXT NOT NULL,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'COMMON',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_role ON tb_users(role);

CREATE TABLE IF NOT EXISTS tb_agent_apis (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    url TEXT NOT NULL,
    port INTEGER,
    description TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_apis_active ON tb_agent_apis(active);

CREATE TABLE IF NOT EXISTS tb_workflows (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT,
    nodes_json TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workflows_active ON tb_workflows(active);

CREATE TABLE IF NOT EXISTS tb_workflow_executions (
    id TEXT PRIMARY KEY,
    workflow_id TEXT,
    workflow_name TEXT NOT NULL,
    executed_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'RUNNING',
    console_output TEXT,
    error_message TEXT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    duration_ms INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (workflow_id) REFERENCES tb_workflows(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_workflow_executions_started_at ON tb_workflow_executions(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_executions_executed_by ON tb_workflow_executions(executed_by);

CREATE TABLE IF NOT EXISTS tb_tibco_templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT,
    config_json TEXT NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tibco_templates_name ON tb_tibco_templates(name);

CREATE TABLE IF NOT EXISTS tb_db_connections (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    db_type TEXT NOT NULL DEFAULT 'ORACLE',
    host TEXT,
    port INTEGER,
    database_name TEXT,
    jdbc_url TEXT,
    username TEXT,
    password TEXT,
    description TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_db_connections_active ON tb_db_connections(active);

CREATE TABLE IF NOT EXISTS tb_script_cards (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL DEFAULT 'CUSTOM',
    description TEXT,
    agent_id TEXT NOT NULL,
    script_path TEXT NOT NULL,
    arguments TEXT,
    working_directory TEXT,
    timeout_seconds INTEGER NOT NULL DEFAULT 120,
    created_by TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_script_cards_name ON tb_script_cards(name);
CREATE INDEX IF NOT EXISTS idx_script_cards_agent ON tb_script_cards(agent_id);
"""


def _ensure_db_dir(db_path):
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent and not os.path.exists(parent):
        os.makedirs(parent, exist_ok=True)


def init_db():
    db_path = get_db_path()
    _ensure_db_dir(db_path)
    with _DB_LOCK:
        conn = sqlite3.connect(db_path)
        try:
            conn.executescript(SCHEMA_SQL)
            count = conn.execute("SELECT COUNT(*) FROM tb_users").fetchone()[0]
            if count == 0:
                uid = str(uuid.uuid4())
                ts = now_iso()
                admin_user = get_default_admin_username()
                admin_pass = get_default_admin_password()
                admin_name = get_default_admin_full_name()
                conn.execute(
                    """
                    INSERT INTO tb_users (id, username, password, full_name, role, active, created_at, updated_at)
                    VALUES (?, ?, ?, ?, 'ADMIN', 1, ?, ?)
                    """,
                    (uid, admin_user, hash_password(admin_pass), admin_name, ts, ts),
                )
                sys.stdout.write("[%s] Usuário ADMIN inicial criado: %s\n" % (ts, admin_user))
                sys.stdout.flush()
            conn.commit()
        finally:
            conn.close()


@contextmanager
def get_conn():
    db_path = get_db_path()
    _ensure_db_dir(db_path)
    with _DB_LOCK:
        conn = sqlite3.connect(db_path)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


# ---------------------------------------------------------------------------
# Security: PBKDF2-SHA256 Password Hashing & HS256 JWT (100% stdlib)
# ---------------------------------------------------------------------------
def hash_password(plain):
    iterations = 100000
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), salt, iterations)
    return "pbkdf2_sha256$%d$%s$%s" % (
        iterations,
        base64.b64encode(salt).decode("ascii"),
        base64.b64encode(dk).decode("ascii"),
    )


def verify_password(plain, stored_hash):
    if not plain or not stored_hash:
        return False
    if stored_hash.startswith("pbkdf2_sha256$"):
        try:
            _, iter_s, salt_b64, dk_b64 = stored_hash.split("$", 3)
            iterations = int(iter_s)
            salt = base64.b64decode(salt_b64.encode("ascii"))
            expected = base64.b64decode(dk_b64.encode("ascii"))
            actual = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), salt, iterations)
            return hmac.compare_digest(expected, actual)
        except Exception:
            return False
    # Optional fallback if legacy bcrypt hash exists and bcrypt happens to be installed
    if stored_hash.startswith("$2"):
        try:
            import bcrypt  # type: ignore
            return bcrypt.checkpw(plain.encode("utf-8"), stored_hash.encode("utf-8"))
        except Exception:
            return False
    return False


def _b64url_encode(raw_bytes):
    return base64.urlsafe_b64encode(raw_bytes).rstrip(b"=").decode("ascii")


def _b64url_decode(segment):
    rem = len(segment) % 4
    if rem:
        segment += "=" * (4 - rem)
    return base64.urlsafe_b64decode(segment.encode("ascii"))


def create_access_token(user_dict):
    now_ts = int(time.time())
    exp_ts = now_ts + int(get_jwt_expiration_ms() / 1000)
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": get_jwt_issuer(),
        "sub": user_dict["id"],
        "username": user_dict["username"],
        "role": user_dict["role"],
        "iat": now_ts,
        "exp": exp_ts,
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = (header_b64 + "." + payload_b64).encode("ascii")
    sig = hmac.new(get_jwt_secret().encode("utf-8"), signing_input, hashlib.sha256).digest()
    return header_b64 + "." + payload_b64 + "." + _b64url_encode(sig)


def decode_access_token(token):
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256":
            return None
        signing_input = (header_b64 + "." + payload_b64).encode("ascii")
        expected_sig = hmac.new(
            get_jwt_secret().encode("utf-8"),
            signing_input,
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if claims.get("iss") != get_jwt_issuer():
            return None
        exp = claims.get("exp")
        if exp is None or time.time() > float(exp):
            return None
        if not claims.get("sub"):
            return None
        return claims
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Row Mappers
# ---------------------------------------------------------------------------
def row_to_user(row):
    return {
        "id": row["id"],
        "username": row["username"],
        "fullName": row["full_name"],
        "role": row["role"],
        "active": bool(row["active"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_agent(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "url": row["url"],
        "port": row["port"],
        "description": row["description"],
        "active": bool(row["active"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_workflow(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "nodesJson": row["nodes_json"],
        "active": bool(row["active"]),
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_execution(row):
    return {
        "id": row["id"],
        "workflowId": row["workflow_id"],
        "workflowName": row["workflow_name"],
        "executedBy": row["executed_by"],
        "status": row["status"],
        "consoleOutput": row["console_output"],
        "errorMessage": row["error_message"],
        "startedAt": row["started_at"],
        "finishedAt": row["finished_at"],
        "durationMs": row["duration_ms"],
    }


def row_to_tibco_template(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "configJson": row["config_json"],
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_script_card(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "category": row["category"],
        "description": row["description"],
        "agentId": row["agent_id"],
        "scriptPath": row["script_path"],
        "arguments": row["arguments"],
        "workingDirectory": row["working_directory"],
        "timeoutSeconds": row["timeout_seconds"],
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def row_to_db_connection(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "dbType": row["db_type"],
        "host": row["host"],
        "port": row["port"],
        "databaseName": row["database_name"],
        "jdbcUrl": row["jdbc_url"],
        "username": row["username"],
        "hasPassword": bool(row["password"]),
        "description": row["description"],
        "active": bool(row["active"]),
        "createdBy": row["created_by"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


class ApiError(Exception):
    def __init__(self, status_code, message):
        super(ApiError, self).__init__(message)
        self.status_code = status_code
        self.message = message


def parse_port_opt(val):
    if val is None or val == "":
        return None
    try:
        p = int(val)
    except (TypeError, ValueError):
        raise ApiError(400, "Porta inválida.")
    if p < 1 or p > 65535:
        raise ApiError(400, "A porta deve estar entre 1 e 65535.")
    return p


# ---------------------------------------------------------------------------
# Business Handlers
# ---------------------------------------------------------------------------
def handle_bootstrap_status():
    return 200, {
        "registrationOpen": is_registration_enabled(),
        "firstUserBootstrap": False,
    }


def handle_register(body):
    if not is_registration_enabled():
        raise ApiError(403, "O cadastro público está desativado. Solicite acesso a um administrador.")

    username = str(body.get("username") or "").strip()
    password = str(body.get("password") or "")
    full_name = body.get("fullName")
    if not username or len(username) > 100:
        raise ApiError(400, "Nome de usuário é obrigatório (máx. 100 caracteres).")
    if len(password) < 6:
        raise ApiError(400, "A senha deve ter pelo menos 6 caracteres.")

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_users WHERE username = ?", (username,)).fetchone():
            raise ApiError(409, "O nome de usuário '%s' já está em uso." % username)

        uid = str(uuid.uuid4())
        ts = now_iso()
        role = "COMMON"
        conn.execute(
            """
            INSERT INTO tb_users (id, username, password, full_name, role, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (uid, username, hash_password(password), norm_opt(full_name), role, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()

    user = row_to_user(row)
    return 201, {
        "user": user,
        "token": create_access_token(user),
        "expiresIn": get_jwt_expiration_ms(),
    }


def handle_login(body):
    username = str(body.get("username") or "").strip()
    password = str(body.get("password") or "")
    if not username or not password:
        raise ApiError(400, "Usuário e senha são obrigatórios.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE username = ?", (username,)).fetchone()

    if row is None or not bool(row["active"]) or not verify_password(password, row["password"]):
        raise ApiError(401, "Usuário ou senha inválidos.")

    user = row_to_user(row)
    return 200, {
        "user": user,
        "token": create_access_token(user),
        "expiresIn": get_jwt_expiration_ms(),
    }


def handle_change_my_password(body, user):
    current_password = str(body.get("currentPassword") or "")
    new_password = str(body.get("newPassword") or "")
    if not current_password:
        raise ApiError(400, "Senha atual é obrigatória.")
    if len(new_password) < 6:
        raise ApiError(400, "A nova senha deve ter pelo menos 6 caracteres.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (user["id"],)).fetchone()
        if row is None:
            raise ApiError(404, "Usuário não encontrado.")
        if not verify_password(current_password, row["password"]):
            raise ApiError(400, "Senha atual incorreta.")
        ts = now_iso()
        conn.execute(
            "UPDATE tb_users SET password = ?, updated_at = ? WHERE id = ?",
            (hash_password(new_password), ts, user["id"]),
        )
    return 204, None


def handle_list_users():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_users ORDER BY LOWER(username) ASC").fetchall()
    return 200, [row_to_user(r) for r in rows]


def handle_create_user(body):
    username = str(body.get("username") or "").strip()
    password = str(body.get("password") or "")
    full_name = body.get("fullName")
    role = str(body.get("role") or "COMMON").strip().upper()

    if not username or len(username) > 100:
        raise ApiError(400, "Nome de usuário é obrigatório.")
    if len(password) < 6:
        raise ApiError(400, "A senha deve ter pelo menos 6 caracteres.")
    if role not in VALID_ROLES:
        raise ApiError(400, "Perfil inválido. Use ADMIN ou COMMON.")

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_users WHERE username = ?", (username,)).fetchone():
            raise ApiError(409, "O nome de usuário '%s' já está em uso." % username)
        uid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_users (id, username, password, full_name, role, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, ?)
            """,
            (uid, username, hash_password(password), norm_opt(full_name), role, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()
    return 201, row_to_user(row)


def handle_update_user(body):
    uid = str(body.get("id") or "").strip()
    if not uid:
        raise ApiError(400, "ID do usuário é obrigatório.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()
        if row is None:
            raise ApiError(404, "Usuário não encontrado.")

        username = row["username"]
        if body.get("username") is not None and str(body.get("username")).strip():
            new_u = str(body.get("username")).strip()
            if new_u.lower() != username.lower():
                if conn.execute("SELECT id FROM tb_users WHERE username = ?", (new_u,)).fetchone():
                    raise ApiError(409, "O nome de usuário '%s' já está em uso." % new_u)
            username = new_u

        raw_pass = body.get("password")
        if raw_pass is not None and str(raw_pass).strip():
            if len(str(raw_pass)) < 6:
                raise ApiError(400, "A senha deve ter pelo menos 6 caracteres.")
            password = hash_password(str(raw_pass))
        else:
            password = row["password"]

        full_name = norm_opt(body.get("fullName")) if "fullName" in body else row["full_name"]
        role = row["role"]
        if body.get("role") is not None:
            cand_role = str(body.get("role")).strip().upper()
            if cand_role not in VALID_ROLES:
                raise ApiError(400, "Perfil inválido.")
            role = cand_role
        active = int(bool(body.get("active"))) if body.get("active") is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_users
               SET username = ?, password = ?, full_name = ?, role = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (username, password, full_name, role, active, ts, uid),
        )
        updated = conn.execute("SELECT * FROM tb_users WHERE id = ?", (uid,)).fetchone()
    return 200, row_to_user(updated)


def handle_delete_user(body):
    uid = str(body.get("id") or "").strip()
    if not uid:
        raise ApiError(400, "ID do usuário é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_users WHERE id = ?", (uid,)).fetchone():
            raise ApiError(404, "Usuário não encontrado.")
        conn.execute("DELETE FROM tb_users WHERE id = ?", (uid,))
    return 204, None


def handle_list_agent_apis():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_agent_apis ORDER BY LOWER(name) ASC").fetchall()
    return 200, [row_to_agent(r) for r in rows]


def handle_discover_agent_api(body):
    raw = str(body.get("url") or "").strip()
    if not raw:
        raise ApiError(400, "URL é obrigatória.")
    port_opt = parse_port_opt(body.get("port"))
    with_scheme = raw if (raw.startswith("http://") or raw.startswith("https://")) else "http://" + raw
    parsed = urlparse(with_scheme)
    if not parsed.hostname:
        return 200, {
            "reachable": False,
            "statusCode": None,
            "resolvedUrl": raw,
            "message": "URL inválida: Host não identificado.",
        }
    final_port = port_opt if port_opt is not None else parsed.port
    port_part = ":%d" % final_port if final_port else ""
    path = parsed.path if parsed.path else "/"
    query = "?" + parsed.query if parsed.query else ""
    resolved_url = "%s://%s%s%s%s" % (parsed.scheme, parsed.hostname, port_part, path, query)

    req = urllib_request.Request(resolved_url, method="GET")
    try:
        with urllib_request.urlopen(req, timeout=4.0) as resp:
            status_code = resp.getcode()
        return 200, {
            "reachable": True,
            "statusCode": status_code,
            "resolvedUrl": resolved_url,
            "message": "Conexão estabelecida com resposta HTTP %d." % status_code,
        }
    except urllib_error.HTTPError as err:
        return 200, {
            "reachable": True,
            "statusCode": err.code,
            "resolvedUrl": resolved_url,
            "message": "Conexão estabelecida com resposta HTTP %d." % err.code,
        }
    except Exception as exc:
        return 200, {
            "reachable": False,
            "statusCode": None,
            "resolvedUrl": resolved_url,
            "message": "Não foi possível conectar ao agente: %s" % exc,
        }


def handle_create_agent_api(body):
    name = str(body.get("name") or "").strip()
    url = str(body.get("url") or "").strip()
    if not name or not url:
        raise ApiError(400, "Nome e URL da API Agente são obrigatórios.")
    port = parse_port_opt(body.get("port"))
    active = 1 if (body.get("active") is None or bool(body.get("active"))) else 0

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_agent_apis WHERE name = ?", (name,)).fetchone():
            raise ApiError(400, "Já existe uma API Agente cadastrada com o nome '%s'." % name)
        aid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_agent_apis (id, name, url, port, description, active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (aid, name, url, port, norm_opt(body.get("description")), active, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (aid,)).fetchone()
    return 201, row_to_agent(row)


def handle_update_agent_api(body):
    aid = str(body.get("id") or "").strip()
    if not aid:
        raise ApiError(400, "ID da API Agente é obrigatório.")
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (aid,)).fetchone()
        if row is None:
            raise ApiError(404, "API Agente não encontrada.")

        name = row["name"]
        if body.get("name") is not None and str(body.get("name")).strip():
            new_n = str(body.get("name")).strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_agent_apis WHERE name = ?", (new_n,)).fetchone():
                    raise ApiError(400, "Já existe uma API Agente cadastrada com o nome '%s'." % new_n)
            name = new_n

        url = str(body.get("url")).strip() if (body.get("url") is not None and str(body.get("url")).strip()) else row["url"]
        port = parse_port_opt(body.get("port")) if "port" in body else row["port"]
        desc = norm_opt(body.get("description")) if "description" in body else row["description"]
        active = int(bool(body.get("active"))) if body.get("active") is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_agent_apis
               SET name = ?, url = ?, port = ?, description = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, url, port, desc, active, ts, aid),
        )
        updated = conn.execute("SELECT * FROM tb_agent_apis WHERE id = ?", (aid,)).fetchone()
    return 200, row_to_agent(updated)


def handle_delete_agent_api(body):
    aid = str(body.get("id") or "").strip()
    if not aid:
        raise ApiError(400, "ID da API Agente é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_agent_apis WHERE id = ?", (aid,)).fetchone():
            raise ApiError(404, "API Agente não encontrada.")
        conn.execute("DELETE FROM tb_agent_apis WHERE id = ?", (aid,))
    return 204, None


def handle_list_workflows():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_workflows ORDER BY updated_at DESC").fetchall()
    return 200, [row_to_workflow(r) for r in rows]


def handle_create_workflow(body, user):
    name = str(body.get("name") or "").strip()
    nodes_json = body.get("nodesJson")
    if not name or not nodes_json or not str(nodes_json).strip():
        raise ApiError(400, "Nome e nodesJson são obrigatórios.")
    active = 1 if (body.get("active") is None or bool(body.get("active"))) else 0

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_workflows WHERE name = ?", (name,)).fetchone():
            raise ApiError(400, "Já existe um workflow cadastrado com o nome '%s'." % name)
        wid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_workflows (id, name, description, nodes_json, active, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (wid, name, norm_opt(body.get("description")), str(nodes_json), active, user["username"], ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (wid,)).fetchone()
    return 201, row_to_workflow(row)


def handle_update_workflow(body):
    wid = str(body.get("id") or "").strip()
    if not wid:
        raise ApiError(400, "ID do workflow é obrigatório.")
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (wid,)).fetchone()
        if row is None:
            raise ApiError(404, "Workflow não encontrado.")

        name = row["name"]
        if body.get("name") is not None and str(body.get("name")).strip():
            new_n = str(body.get("name")).strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_workflows WHERE name = ?", (new_n,)).fetchone():
                    raise ApiError(400, "Já existe um workflow cadastrado com o nome '%s'." % new_n)
            name = new_n

        desc = norm_opt(body.get("description")) if "description" in body else row["description"]
        nodes_json = (
            str(body.get("nodesJson"))
            if (body.get("nodesJson") is not None and str(body.get("nodesJson")).strip())
            else row["nodes_json"]
        )
        active = int(bool(body.get("active"))) if body.get("active") is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_workflows
               SET name = ?, description = ?, nodes_json = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, desc, nodes_json, active, ts, wid),
        )
        updated = conn.execute("SELECT * FROM tb_workflows WHERE id = ?", (wid,)).fetchone()
    return 200, row_to_workflow(updated)


def handle_delete_workflow(body):
    wid = str(body.get("id") or "").strip()
    if not wid:
        raise ApiError(400, "ID do workflow é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_workflows WHERE id = ?", (wid,)).fetchone():
            raise ApiError(404, "Workflow não encontrado.")
        conn.execute("DELETE FROM tb_workflows WHERE id = ?", (wid,))
    return 204, None


def handle_http_proxy(body):
    start = time.monotonic()
    method = str(body.get("method") or "").strip().upper()
    if method not in ALLOWED_HTTP_METHODS:
        return 200, {
            "success": False,
            "statusCode": None,
            "responseBody": "",
            "durationMs": 0,
            "error": "Método não suportado: " + method,
        }

    raw = str(body.get("url") or "").strip()
    if not raw:
        return 200, {
            "success": False,
            "statusCode": None,
            "responseBody": "",
            "durationMs": 0,
            "error": "URL inválida.",
        }
    url = raw if (raw.startswith("http://") or raw.startswith("https://")) else "https://" + raw
    parsed = urlparse(url)
    if not parsed.hostname:
        return 200, {
            "success": False,
            "statusCode": None,
            "responseBody": "",
            "durationMs": 0,
            "error": "URL inválida.",
        }

    headers = {}
    req_headers = body.get("headers")
    if isinstance(req_headers, dict):
        for k, v in req_headers.items():
            if k and str(k).strip().lower() not in RESTRICTED_HEADERS and v is not None:
                headers[str(k).strip()] = str(v)

    timeout = float(body.get("timeoutSeconds") or 30)
    if timeout < 1:
        timeout = 1.0
    elif timeout > 120:
        timeout = 120.0

    raw_body = body.get("body")
    data = None
    if raw_body is not None and method not in ("GET", "HEAD"):
        data = str(raw_body).encode("utf-8")

    req = urllib_request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            resp_bytes = resp.read()
            status_code = resp.getcode()
        duration = int((time.monotonic() - start) * 1000)
        return 200, {
            "success": True,
            "statusCode": status_code,
            "responseBody": resp_bytes.decode("utf-8", errors="replace"),
            "durationMs": duration,
            "error": None,
        }
    except urllib_error.HTTPError as err:
        resp_bytes = err.read() if err.fp else b""
        duration = int((time.monotonic() - start) * 1000)
        return 200, {
            "success": True,
            "statusCode": err.code,
            "responseBody": resp_bytes.decode("utf-8", errors="replace"),
            "durationMs": duration,
            "error": None,
        }
    except Exception as exc:
        duration = int((time.monotonic() - start) * 1000)
        return 200, {
            "success": False,
            "statusCode": None,
            "responseBody": "",
            "durationMs": duration,
            "error": "Falha na requisição HTTP: %s" % exc,
        }


def handle_list_executions():
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM tb_workflow_executions ORDER BY started_at DESC LIMIT 200"
        ).fetchall()
    return 200, [row_to_execution(r) for r in rows]


def handle_start_execution(body, user):
    wf_name = str(body.get("workflowName") or "").strip()
    if not wf_name:
        raise ApiError(400, "workflowName é obrigatório.")
    wf_id = norm_opt(body.get("workflowId"))
    eid = str(uuid.uuid4())
    ts = now_iso()

    with get_conn() as conn:
        if wf_id and not conn.execute("SELECT id FROM tb_workflows WHERE id = ?", (wf_id,)).fetchone():
            wf_id = None
        conn.execute(
            """
            INSERT INTO tb_workflow_executions
                (id, workflow_id, workflow_name, executed_by, status, started_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (eid, wf_id, wf_name, user["username"], "RUNNING", ts, ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (eid,)).fetchone()
    return 201, row_to_execution(row)


def handle_finish_execution(execution_id, body):
    status_val = str(body.get("status") or "").strip().upper()
    if status_val not in VALID_EXEC_STATUSES:
        raise ApiError(400, "Status de execução inválido.")

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (execution_id,)).fetchone()
        if row is None:
            raise ApiError(404, "Execução não encontrada.")

        ts = now_iso()
        duration = body.get("durationMs")
        if duration is None:
            started = parse_iso_dt(row["started_at"])
            if started is not None:
                duration = max(0, int((datetime.datetime.now() - started).total_seconds() * 1000))
            else:
                duration = 0
        else:
            duration = int(duration)

        conn.execute(
            """
            UPDATE tb_workflow_executions
               SET status = ?, console_output = ?, error_message = ?,
                   finished_at = ?, duration_ms = ?, updated_at = ?
             WHERE id = ?
            """,
            (
                status_val,
                body.get("consoleOutput"),
                body.get("errorMessage"),
                ts,
                duration,
                ts,
                execution_id,
            ),
        )
        updated = conn.execute("SELECT * FROM tb_workflow_executions WHERE id = ?", (execution_id,)).fetchone()
    return 200, row_to_execution(updated)


def _validate_json_string(raw):
    try:
        json.loads(raw)
    except Exception:
        raise ApiError(400, "O conteúdo de configJson não é um JSON válido.")


def handle_list_tibco_templates():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_tibco_templates ORDER BY updated_at DESC").fetchall()
    return 200, [row_to_tibco_template(r) for r in rows]


def handle_create_tibco_template(body, user):
    name = str(body.get("name") or "").strip()
    config_json = str(body.get("configJson") or "").strip()
    if not name or len(name) > 150:
        raise ApiError(400, "Nome do template é obrigatório (máx. 150 caracteres).")
    if not config_json:
        raise ApiError(400, "O JSON de configuração do template é obrigatório.")
    _validate_json_string(config_json)

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_tibco_templates WHERE name = ?", (name,)).fetchone():
            raise ApiError(400, "Já existe um template TIBCO cadastrado com o nome '%s'." % name)
        tid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_tibco_templates (id, name, description, config_json, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (tid, name, norm_opt(body.get("description")), config_json, user["username"], ts, ts),
        )
        row = conn.execute("SELECT * FROM tb_tibco_templates WHERE id = ?", (tid,)).fetchone()
    return 201, row_to_tibco_template(row)


def handle_update_tibco_template(body):
    tid = str(body.get("id") or "").strip()
    if not tid:
        raise ApiError(400, "ID do template é obrigatório.")
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_tibco_templates WHERE id = ?", (tid,)).fetchone()
        if row is None:
            raise ApiError(404, "Template TIBCO não encontrado.")

        name = row["name"]
        if body.get("name") is not None and str(body.get("name")).strip():
            new_n = str(body.get("name")).strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_tibco_templates WHERE name = ?", (new_n,)).fetchone():
                    raise ApiError(400, "Já existe um template TIBCO cadastrado com o nome '%s'." % new_n)
            name = new_n

        desc = norm_opt(body.get("description")) if "description" in body else row["description"]
        config_json = row["config_json"]
        if body.get("configJson") is not None and str(body.get("configJson")).strip():
            cand = str(body.get("configJson")).strip()
            _validate_json_string(cand)
            config_json = cand
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_tibco_templates
               SET name = ?, description = ?, config_json = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, desc, config_json, ts, tid),
        )
        updated = conn.execute("SELECT * FROM tb_tibco_templates WHERE id = ?", (tid,)).fetchone()
    return 200, row_to_tibco_template(updated)


def handle_delete_tibco_template(body):
    tid = str(body.get("id") or "").strip()
    if not tid:
        raise ApiError(400, "ID do template é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_tibco_templates WHERE id = ?", (tid,)).fetchone():
            raise ApiError(404, "Template TIBCO não encontrado.")
        conn.execute("DELETE FROM tb_tibco_templates WHERE id = ?", (tid,))
    return 204, None


def _norm_script_category(val):
    raw = str(val or "").strip().upper()
    if raw in ("START", "STOP", "CLEANUP", "RESTART", "CUSTOM"):
        return raw
    return "CUSTOM"


def handle_list_script_cards():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_script_cards ORDER BY updated_at DESC").fetchall()
    return 200, [row_to_script_card(r) for r in rows]


def handle_create_script_card(body, user):
    name = str(body.get("name") or "").strip()
    agent_id = str(body.get("agentId") or "").strip()
    script_path = str(body.get("scriptPath") or "").strip()
    if not name or len(name) > 150:
        raise ApiError(400, "Nome do card é obrigatório (máx. 150 caracteres).")
    if not agent_id:
        raise ApiError(400, "Selecione um Agente API.")
    if not script_path or len(script_path) > 500:
        raise ApiError(400, "Caminho do script .sh é obrigatório (máx. 500 caracteres).")

    category = _norm_script_category(body.get("category"))
    timeout_seconds = body.get("timeoutSeconds")
    if timeout_seconds is None:
        timeout_seconds = 120
    else:
        try:
            timeout_seconds = max(1, min(3600, int(timeout_seconds)))
        except Exception:
            timeout_seconds = 120

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_script_cards WHERE name = ?", (name,)).fetchone():
            raise ApiError(400, "Já existe um card cadastrado com o nome '%s'." % name)
        cid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_script_cards
              (id, name, category, description, agent_id, script_path, arguments, working_directory, timeout_seconds, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cid,
                name,
                category,
                norm_opt(body.get("description")),
                agent_id,
                script_path,
                norm_opt(body.get("arguments")),
                norm_opt(body.get("workingDirectory")),
                timeout_seconds,
                user["username"],
                ts,
                ts,
            ),
        )
        row = conn.execute("SELECT * FROM tb_script_cards WHERE id = ?", (cid,)).fetchone()
    return 201, row_to_script_card(row)


def handle_update_script_card(body):
    cid = str(body.get("id") or "").strip()
    if not cid:
        raise ApiError(400, "ID do card é obrigatório.")
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_script_cards WHERE id = ?", (cid,)).fetchone()
        if row is None:
            raise ApiError(404, "Card de script não encontrado.")

        name = row["name"]
        if body.get("name") is not None and str(body.get("name")).strip():
            new_n = str(body.get("name")).strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_script_cards WHERE name = ?", (new_n,)).fetchone():
                    raise ApiError(400, "Já existe um card cadastrado com o nome '%s'." % new_n)
            name = new_n

        category = _norm_script_category(body.get("category")) if body.get("category") is not None else row["category"]
        desc = norm_opt(body.get("description")) if "description" in body else row["description"]
        agent_id = str(body.get("agentId")).strip() if body.get("agentId") else row["agent_id"]
        script_path = str(body.get("scriptPath")).strip() if (body.get("scriptPath") is not None and str(body.get("scriptPath")).strip()) else row["script_path"]
        arguments = norm_opt(body.get("arguments")) if "arguments" in body else row["arguments"]
        working_dir = norm_opt(body.get("workingDirectory")) if "workingDirectory" in body else row["working_directory"]
        timeout_seconds = row["timeout_seconds"]
        if body.get("timeoutSeconds") is not None:
            try:
                timeout_seconds = max(1, min(3600, int(body.get("timeoutSeconds"))))
            except Exception:
                pass
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_script_cards
               SET name = ?, category = ?, description = ?, agent_id = ?, script_path = ?,
                   arguments = ?, working_directory = ?, timeout_seconds = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, category, desc, agent_id, script_path, arguments, working_dir, timeout_seconds, ts, cid),
        )
        updated = conn.execute("SELECT * FROM tb_script_cards WHERE id = ?", (cid,)).fetchone()
    return 200, row_to_script_card(updated)


def handle_delete_script_card(body):
    cid = str(body.get("id") or "").strip()
    if not cid:
        raise ApiError(400, "ID do card é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_script_cards WHERE id = ?", (cid,)).fetchone():
            raise ApiError(404, "Card de script não encontrado.")
        conn.execute("DELETE FROM tb_script_cards WHERE id = ?", (cid,))
    return 204, None


def handle_list_db_connections():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM tb_db_connections ORDER BY LOWER(name) ASC").fetchall()
    return 200, [row_to_db_connection(r) for r in rows]


def handle_create_db_connection(body, user):
    name = str(body.get("name") or "").strip()
    if not name or len(name) > 150:
        raise ApiError(400, "Nome da conexão é obrigatório.")
    db_type = str(body.get("dbType") or "ORACLE").strip().upper()
    port = parse_port_opt(body.get("port"))
    active = 1 if (body.get("active") is None or bool(body.get("active"))) else 0

    with get_conn() as conn:
        if conn.execute("SELECT id FROM tb_db_connections WHERE name = ?", (name,)).fetchone():
            raise ApiError(400, "Já existe uma conexão de banco cadastrada com o nome '%s'." % name)
        cid = str(uuid.uuid4())
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO tb_db_connections
                (id, name, db_type, host, port, database_name, jdbc_url, username, password, description, active, created_by, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cid,
                name,
                db_type,
                norm_opt(body.get("host")),
                port,
                norm_opt(body.get("databaseName")),
                norm_opt(body.get("jdbcUrl")),
                norm_opt(body.get("username")),
                body.get("password"),
                norm_opt(body.get("description")),
                active,
                user["username"],
                ts,
                ts,
            ),
        )
        row = conn.execute("SELECT * FROM tb_db_connections WHERE id = ?", (cid,)).fetchone()
    return 201, row_to_db_connection(row)


def handle_update_db_connection(body):
    cid = str(body.get("id") or "").strip()
    if not cid:
        raise ApiError(400, "ID da conexão é obrigatório.")
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM tb_db_connections WHERE id = ?", (cid,)).fetchone()
        if row is None:
            raise ApiError(404, "Conexão de banco não encontrada.")
        name = row["name"]
        if body.get("name") is not None and str(body.get("name")).strip():
            new_n = str(body.get("name")).strip()
            if new_n.lower() != name.lower():
                if conn.execute("SELECT id FROM tb_db_connections WHERE name = ?", (new_n,)).fetchone():
                    raise ApiError(400, "Já existe uma conexão de banco cadastrada com o nome '%s'." % new_n)
            name = new_n
        db_type = str(body.get("dbType")).strip().upper() if (body.get("dbType") and str(body.get("dbType")).strip()) else row["db_type"]
        host = norm_opt(body.get("host")) if "host" in body else row["host"]
        port = parse_port_opt(body.get("port")) if "port" in body else row["port"]
        db_name = norm_opt(body.get("databaseName")) if "databaseName" in body else row["database_name"]
        jdbc_url = norm_opt(body.get("jdbcUrl")) if "jdbcUrl" in body else row["jdbc_url"]
        username = norm_opt(body.get("username")) if "username" in body else row["username"]
        password = body.get("password") if (body.get("password") is not None and str(body.get("password")) != "") else row["password"]
        desc = norm_opt(body.get("description")) if "description" in body else row["description"]
        active = int(bool(body.get("active"))) if body.get("active") is not None else row["active"]
        ts = now_iso()

        conn.execute(
            """
            UPDATE tb_db_connections
               SET name = ?, db_type = ?, host = ?, port = ?, database_name = ?, jdbc_url = ?,
                   username = ?, password = ?, description = ?, active = ?, updated_at = ?
             WHERE id = ?
            """,
            (name, db_type, host, port, db_name, jdbc_url, username, password, desc, active, ts, cid),
        )
        updated = conn.execute("SELECT * FROM tb_db_connections WHERE id = ?", (cid,)).fetchone()
    return 200, row_to_db_connection(updated)


def handle_delete_db_connection(body):
    cid = str(body.get("id") or "").strip()
    if not cid:
        raise ApiError(400, "ID da conexão é obrigatório.")
    with get_conn() as conn:
        if not conn.execute("SELECT id FROM tb_db_connections WHERE id = ?", (cid,)).fetchone():
            raise ApiError(404, "Conexão de banco não encontrada.")
        conn.execute("DELETE FROM tb_db_connections WHERE id = ?", (cid,))
    return 204, None


def handle_test_db_connection(_body):
    return 200, {
        "reachable": False,
        "resolvedJdbcUrl": "",
        "durationMs": 0,
        "message": "Teste/execução Oracle/JDBC disponível nativamente no Backend Java (run-qa-api).",
    }


def handle_execute_db_query(_body):
    raise ApiError(400, "Execução de queries Oracle/JDBC está disponível nativamente no Backend Java (run-qa-api).")


# ---------------------------------------------------------------------------
# HTTP Server (Python 3.6+ ThreadingMixIn + HTTPServer)
# ---------------------------------------------------------------------------
class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class BackendRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stdout.write("[%s] %s - %s\n" % (now_iso(), self.address_string(), fmt % args))
        sys.stdout.flush()

    def _send_cors_headers(self):
        origin = self.headers.get("Origin")
        cors = get_cors_origins()
        allowed_list = [o.strip() for o in cors.split(",") if o.strip()]
        if ("*" in allowed_list or not allowed_list) and origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        elif origin and origin in allowed_list:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        else:
            self.send_header("Access-Control-Allow-Origin", allowed_list[0] if allowed_list else "*")
        self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")

    def _send_json(self, status_code, payload):
        if status_code == 204 or payload is None:
            self.send_response(status_code)
            self._send_cors_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_error_json(self, status_code, message):
        self._send_json(
            status_code,
            {"httpCode": status_code, "message": message, "timestamp": now_iso()},
        )

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            raise ApiError(400, "JSON inválido no corpo da requisição.")

    def _authenticate(self):
        auth = self.headers.get("Authorization") or ""
        if not auth.lower().startswith("bearer "):
            raise ApiError(401, "Não autenticado.")
        token = auth[7:].strip()
        claims = decode_access_token(token)
        if claims is None:
            raise ApiError(401, "Token inválido ou expirado.")
        user_id = claims.get("sub")
        with get_conn() as conn:
            row = conn.execute("SELECT * FROM tb_users WHERE id = ?", (user_id,)).fetchone()
        if row is None or not bool(row["active"]):
            raise ApiError(401, "Usuário inativo ou não encontrado.")
        return row_to_user(row)

    def _require_admin(self):
        user = self._authenticate()
        if user["role"] != "ADMIN":
            raise ApiError(403, "Você não tem permissão para esta ação.")
        return user

    def _dispatch(self, method):
        path = urlparse(self.path).path.rstrip("/") or "/"
        try:
            # Public endpoints
            if method == "GET" and path == "/api/v1/public/version":
                self._send_json(200, {
                    "name": APP_NAME,
                    "version": APP_VERSION,
                    "commit": GIT_COMMIT,
                    "buildTime": None,
                })
                return

            if method == "GET" and path in ("/actuator/health", "/api/v1/public/health"):
                self._send_json(200, {
                    "status": "UP",
                    "service": APP_NAME,
                    "version": APP_VERSION,
                    "uptimeSeconds": int(time.monotonic() - START_TIME),
                    "timestamp": now_iso(),
                })
                return

            if method == "GET" and path == "/api/v1/auth/bootstrap-status":
                code, res = handle_bootstrap_status()
                self._send_json(code, res)
                return

            if method == "POST" and path == "/api/v1/auth/register":
                code, res = handle_register(self._read_json_body())
                self._send_json(code, res)
                return

            if method == "POST" and path == "/api/v1/auth/login":
                code, res = handle_login(self._read_json_body())
                self._send_json(code, res)
                return

            # Authenticated endpoints
            if method == "GET" and path == "/api/v1/me":
                user = self._authenticate()
                self._send_json(200, user)
                return

            if method == "PUT" and path == "/api/v1/me/password":
                user = self._authenticate()
                code, res = handle_change_my_password(self._read_json_body(), user)
                self._send_json(code, res)
                return

            # Users (ADMIN only)
            if path == "/api/v1/users":
                self._require_admin()
                if method == "GET":
                    code, res = handle_list_users()
                elif method == "POST":
                    code, res = handle_create_user(self._read_json_body())
                elif method == "PUT":
                    code, res = handle_update_user(self._read_json_body())
                elif method == "DELETE":
                    code, res = handle_delete_user(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # Agent APIs
            if method == "POST" and path == "/api/v1/agent-apis/discover":
                self._authenticate()
                code, res = handle_discover_agent_api(self._read_json_body())
                self._send_json(code, res)
                return

            if path == "/api/v1/agent-apis":
                if method == "GET":
                    self._authenticate()
                    code, res = handle_list_agent_apis()
                elif method == "POST":
                    self._require_admin()
                    code, res = handle_create_agent_api(self._read_json_body())
                elif method == "PUT":
                    self._require_admin()
                    code, res = handle_update_agent_api(self._read_json_body())
                elif method == "DELETE":
                    self._require_admin()
                    code, res = handle_delete_agent_api(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # Workflows & HTTP Proxy
            if method == "POST" and path == "/api/v1/workflows/http-request":
                self._authenticate()
                code, res = handle_http_proxy(self._read_json_body())
                self._send_json(code, res)
                return

            if path == "/api/v1/workflows":
                user = self._authenticate()
                if method == "GET":
                    code, res = handle_list_workflows()
                elif method == "POST":
                    code, res = handle_create_workflow(self._read_json_body(), user)
                elif method == "PUT":
                    code, res = handle_update_workflow(self._read_json_body())
                elif method == "DELETE":
                    code, res = handle_delete_workflow(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # DB Connections
            if method == "POST" and path == "/api/v1/db-connections/test":
                self._authenticate()
                code, res = handle_test_db_connection(self._read_json_body())
                self._send_json(code, res)
                return

            if method == "POST" and path == "/api/v1/db-connections/execute":
                self._authenticate()
                code, res = handle_execute_db_query(self._read_json_body())
                self._send_json(code, res)
                return

            if path == "/api/v1/db-connections":
                user = self._authenticate()
                if method == "GET":
                    code, res = handle_list_db_connections()
                elif method == "POST":
                    code, res = handle_create_db_connection(self._read_json_body(), user)
                elif method == "PUT":
                    code, res = handle_update_db_connection(self._read_json_body())
                elif method == "DELETE":
                    code, res = handle_delete_db_connection(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # TIBCO Templates
            if path == "/api/v1/tibco-templates":
                user = self._authenticate()
                if method == "GET":
                    code, res = handle_list_tibco_templates()
                elif method == "POST":
                    code, res = handle_create_tibco_template(self._read_json_body(), user)
                elif method == "PUT":
                    code, res = handle_update_tibco_template(self._read_json_body())
                elif method == "DELETE":
                    code, res = handle_delete_tibco_template(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # Script Cards (.sh)
            if path == "/api/v1/script-cards":
                user = self._authenticate()
                if method == "GET":
                    code, res = handle_list_script_cards()
                elif method == "POST":
                    code, res = handle_create_script_card(self._read_json_body(), user)
                elif method == "PUT":
                    code, res = handle_update_script_card(self._read_json_body())
                elif method == "DELETE":
                    code, res = handle_delete_script_card(self._read_json_body())
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            # Executions
            if path == "/api/v1/executions":
                user = self._authenticate()
                if method == "GET":
                    code, res = handle_list_executions()
                elif method == "POST":
                    code, res = handle_start_execution(self._read_json_body(), user)
                else:
                    raise ApiError(405, "Método não permitido.")
                self._send_json(code, res)
                return

            if method == "PUT" and path.startswith("/api/v1/executions/") and path.endswith("/finish"):
                self._authenticate()
                exec_id = path[len("/api/v1/executions/"):-len("/finish")].strip("/")
                if exec_id and "/" not in exec_id:
                    code, res = handle_finish_execution(exec_id, self._read_json_body())
                    self._send_json(code, res)
                    return

            self._send_error_json(404, "Endpoint não encontrado: " + path)
        except ApiError as err:
            self._send_error_json(err.status_code, err.message)
        except Exception as exc:
            sys.stderr.write("[%s] Unhandled error: %s\n" % (now_iso(), exc))
            sys.stderr.flush()
            self._send_error_json(500, "Erro interno do servidor.")

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self._dispatch("GET")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")


def main():
    init_db()
    port = get_port()
    server = ThreadingHTTPServer(("0.0.0.0", port), BackendRequestHandler)
    sys.stdout.write(
        "[%s] %s v%s iniciado na porta %d (Python %s, SQLite: %s, zero dependencias)\n"
        % (now_iso(), APP_NAME, APP_VERSION, port, platform.python_version(), get_db_path())
    )
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
