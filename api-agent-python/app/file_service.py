from __future__ import annotations

import os
import shutil
from pathlib import Path
from fastapi import HTTPException, status

from app.models import FileActionRequestDto, FileActionResponseDto, FileActionType


def _ensure_parent(target: Path) -> None:
    if target.parent and not target.parent.exists():
        target.parent.mkdir(parents=True, exist_ok=True)


def _require_dest(dest: str | None) -> Path:
    if not dest or not dest.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Caminho de destino é obrigatório para esta ação.",
        )
    return Path(dest.strip())


def execute_file_action(request: FileActionRequestDto) -> FileActionResponseDto:
    target = Path(request.path.strip())
    overwrite = True if request.overwrite is None else request.overwrite

    try:
        if request.action == FileActionType.READ:
            if not target.exists():
                raise HTTPException(status_code=400, detail=f"Arquivo não encontrado: {target}")
            if target.is_dir():
                raise HTTPException(status_code=400, detail=f"O caminho informado é uma pasta: {target}")
            text = target.read_text(encoding="utf-8")
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message="Arquivo lido com sucesso.",
                content=text,
                exists=True,
            )

        if request.action == FileActionType.WRITE:
            _ensure_parent(target)
            body = request.content or ""
            target.write_text(body, encoding="utf-8")
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message="Arquivo gravado com sucesso.",
                content=body,
                exists=True,
            )

        if request.action == FileActionType.APPEND:
            _ensure_parent(target)
            body = request.content or ""
            line = body if body.endswith("\n") else body + os.linesep
            with target.open("a", encoding="utf-8") as fh:
                fh.write(line)
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message="Conteúdo acrescentado ao arquivo com sucesso.",
                content=body,
                exists=True,
            )

        if request.action == FileActionType.COPY:
            if not target.exists():
                raise HTTPException(status_code=400, detail=f"Arquivo de origem não encontrado: {target}")
            dest = _require_dest(request.destinationPath)
            if dest.exists() and not overwrite:
                raise HTTPException(status_code=400, detail=f"Destino já existe: {dest}")
            _ensure_parent(dest)
            if target.is_dir():
                shutil.copytree(target, dest, dirs_exist_ok=overwrite)
            else:
                shutil.copy2(target, dest)
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(dest),
                message=f"Arquivo copiado de {target} para {dest}.",
                exists=True,
            )

        if request.action == FileActionType.MOVE:
            if not target.exists():
                raise HTTPException(status_code=400, detail=f"Arquivo de origem não encontrado: {target}")
            dest = _require_dest(request.destinationPath)
            if dest.exists() and not overwrite:
                raise HTTPException(status_code=400, detail=f"Destino já existe: {dest}")
            _ensure_parent(dest)
            shutil.move(str(target), str(dest))
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(dest),
                message=f"Arquivo movido de {target} para {dest}.",
                exists=True,
            )

        if request.action == FileActionType.DELETE:
            if not target.exists():
                return FileActionResponseDto(
                    success=True,
                    action=request.action,
                    path=str(target),
                    message="Arquivo/pasta já não existia.",
                    exists=False,
                )
            if target.is_dir():
                shutil.rmtree(target)
            else:
                target.unlink()
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message=f"Removido com sucesso: {target}",
                exists=False,
            )

        if request.action == FileActionType.EXISTS:
            exists = target.exists()
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message="Caminho existe." if exists else "Caminho não encontrado.",
                content="true" if exists else "false",
                exists=exists,
            )

        if request.action == FileActionType.LIST_DIR:
            if not target.exists() or not target.is_dir():
                raise HTTPException(status_code=400, detail=f"Diretório inválido ou inexistente: {target}")
            entries = sorted(p.name for p in target.iterdir())
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message=f"{len(entries)} item(ns) encontrado(s).",
                content="\n".join(entries),
                exists=True,
                entries=entries,
            )

        if request.action == FileActionType.MKDIR:
            target.mkdir(parents=True, exist_ok=True)
            return FileActionResponseDto(
                success=True,
                action=request.action,
                path=str(target),
                message=f"Diretório garantido com sucesso: {target}",
                exists=True,
            )

        raise HTTPException(status_code=400, detail=f"Ação não suportada: {request.action}")
    except HTTPException:
        raise
    except OSError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Erro na operação de arquivo ({request.action.value}): {exc}",
        )
