from __future__ import annotations

import asyncio
import json
import os
import platform
import subprocess
import threading
import uuid
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import AsyncGenerator, Deque, Dict, List, Optional
from fastapi import HTTPException

from app.config import get_settings
from app.models import (
    ExecutionStatus,
    ScriptExecuteAcceptedDto,
    ScriptExecuteRequestDto,
    ScriptExecutionStatusDto,
)


class ScriptExecutionJob:
    def __init__(
        self,
        execution_id: str,
        script: str,
        shell: Optional[str],
        working_directory: Optional[str],
        timeout_seconds: int,
        environment: Optional[Dict[str, str]],
        requested_by: str,
        max_output_bytes: int,
    ) -> None:
        self.execution_id = execution_id
        self.script = script
        self.shell = shell
        self.working_directory = working_directory
        self.timeout_seconds = timeout_seconds
        self.environment = environment
        self.requested_by = requested_by
        self.max_output_bytes = max_output_bytes

        self.created_at = datetime.now()
        self.started_at: Optional[datetime] = None
        self.finished_at: Optional[datetime] = None
        self.status: ExecutionStatus = ExecutionStatus.QUEUED
        self.exit_code: Optional[int] = None
        self.truncated = False
        self.cancel_requested = False

        self._stdout_parts: List[str] = []
        self._stderr_parts: List[str] = []
        self._combined_parts: List[str] = []
        self._current_bytes = 0
        self._process: Optional[subprocess.Popen[str]] = None
        self._lock = threading.Lock()
        self._subscribers: List[tuple[asyncio.AbstractEventLoop, asyncio.Queue[tuple[str, str]]]] = []

    def mark_running(self, process: subprocess.Popen[str]) -> None:
        with self._lock:
            self._process = process
            self.started_at = datetime.now()
            self.status = ExecutionStatus.RUNNING

    def append_line(self, is_error: bool, line: str) -> None:
        text = line + "\n"
        byte_len = len(text.encode("utf-8"))
        with self._lock:
            if self._current_bytes + byte_len <= self.max_output_bytes:
                if is_error:
                    self._stderr_parts.append(text)
                else:
                    self._stdout_parts.append(text)
                self._combined_parts.append(text)
                self._current_bytes += byte_len
            else:
                self.truncated = True

            event_name = "stderr" if is_error else "stdout"
            for loop, queue in list(self._subscribers):
                loop.call_soon_threadsafe(queue.put_nowait, (event_name, line))

    def mark_finished(self, final_status: ExecutionStatus, exit_code: Optional[int]) -> None:
        with self._lock:
            if not self.status.is_terminal():
                self.status = final_status
                self.exit_code = exit_code
                self.finished_at = datetime.now()
            self._process = None
            snapshot = self._to_dto_unlocked().model_dump_json()
            for loop, queue in list(self._subscribers):
                loop.call_soon_threadsafe(queue.put_nowait, ("done", snapshot))
            self._subscribers.clear()

    def request_cancel(self) -> None:
        with self._lock:
            self.cancel_requested = True
            if self.status == ExecutionStatus.QUEUED:
                self.status = ExecutionStatus.CANCELLED
                self.finished_at = datetime.now()
                return
            proc = self._process
        if proc and proc.poll() is None:
            try:
                proc.kill()
            except OSError:
                pass

    def to_status_dto(self) -> ScriptExecutionStatusDto:
        with self._lock:
            return self._to_dto_unlocked()

    def _to_dto_unlocked(self) -> ScriptExecutionStatusDto:
        duration_ms: Optional[int] = None
        if self.started_at is not None:
            end = self.finished_at or datetime.now()
            duration_ms = int((end - self.started_at).total_seconds() * 1000)

        return ScriptExecutionStatusDto(
            executionId=self.execution_id,
            status=self.status,
            exitCode=self.exit_code,
            stdout="".join(self._stdout_parts),
            stderr="".join(self._stderr_parts),
            combinedOutput="".join(self._combined_parts),
            truncated=self.truncated,
            workingDirectory=self.working_directory,
            requestedBy=self.requested_by,
            createdAt=self.created_at.isoformat(),
            startedAt=self.started_at.isoformat() if self.started_at else None,
            finishedAt=self.finished_at.isoformat() if self.finished_at else None,
            durationMs=duration_ms,
        )

    async def stream_events(self) -> AsyncGenerator[str, None]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[tuple[str, str]] = asyncio.Queue()

        with self._lock:
            combined_now = "".join(self._combined_parts)
            is_done = self.status.is_terminal()
            done_payload = self._to_dto_unlocked().model_dump_json() if is_done else None
            if not is_done:
                self._subscribers.append((loop, queue))

        if combined_now:
            yield f"event: snapshot\ndata: {json.dumps(combined_now)}\n\n"
        if is_done and done_payload is not None:
            yield f"event: done\ndata: {done_payload}\n\n"
            return

        try:
            while True:
                event_name, data = await queue.get()
                yield f"event: {event_name}\ndata: {data}\n\n"
                if event_name == "done":
                    break
        finally:
            with self._lock:
                self._subscribers = [s for s in self._subscribers if s[1] is not queue]


