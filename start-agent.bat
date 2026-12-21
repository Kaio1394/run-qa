@echo off
setlocal
title Run-QA Agent Windows (run-qa-agent)

cd /d "%~dp0api-agent"

if not defined APP_PORT set APP_PORT=8092
set JWT_SECRET=33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04
set JWT_ISSUER=run-qa-api
set AGENT_SCRIPT_SHELL=auto

echo ==========================================
echo  Iniciando Run-QA Agent Local (Windows)
echo  URL: http://localhost:%APP_PORT%
echo  Health: http://localhost:%APP_PORT%/api/v1/public/health
echo ==========================================

if exist "target\run-qa-agent.jar" (
    java -jar target\run-qa-agent.jar
) else if exist "mvnw.cmd" (
    call mvnw.cmd spring-boot:run
) else (
    call mvn spring-boot:run
)

pause
