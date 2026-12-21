@echo off
setlocal
title Run-QA Frontend (run-qa-web)

cd /d "%~dp0frontend"

echo ==========================================
echo  Iniciando Run-QA Frontend (http://localhost:5191)
echo ==========================================

if not exist "node_modules" (
    echo Instalando dependencias npm...
    call npm install
    if errorlevel 1 (
        echo Falha ao instalar dependencias.
        pause
        exit /b 1
    )
)

call npm run dev

pause
