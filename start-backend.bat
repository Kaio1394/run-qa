@echo off
setlocal
title Run-QA Backend (run-qa-api — H2)

cd /d "%~dp0backend"

if not defined APP_PORT set APP_PORT=8091
if not defined APP_CORS_ORIGINS set APP_CORS_ORIGINS=http://localhost:5191
if not defined APP_REGISTRATION_ENABLED set APP_REGISTRATION_ENABLED=false
set JWT_SECRET=33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04

echo ==========================================
echo  Iniciando Run-QA Backend (porta %APP_PORT%)
echo  Banco: H2 em arquivo (backend\data\run_qa_db.mv.db)
echo ==========================================

if exist "mvnw.cmd" (
    call mvnw.cmd spring-boot:run
) else (
    call mvn spring-boot:run
)

pause