class ScriptExecutionManager:
    def __init__(self) -> None:
        self._jobs: Dict[str, ScriptExecutionJob] = {}
        self._order: Deque[str] = deque()
        self._lock = threading.Lock()

    def count_active(self) -> int:
        with self._lock:
            return sum(
                1
                for j in self._jobs.values()
                if j.status in {ExecutionStatus.QUEUED, ExecutionStatus.RUNNING}
            )

    def submit(self, request: ScriptExecuteRequestDto, requested_by: str) -> ScriptExecuteAcceptedDto:
        settings = get_settings()
        timeout = request.timeoutSeconds or settings.default_timeout_seconds
        if timeout > settings.max_timeout_seconds:
            raise HTTPException(
                status_code=400,
                detail=f"timeoutSeconds excede o limite máximo permitido de {settings.max_timeout_seconds}s.",
            )

        workdir = self._validate_workdir(request.workingDirectory, settings.allowed_workdir)
        execution_id = str(uuid.uuid4())
        job = ScriptExecutionJob(
            execution_id=execution_id,
            script=request.script,
            shell=request.shell,
            working_directory=workdir,
            timeout_seconds=timeout,
            environment=request.environment,
            requested_by=requested_by,
            max_output_bytes=settings.max_output_bytes,
        )

        with self._lock:
            self._jobs[execution_id] = job
            self._order.appendleft(execution_id)
            self._evict_locked(settings.history_limit)

        worker = threading.Thread(target=self._run_job, args=(job,), daemon=True)
        worker.start()

        return ScriptExecuteAcceptedDto(
            executionId=execution_id,
            status=job.status,
            requestedBy=requested_by,
            createdAt=job.created_at.isoformat(),
            statusUrl=f"/api/v1/scripts/{execution_id}",
            streamUrl=f"/api/v1/scripts/{execution_id}/stream",
        )

    def get_job(self, execution_id: str) -> ScriptExecutionJob:
        with self._lock:
            job = self._jobs.get(execution_id)
        if job is None:
            raise HTTPException(status_code=404, detail=f"Execução não encontrada: {execution_id}")
        return job

    def list_recent(self) -> List[ScriptExecutionStatusDto]:
        with self._lock:
            jobs = [self._jobs[jid] for jid in self._order if jid in self._jobs]
        return [j.to_status_dto() for j in jobs]

    def cancel(self, execution_id: str) -> ScriptExecutionStatusDto:
        job = self.get_job(execution_id)
        job.request_cancel()
        return job.to_status_dto()

    def _evict_locked(self, limit: int) -> None:
        max_items = max(10, limit)
        while len(self._order) > max_items:
            oldest = self._order.pop()
            candidate = self._jobs.get(oldest)
            if candidate and not candidate.status.is_terminal():
                self._order.append(oldest)
                break
            self._jobs.pop(oldest, None)

    def _validate_workdir(self, raw_workdir: Optional[str], allowed_workdir: str) -> Optional[str]:
        if not raw_workdir or not raw_workdir.strip():
            return allowed_workdir or None
        target = Path(raw_workdir.strip())
        if not target.exists() or not target.is_dir():
            raise HTTPException(status_code=400, detail=f"workingDirectory inválido ou inexistente: {raw_workdir}")
        if allowed_workdir:
            base_real = Path(allowed_workdir).resolve()
            target_real = target.resolve()
            if base_real != target_real and base_real not in target_real.parents:
                raise HTTPException(status_code=400, detail="workingDirectory fora do diretório permitido.")
            return str(target_real)
        return str(target.resolve())

    def _resolve_command(self, requested_shell: Optional[str], script: str) -> List[str]:
        settings = get_settings()
        choice = (requested_shell or settings.script_shell or "auto").strip().lower()
        is_windows = platform.system().lower().startswith("win")

        if choice in {"powershell", "pwsh"}:
            return ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]
        if choice in {"cmd", "cmd.exe"}:
            return ["cmd.exe", "/c", script]
        if choice in {"bash", "/bin/bash"}:
            return ["/bin/bash", "-c", script]
        if choice in {"sh", "/bin/sh"}:
            return ["/bin/sh", "-c", script]
        if is_windows:
            return ["powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]
        return ["/bin/bash", "-c", script]

    def _run_job(self, job: ScriptExecutionJob) -> None:
        if job.cancel_requested or job.status.is_terminal():
            return

        try:
            cmd = self._resolve_command(job.shell, job.script)
            env = os.environ.copy()
            if job.environment:
                env.update(job.environment)

            proc = subprocess.Popen(
                cmd,
                cwd=job.working_directory or None,
                env=env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            job.mark_running(proc)

            def read_pipe(pipe, is_error: bool) -> None:
                if pipe is None:
                    return
                try:
                    for line in pipe:
                        job.append_line(is_error, line.rstrip("\r\n"))
                finally:
                    pipe.close()

            t_out = threading.Thread(target=read_pipe, args=(proc.stdout, False), daemon=True)
            t_err = threading.Thread(target=read_pipe, args=(proc.stderr, True), daemon=True)
            t_out.start()
            t_err.start()

            try:
                proc.wait(timeout=job.timeout_seconds)
            except subprocess.TimeoutExpired:
                proc.kill()
                t_out.join(timeout=2)
                t_err.join(timeout=2)
                job.mark_finished(ExecutionStatus.TIMED_OUT, None)
                return

            t_out.join(timeout=5)
            t_err.join(timeout=5)

            if job.cancel_requested:
                job.mark_finished(ExecutionStatus.CANCELLED, proc.returncode)
                return

            final_status = (
                ExecutionStatus.SUCCEEDED if proc.returncode == 0 else ExecutionStatus.FAILED
            )
            job.mark_finished(final_status, proc.returncode)
        except Exception as exc:
            job.append_line(True, f"Erro ao executar script: {exc}")
            job.mark_finished(ExecutionStatus.FAILED, -1)


execution_manager = ScriptExecutionManager()
