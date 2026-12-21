# run-qa-agent

Agente REST stateless (sem banco de dados) em Java 17 + Spring Boot 3.5+ para execução assíncrona de scripts em servidores Linux, autenticado pelo mesmo JWT (`JWT_SECRET` + `issuer=run-qa-api`) do backend principal `run-qa-api`.

## Endpoints principais

- `GET /api/v1/public/health` — Checkhealth público (status, hostname, OS, uptime, execuções ativas)
- `GET /api/v1/public/version` — Versão e commit da build
- `POST /api/v1/scripts/execute` — Dispara execução assíncrona (`202 Accepted`)
- `GET /api/v1/scripts/{executionId}` — Consulta status, `exitCode`, `stdout`, `stderr` e `combinedOutput`
- `GET /api/v1/scripts/{executionId}/stream` — Streaming SSE em tempo real da saída
- `GET /api/v1/scripts` — Lista execuções recentes em memória
- `POST /api/v1/scripts/{executionId}/cancel` — Cancela uma execução em andamento

## Instalação como serviço em background no Linux (`install-linux.sh`)

Copie `install-linux.sh` + `target/run-qa-agent.jar` para o servidor Linux (Ubuntu, Debian ou Red Hat com OpenJDK 17+, funciona **100% offline** sem precisar de internet) e execute:

```bash
# Modo interativo (pergunta porta, JWT_SECRET, etc.)
sudo bash install-linux.sh

# Ou modo não-interativo
sudo bash install-linux.sh \
  --port 9042 \
  --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
  --non-interactive

# Para remover o serviço
sudo bash install-linux.sh --uninstall --service-name "run-qa-agent"
```

## Build local

```powershell
.\mvnw.cmd -B clean package "-Dgit.commit=init010"
```
