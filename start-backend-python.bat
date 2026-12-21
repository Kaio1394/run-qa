@echo off
setlocal
title Run-QA Backend Python 3.6+ Stdlib + SQLite

cd /d "%~dp0backend-python"

if not defined APP_PORT set APP_PORT=8091
set APP_DB_PATH=./data/run_qa_db.sqlite
set JWT_SECRET=33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04
set JWT_ISSUER=run-qa-api
set APP_CORS_ORIGINS=http://localhost:5191
set APP_REGISTRATION_ENABLED=false

echo ==========================================
echo  Iniciando Run-QA Backend Python - Zero Dependencias
echo  Porta : %APP_PORT%
echo  Banco : SQLite - backend-python\data\run_qa_db.sqlite
echo ==========================================

python server.py

pause
