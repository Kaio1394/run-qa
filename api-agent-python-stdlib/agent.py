#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Run-QA Agent — Versão Zero-Dependências (Python 3.6+ Standard Library)
- Sem pip, sem venv, sem acesso à internet, sem banco de dados.
- 100% compatível com Python 3.6.8+ (RHEL 8/9, CentOS, Ubuntu, Debian, Windows).
- Mesmos endpoints, JWT HS256 compartilhado e contratos JSON do run-qa-agent.
"""

import base64
import datetime
import hashlib
import hmac
import json
import os
import platform
import shutil
import socket
import subprocess
import sys
import threading
import time
import uuid
from collections import deque
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import urlparse


APP_NAME = "run-qa-agent-py36"
APP_VERSION = "0.1.0"
GIT_COMMIT = os.environ.get("GIT_COMMIT", "local")
START_TIME = time.monotonic()

APP_PORT = int(os.environ.get("APP_PORT") or os.environ.get("PORT") or "9043")
JWT_SECRET = os.environ.get(
    "JWT_SECRET",
    "run-qa-default-secret-key-must-be-at-least-32-bytes-long",
)
JWT_ISSUER = os.environ.get("JWT_ISSUER", "run-qa-api")
CORS_ORIGINS = os.environ.get("APP_CORS_ORIGINS") or os.environ.get("CORS_ORIGINS") or "*"
SCRIPT_SHELL = os.environ.get("AGENT_SCRIPT_SHELL", "auto")
DEFAULT_TIMEOUT = int(os.environ.get("AGENT_SCRIPT_DEFAULT_TIMEOUT", "300"))
MAX_TIMEOUT = int(os.environ.get("AGENT_SCRIPT_MAX_TIMEOUT", "1800"))
MAX_OUTPUT_BYTES = int(os.environ.get("AGENT_SCRIPT_MAX_OUTPUT_BYTES", "1048576"))
HISTORY_LIMIT = int(os.environ.get("AGENT_SCRIPT_HISTORY_LIMIT", "100"))
ALLOWED_WORKDIR = os.environ.get("AGENT_SCRIPT_ALLOWED_WORKDIR", "").strip()

TERMINAL_STATUSES = set(["SUCCEEDED", "FAILED", "TIMED_OUT", "CANCELLED"])


def now_iso():
    return datetime.datetime.now().isoformat()


def _b64url_decode(segment):
    rem = len(segment) % 4
    if rem:
        segment += "=" * (4 - rem)
    return base64.urlsafe_b64decode(segment.encode("ascii"))


def validate_jwt(token):
    """Validates HS256 JWT using Python stdlib only (hmac + hashlib)."""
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
            JWT_SECRET.encode("utf-8"),
            signing_input,
            hashlib.sha256,
        ).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None

        claims = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if claims.get("iss") != JWT_ISSUER:
            return None

        exp = claims.get("exp")
        if exp is None or time.time() > float(exp):
            return None

        sub = str(claims.get("sub", "")).strip()
        username = str(claims.get("username", "")).strip()
        role = str(claims.get("role", "")).strip()
        if not sub or not username or not role:
            return None

        return {"userId": sub, "username": username, "role": role}
    except Exception:
        return None


class ScriptExecutionJob(object):
    def __init__(self, execution_id, script, shell, working_directory, timeout_seconds, environment, requested_by):
        self.execution_id = execution_id
        self.script = script
        self.shell = shell
        self.working_directory = working_directory
        self.timeout_seconds = timeout_seconds
        self.environment = environment
        self.requested_by = requested_by

        self.created_at = datetime.datetime.now()
        self.started_at = None
        self.finished_at = None
        self.status = "QUEUED"
        self.exit_code = None
        self.truncated = False
        self.cancel_requested = False

        self._stdout_parts = []
        self._stderr_parts = []
        self._combined_parts = []
        self._current_bytes = 0
        self._process = None
        self._lock = threading.Lock()

    def mark_running(self, process):
        with self._lock:
            self._process = process
            self.started_at = datetime.datetime.now()
            self.status = "RUNNING"

    def append_line(self, is_error, line):
        text = line + "\n"
        byte_len = len(text.encode("utf-8", errors="replace"))
        with self._lock:
            if self._current_bytes + byte_len <= MAX_OUTPUT_BYTES:
                if is_error:
                    self._stderr_parts.append(text)
                else:
                    self._stdout_parts.append(text)
                self._combined_parts.append(text)
                self._current_bytes += byte_len
            else:
                self.truncated = True

    def mark_finished(self, final_status, exit_code):
        with self._lock:
            if self.status not in TERMINAL_STATUSES:
                self.status = final_status
                self.exit_code = exit_code
                self.finished_at = datetime.datetime.now()
            self._process = None

    def request_cancel(self):
        with self._lock:
            self.cancel_requested = True
            if self.status == "QUEUED":
                self.status = "CANCELLED"
                self.finished_at = datetime.datetime.now()
                return
            proc = self._process
        if proc is not None and proc.poll() is None:
            try:
                proc.kill()
            except OSError:
                pass

    def to_status_dict(self):
        with self._lock:
            duration_ms = None
            if self.started_at is not None:
                end = self.finished_at or datetime.datetime.now()
                duration_ms = int((end - self.started_at).total_seconds() * 1000)
            return {
                "executionId": self.execution_id,
                "status": self.status,
                "exitCode": self.exit_code,
                "stdout": "".join(self._stdout_parts),
                "stderr": "".join(self._stderr_parts),
                "combinedOutput": "".join(self._combined_parts),
                "truncated": self.truncated,
                "workingDirectory": self.working_directory,
                "requestedBy": self.requested_by,
                "createdAt": self.created_at.isoformat(),
                "startedAt": self.started_at.isoformat() if self.started_at else None,
                "finishedAt": self.finished_at.isoformat() if self.finished_at else None,
                "durationMs": duration_ms,
            }


class ScriptManager(object):
    def __init__(self):
        self._jobs = {}
        self._order = deque()
        self._lock = threading.Lock()

    def count_active(self):
        with self._lock:
            return sum(1 for j in self._jobs.values() if j.status in ("QUEUED", "RUNNING"))

    def submit(self, data, requested_by):
        script = data.get("script")
        if not isinstance(script, str) or not script.strip():
            return 400, {"httpCode": 400, "message": "O campo script é obrigatório.", "timestamp": now_iso()}

        timeout = data.get("timeoutSeconds")
        if timeout is None:
            timeout = DEFAULT_TIMEOUT
        try:
            timeout = int(timeout)
        except (TypeError, ValueError):
            return 400, {"httpCode": 400, "message": "timeoutSeconds inválido.", "timestamp": now_iso()}
        if timeout < 1 or timeout > MAX_TIMEOUT:
            return 400, {
                "httpCode": 400,
                "message": "timeoutSeconds deve estar entre 1 e %d." % MAX_TIMEOUT,
                "timestamp": now_iso(),
            }

        raw_workdir = data.get("workingDirectory")
        workdir = None
        if isinstance(raw_workdir, str) and raw_workdir.strip():
            wd = os.path.abspath(raw_workdir.strip())
            if not os.path.isdir(wd):
                return 400, {
                    "httpCode": 400,
                    "message": "workingDirectory inválido ou inexistente: %s" % raw_workdir,
                    "timestamp": now_iso(),
                }
            if ALLOWED_WORKDIR:
                base_real = os.path.realpath(ALLOWED_WORKDIR)
                wd_real = os.path.realpath(wd)
                if wd_real != base_real and not wd_real.startswith(base_real + os.sep):
                    return 400, {
                        "httpCode": 400,
                        "message": "workingDirectory fora do diretório permitido.",
                        "timestamp": now_iso(),
                    }
                wd = wd_real
            workdir = wd
        elif ALLOWED_WORKDIR:
            workdir = ALLOWED_WORKDIR

        env_map = data.get("environment")
        if env_map is not None and not isinstance(env_map, dict):
            env_map = None

        shell = data.get("shell")
        execution_id = str(uuid.uuid4())
        job = ScriptExecutionJob(
            execution_id=execution_id,
            script=script,
            shell=shell,
            working_directory=workdir,
            timeout_seconds=timeout,
            environment=env_map,
            requested_by=requested_by,
        )

        with self._lock:
            self._jobs[execution_id] = job
            self._order.appendleft(execution_id)
            self._evict_locked()

        t = threading.Thread(target=self._run_job, args=(job,))
        t.daemon = True
        t.start()

        return 202, {
            "executionId": execution_id,
            "status": job.status,
            "requestedBy": requested_by,
            "createdAt": job.created_at.isoformat(),
            "statusUrl": "/api/v1/scripts/" + execution_id,
            "streamUrl": "/api/v1/scripts/" + execution_id + "/stream",
        }

    def get_status(self, execution_id):
        with self._lock:
            job = self._jobs.get(execution_id)
        if job is None:
            return 404, {"httpCode": 404, "message": "Execução não encontrada: " + execution_id, "timestamp": now_iso()}
        return 200, job.to_status_dict()

    def list_recent(self):
        with self._lock:
            jobs = [self._jobs[jid] for jid in self._order if jid in self._jobs]
        return 200, [j.to_status_dict() for j in jobs]

    def cancel(self, execution_id):
        with self._lock:
            job = self._jobs.get(execution_id)
        if job is None:
            return 404, {"httpCode": 404, "message": "Execução não encontrada: " + execution_id, "timestamp": now_iso()}
        job.request_cancel()
        return 200, job.to_status_dict()

    def _evict_locked(self):
        limit = max(10, HISTORY_LIMIT)
        while len(self._order) > limit:
            oldest = self._order.pop()
            candidate = self._jobs.get(oldest)
            if candidate and candidate.status not in TERMINAL_STATUSES:
                self._order.append(oldest)
                break
            self._jobs.pop(oldest, None)

    def _resolve_command(self, requested_shell, script):
        choice = (requested_shell or SCRIPT_SHELL or "auto").strip().lower()
        is_windows = platform.system().lower().startswith("win")
        if choice in ("powershell", "pwsh"):
            return ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]
        if choice in ("cmd", "cmd.exe"):
            return ["cmd.exe", "/c", script]
        if choice in ("bash", "/bin/bash"):
            return ["/bin/bash", "-c", script]
        if choice in ("sh", "/bin/sh"):
            return ["/bin/sh", "-c", script]
        if is_windows:
            return ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]
        return ["/bin/bash", "-c", script]

    def _run_job(self, job):
        if job.cancel_requested or job.status in TERMINAL_STATUSES:
            return
        try:
            cmd = self._resolve_command(job.shell, job.script)
            env = os.environ.copy()
            if job.environment:
                for k, v in job.environment.items():
                    env[str(k)] = str(v)

            proc = subprocess.Popen(
                cmd,
                cwd=job.working_directory or None,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                universal_newlines=True,
            )
            job.mark_running(proc)

            def read_pipe(pipe, is_error):
                if pipe is None:
                    return
                try:
                    for line in pipe:
                        job.append_line(is_error, line.rstrip("\r\n"))
                except Exception:
                    pass
                finally:
                    try:
                        pipe.close()
                    except Exception:
                        pass

            t_out = threading.Thread(target=read_pipe, args=(proc.stdout, False))
            t_err = threading.Thread(target=read_pipe, args=(proc.stderr, True))
            t_out.daemon = True
            t_err.daemon = True
            t_out.start()
            t_err.start()

            try:
                proc.wait(timeout=job.timeout_seconds)
            except subprocess.TimeoutExpired:
                proc.kill()
                t_out.join(timeout=2)
                t_err.join(timeout=2)
                job.mark_finished("TIMED_OUT", None)
                return

            t_out.join(timeout=5)
            t_err.join(timeout=5)

            if job.cancel_requested:
                job.mark_finished("CANCELLED", proc.returncode)
                return

            final_status = "SUCCEEDED" if proc.returncode == 0 else "FAILED"
            job.mark_finished(final_status, proc.returncode)
        except Exception as exc:
            job.append_line(True, "Erro ao executar script: %s" % exc)
            job.mark_finished("FAILED", -1)


def execute_file_action(data):
    action = str(data.get("action") or "").strip().upper()
    raw_path = str(data.get("path") or "").strip()
    if not action or not raw_path:
        return 400, {"httpCode": 400, "message": "action e path são obrigatórios.", "timestamp": now_iso()}

    dest_raw = data.get("destinationPath")
    content = data.get("content")
    overwrite = True if data.get("overwrite") is None else bool(data.get("overwrite"))

    def ensure_parent(p):
        parent = os.path.dirname(p)
        if parent and not os.path.exists(parent):
            os.makedirs(parent, exist_ok=True)

    try:
        if action == "READ":
            if not os.path.exists(raw_path):
                return 400, {"httpCode": 400, "message": "Arquivo não encontrado: " + raw_path, "timestamp": now_iso()}
            if os.path.isdir(raw_path):
                return 400, {"httpCode": 400, "message": "O caminho informado é uma pasta: " + raw_path, "timestamp": now_iso()}
            with open(raw_path, "r", encoding="utf-8", errors="replace") as fh:
                text = fh.read()
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Arquivo lido com sucesso.", "content": text, "exists": True, "entries": None,
            }

        if action == "WRITE":
            ensure_parent(raw_path)
            body = "" if content is None else str(content)
            with open(raw_path, "w", encoding="utf-8") as fh:
                fh.write(body)
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Arquivo gravado com sucesso.", "content": body, "exists": True, "entries": None,
            }

        if action == "APPEND":
            ensure_parent(raw_path)
            body = "" if content is None else str(content)
            line = body if body.endswith("\n") else body + os.linesep
            with open(raw_path, "a", encoding="utf-8") as fh:
                fh.write(line)
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Conteúdo acrescentado ao arquivo com sucesso.", "content": body, "exists": True, "entries": None,
            }

        if action == "COPY":
            if not os.path.exists(raw_path):
                return 400, {"httpCode": 400, "message": "Origem não encontrada: " + raw_path, "timestamp": now_iso()}
            if not dest_raw or not str(dest_raw).strip():
                return 400, {"httpCode": 400, "message": "destinationPath é obrigatório.", "timestamp": now_iso()}
            dest = str(dest_raw).strip()
            if os.path.exists(dest) and not overwrite:
                return 400, {"httpCode": 400, "message": "Destino já existe: " + dest, "timestamp": now_iso()}
            ensure_parent(dest)
            if os.path.isdir(raw_path):
                if os.path.exists(dest):
                    shutil.rmtree(dest)
                shutil.copytree(raw_path, dest)
            else:
                shutil.copy2(raw_path, dest)
            return 200, {
                "success": True, "action": action, "path": dest,
                "message": "Arquivo copiado com sucesso.", "content": None, "exists": True, "entries": None,
            }

        if action == "MOVE":
            if not os.path.exists(raw_path):
                return 400, {"httpCode": 400, "message": "Origem não encontrada: " + raw_path, "timestamp": now_iso()}
            if not dest_raw or not str(dest_raw).strip():
                return 400, {"httpCode": 400, "message": "destinationPath é obrigatório.", "timestamp": now_iso()}
            dest = str(dest_raw).strip()
            if os.path.exists(dest) and not overwrite:
                return 400, {"httpCode": 400, "message": "Destino já existe: " + dest, "timestamp": now_iso()}
            ensure_parent(dest)
            shutil.move(raw_path, dest)
            return 200, {
                "success": True, "action": action, "path": dest,
                "message": "Arquivo movido com sucesso.", "content": None, "exists": True, "entries": None,
            }

        if action == "DELETE":
            if not os.path.exists(raw_path):
                return 200, {
                    "success": True, "action": action, "path": raw_path,
                    "message": "Arquivo/pasta já não existia.", "content": None, "exists": False, "entries": None,
                }
            if os.path.isdir(raw_path):
                shutil.rmtree(raw_path)
            else:
                os.unlink(raw_path)
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Removido com sucesso: " + raw_path, "content": None, "exists": False, "entries": None,
            }

        if action == "EXISTS":
            exists = os.path.exists(raw_path)
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Caminho existe." if exists else "Caminho não encontrado.",
                "content": "true" if exists else "false", "exists": exists, "entries": None,
            }

        if action == "LIST_DIR":
            if not os.path.isdir(raw_path):
                return 400, {"httpCode": 400, "message": "Diretório inválido ou inexistente: " + raw_path, "timestamp": now_iso()}
            entries = sorted(os.listdir(raw_path))
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "%d item(ns) encontrado(s)." % len(entries),
                "content": "\n".join(entries), "exists": True, "entries": entries,
            }

        if action == "MKDIR":
            os.makedirs(raw_path, exist_ok=True)
            return 200, {
                "success": True, "action": action, "path": raw_path,
                "message": "Diretório garantido com sucesso: " + raw_path, "content": None, "exists": True, "entries": None,
            }

        return 400, {"httpCode": 400, "message": "Ação não suportada: " + action, "timestamp": now_iso()}
    except OSError as exc:
        return 400, {"httpCode": 400, "message": "Erro na operação de arquivo: %s" % exc, "timestamp": now_iso()}


manager = ScriptManager()


class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class AgentRequestHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stdout.write("[%s] %s - %s\n" % (now_iso(), self.address_string(), fmt % args))
        sys.stdout.flush()

    def _send_cors_headers(self):
        origin = self.headers.get("Origin")
        if CORS_ORIGINS == "*" and origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        else:
            self.send_header("Access-Control-Allow-Origin", CORS_ORIGINS)
        self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")

    def _send_json(self, status_code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self):
        length = int(self.headers.get("Content-Length") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _authenticate(self):
        auth = self.headers.get("Authorization") or ""
        if not auth.startswith("Bearer "):
            self._send_json(401, {"httpCode": 401, "message": "Não autenticado.", "timestamp": now_iso()})
            return None
        principal = validate_jwt(auth[7:].strip())
        if principal is None:
            self._send_json(401, {"httpCode": 401, "message": "Token JWT inválido ou expirado.", "timestamp": now_iso()})
            return None
        return principal

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path.rstrip("/") or "/"

        if path == "/api/v1/public/health":
            self._send_json(200, {
                "status": "UP",
                "service": APP_NAME,
                "version": APP_VERSION,
                "hostname": socket.gethostname(),
                "osName": platform.system(),
                "osArch": platform.machine(),
                "uptimeSeconds": int(time.monotonic() - START_TIME),
                "activeExecutions": manager.count_active(),
                "timestamp": now_iso(),
            })
            return

        if path == "/api/v1/public/version":
            self._send_json(200, {
                "name": APP_NAME,
                "version": APP_VERSION,
                "commit": GIT_COMMIT,
                "buildTime": None,
            })
            return

        if path == "/actuator/health":
            self._send_json(200, {"status": "UP"})
            return

        principal = self._authenticate()
        if principal is None:
            return

        if path == "/api/v1/scripts":
            code, res = manager.list_recent()
            self._send_json(code, res)
            return

        if path.startswith("/api/v1/scripts/"):
            rest = path[len("/api/v1/scripts/"):]
            if "/" not in rest and rest:
                code, res = manager.get_status(rest)
                self._send_json(code, res)
                return

        self._send_json(404, {"httpCode": 404, "message": "Endpoint não encontrado: " + path, "timestamp": now_iso()})

    def do_POST(self):
        path = urlparse(self.path).path.rstrip("/") or "/"
        principal = self._authenticate()
        if principal is None:
            return

        try:
            body = self._read_json_body()
        except Exception:
            self._send_json(400, {"httpCode": 400, "message": "JSON inválido no corpo da requisição.", "timestamp": now_iso()})
            return

        if path == "/api/v1/scripts/execute":
            code, res = manager.submit(body, principal["username"])
            self._send_json(code, res)
            return

        if path == "/api/v1/files/action":
            code, res = execute_file_action(body)
            self._send_json(code, res)
            return

        if path.startswith("/api/v1/scripts/") and path.endswith("/cancel"):
            exec_id = path[len("/api/v1/scripts/"):-len("/cancel")].strip("/")
            if exec_id:
                code, res = manager.cancel(exec_id)
                self._send_json(code, res)
                return

        self._send_json(404, {"httpCode": 404, "message": "Endpoint não encontrado: " + path, "timestamp": now_iso()})


def main():
    server = ThreadingHTTPServer(("0.0.0.0", APP_PORT), AgentRequestHandler)
    sys.stdout.write(
        "[%s] %s v%s iniciado na porta %d (Python %s, zero dependencias)\n"
        % (now_iso(), APP_NAME, APP_VERSION, APP_PORT, platform.python_version())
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
