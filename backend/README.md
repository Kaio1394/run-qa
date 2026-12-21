# run-qa-api

API REST Single-Tenant em Java 17 + Spring Boot 3.5+, com autenticação JWT stateless, controle de acesso por roles (`ADMIN` e `COMMON`), Flyway + PostgreSQL 16 e gestão/descoberta de APIs Agente.

## Instalação como serviço em background no Linux (`install-linux.sh`)

Por padrão, o backend usa **banco H2 em arquivo** (`/opt/run-qa-api/data/run_qa_db.mv.db`) — **não precisa de Docker nem PostgreSQL**. Copie `install-linux.sh` + `target/run-qa-api.jar` (ou a pasta do projeto) para o servidor Linux com OpenJDK 17+ e execute:

```bash
# Modo interativo (pergunta porta, JWT_SECRET, CORS, etc.)
sudo bash install-linux.sh

# Ou modo não-interativo passando parâmetros
sudo bash install-linux.sh \
  --port 9041 \
  --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
  --cors-origins "*" \
  --non-interactive

# Para remover o serviço
sudo bash install-linux.sh --uninstall --service-name "run-qa-api"
```

## Build local

```powershell
.\mvnw.cmd -B clean package "-Dgit.commit=init010"
```

## Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `APP_PORT` | `8080` | Porta HTTP da aplicação |
| `APP_DB_URL` | `jdbc:postgresql://localhost:5432/run_qa_db` | URL JDBC PostgreSQL |
| `APP_DB_USERNAME` | `app` | Usuário do banco |
| `APP_DB_PASSWORD` | `app_dev_password` | Senha do banco |
| `JWT_SECRET` | *(dev default)* | Segredo HMAC-SHA256 (>= 32 bytes) |
| `JWT_EXPIRATION` | `86400000` | Expiração do token em ms |
| `APP_CORS_ORIGINS` | `*` | Origens permitidas separadas por vírgula |
| `APP_REGISTRATION_ENABLED` | `false` | Permite cadastro público após bootstrap |

## Secrets do GitHub Actions

Para ativar o deploy automático via SSH na VPS Linux (`72.60.158.216`), configure os seguintes secrets no repositório:
- `DEPLOY_SSH_HOST`
- `DEPLOY_SSH_USER`
- `DEPLOY_SSH_KEY`
