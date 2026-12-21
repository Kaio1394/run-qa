# run-qa-agent-python

Versão independente em **Python (FastAPI + Uvicorn)** do agente `run-qa-agent`, com os mesmos contratos HTTP/JSON, autenticação JWT compartilhada (`JWT_SECRET` + `JWT_ISSUER=run-qa-api`), execução assíncrona de scripts e ações em arquivos para **Linux e Windows** (sem banco de dados).

## Instalação como serviço em background no Linux (`install-linux.sh`)

Copie a pasta `api-agent-python/` para o servidor Linux e execute:

```bash
# Modo interativo (pergunta porta, JWT_SECRET, diretório, nome do serviço, etc.)
sudo bash install-linux.sh

# Ou modo não-interativo passando parâmetros
sudo bash install-linux.sh \
  --port 9043 \
  --jwt-secret "SEU_JWT_SECRET" \
  --jwt-issuer "run-qa-api" \
  --service-name "run-qa-agent-python" \
  --non-interactive

# Para remover o serviço
sudo bash install-linux.sh --uninstall --service-name "run-qa-agent-python"
```

## Execução local (Windows ou Linux)

```powershell
# Na raiz K:\spring-projects\run-qa\api-agent-python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8093
```

Ou utilize diretamente o script `K:\spring-projects\run-qa\start-agent-python.bat`.

## Endpoints (100% compatíveis com o agente Java)

- `GET /api/v1/public/health` — Checkhealth público
- `GET /api/v1/public/version` — Versão da aplicação
- `GET /docs` — Swagger UI automático (FastAPI)
- `POST /api/v1/scripts/execute` — Execução assíncrona (`202 Accepted`, suporta `auto`, `bash`, `powershell`, `cmd`)
- `GET /api/v1/scripts/{executionId}` — Status e saída de terminal (`stdout`, `stderr`, `combinedOutput`)
- `GET /api/v1/scripts/{executionId}/stream` — Streaming SSE em tempo real
- `GET /api/v1/scripts` — Lista execuções recentes em memória
- `POST /api/v1/scripts/{executionId}/cancel` — Cancela execução em andamento
- `POST /api/v1/files/action` — Ações em arquivos/pastas (`READ`, `WRITE`, `APPEND`, `COPY`, `MOVE`, `DELETE`, `EXISTS`, `LIST_DIR`, `MKDIR`)

## Testes

```powershell
pytest -v
```
