# Run-QA Agent — Python 3.6+ Zero-Dependências (100% Offline)

Agente de execução remota de scripts e manipulação de arquivos para o **Run-QA**, escrito **100% com a biblioteca padrão do Python 3.6+** (`http.server`, `subprocess`, `hmac`, `hashlib`, `json`, `threading`).

- **Zero dependências externas** (não precisa de `pip`, `.venv`, FastAPI, uvicorn ou acesso à internet)
- **Compatível com Red Hat Enterprise Linux 8 / CentOS 8 (Python 3.6.8)**, RHEL 9, Rocky, Alma, Ubuntu, Debian e Windows
- **100% compatível com o contrato REST** dos agentes Java (`api-agent`) e FastAPI (`api-agent-python`)

## Endpoints

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| `GET` | `/api/v1/public/health` | Pública | Healthcheck do agente |
| `GET` | `/api/v1/public/version` | Pública | Versão e informações do runtime Python |
| `GET` | `/actuator/health` | Pública | Alias de healthcheck compatível com Spring |
| `POST` | `/api/v1/scripts/execute` | JWT Bearer | Inicia execução assíncrona de script (`202 Accepted`) |
| `GET` | `/api/v1/scripts` | JWT Bearer | Lista execuções recentes |
| `GET` | `/api/v1/scripts/{id}` | JWT Bearer | Consulta status e saída (`stdout`/`stderr`) da execução |
| `POST` | `/api/v1/scripts/{id}/cancel` | JWT Bearer | Cancela uma execução em andamento |
| `POST` | `/api/v1/files/action` | JWT Bearer | Operações em arquivos (`READ`, `WRITE`, `APPEND`, `COPY`, `MOVE`, `DELETE`, `EXISTS`, `LIST_DIR`, `MKDIR`) |

## Instalação no Linux (RHEL 8 / Offline)

Copie a pasta `api-agent-python-stdlib` para o servidor (ou dê `git pull`) e execute como `root`:

```bash
cd api-agent-python-stdlib
bash install-linux.sh --port 9043 --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" --non-interactive
```

### Comandos úteis do serviço

```bash
systemctl status run-qa-agent-py36
journalctl -u run-qa-agent-py36 -f
systemctl restart run-qa-agent-py36
```

### Desinstalação

```bash
bash install-linux.sh --uninstall
```

## Execução Manual / Testes Locais

```bash
# Rodar testes automatizados (sem dependências externas)
python3 test_agent.py

# Rodar manualmente
PORT=9043 JWT_SECRET="33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" python3 agent.py
```
