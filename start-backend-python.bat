@echo off
setlocal
title Run-QA Backend Python (FastAPI + SQLite)

cd /d "%~dp0backend-python"

if not defined APP_PORT set APP_PORT=8091
set APP_DB_PATH=./data/run_qa_db.sqlite
set JWT_SECRET=33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04
set JWT_ISSUER=run-qa-api
set APP_CORS_ORIGINS=http://localhost:5191
set APP_REGISTRATION_ENABLED=false

if not exist ".venv\Scripts\python.exe" (
    echo Criando ambiente virtual Python .venv...
    python -m venv .venv
    if errorlevel 1 (
        echo Falha ao criar .venv. Verifique se o Python esta no PATH.
        pause
        exit /b 1
    )
    echo Instalando dependencias...
    call .venv\Scripts\pip.exe install -r requirements.txt
    if errorlevel 1 (
        echo Falha ao instalar dependencias.
        pause
        exit /b 1
    )
)

echo ==========================================
echo  Iniciando Run-QA Backend Python (porta %APP_PORT%)
echo  Banco: SQLite (backend-python\data\run_qa_db.sqlite)
echo  Swagger: http://localhost:%APP_PORT%/docs
echo ==========================================

call .venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port %APP_PORT%

pause
