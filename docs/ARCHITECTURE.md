# Run-QA — Arquitetura e Mapa do Sistema (Guia para IA & Devs)

> **Propósito deste documento:** Permitir que qualquer IA ou desenvolvedor entenda completamente como o **Run-QA** funciona, onde cada responsabilidade vive e quais restrições arquiteturais devem ser respeitadas — **sem precisar ler o código-fonte inteiro**.

---

## 1. Visão Geral e Topologia

O **Run-QA** é uma plataforma institucional de automação de QA e orquestração de cenários de teste (inspirada no estilo **Automation Anywhere A360** com visualizações `Flow` e `List` + layout institucional SEI).

```
┌────────────────────────────────────────────────────────────────────┐
│  Servidor Central (Orquestrador + UI)                              │
│                                                                    │
│  ┌──────────────────────┐        ┌──────────────────────────────┐  │
│  │ Frontend React/Vite  │  HTTP  │ Backend Java (Spring Boot)   │  │
│  │ Nginx (SPA estática) │ ─────► │ API + Banco H2/Postgres      │  │
│  │                      │        │ + Agendador (@Scheduled)     │  │
│  │ • Editor Flow / List │        │ + Orquestrador Server-Side   │  │
│  │ • Execução interativa│        │ + Pool/Sessão JDBC por Run   │  │
│  └──────────┬───────────┘        └──────────────┬───────────────┘  │
└─────────────┼───────────────────────────────────┼──────────────────┘
              │ HTTP + JWT (exec. interativa)     │ HTTP + JWT (agendada)
              ▼                                   ▼
┌─────────────────────────────────────┐   ┌──────────────────────────┐
│  Servidores Alvo — APIs Agente      │   │  Bancos Externos (JDBC)  │
│  (Python 3.6+ stdlib OU Java 17)    │   │  • Oracle (ojdbc11)      │
│                                     │   │  • PostgreSQL / MySQL    │
│  • Executa Bash / PowerShell / CMD  │   │  • SQL Server / H2       │
│  • Operações de Arquivo / Log       │   └──────────────────────────┘
│  • Envio TIBCO Rendezvous (ctypes)  │
│    usando libtibrv64.so / .dll      │
└─────────────────────────────────────┘
```

### Princípio Central de Orquestração
- O **Servidor Central** guarda usuários, fluxos, templates TIBCO, conexões de banco, agendamentos e histórico de execuções.
- Os **Agentes remotos** rodam nas máquinas alvo (onde ficam os scripts, logs e as bibliotecas nativas do TIBCO Rendezvous).
- **Segurança compartilhada**: Backend e Agentes compartilham o mesmo `JWT_SECRET` (HS256). O token JWT emitido no login do Backend é aceito diretamente pelos Agentes.

---

## 2. Mapa de Pastas do Monorepo

| Pasta | Stack | Função |
|---|---|---|
| `backend/` | **Java 17 + Spring Boot 3.5.15** | Backend principal de produção (JPA, Flyway, H2/PostgreSQL, JDBC drivers embutidos: Oracle, Postgres, MySQL, SQLServer, H2, Scheduler + Orquestrador server-side) |
| `backend-python/` | **Python 3.6+ stdlib + SQLite** | Backend alternativo **100% zero-dependências** (para servidores Linux offline sem Java) |
| `api-agent/` | **Java 17 + Spring Boot** | Agente remoto em Java (execução de scripts e arquivos) |
| `api-agent-python-stdlib/` | **Python 3.6+ stdlib** | Agente remoto principal **100% zero-dependências** (scripts, arquivos, logs e envio nativo **TIBCO Rendezvous via `ctypes`**) |
| `frontend/` | **React 18 + TypeScript + Vite** | SPA institucional com editor visual `[ Flow | List ]`, i18n PT/EN, menus de Agentes, Bancos, Templates TIBCO, Fluxos, Agendamentos, Execuções e Configurações |
| `.github/workflows/` | **GitHub Actions** | Compila/testa todos os módulos e publica 5 `.zip` offline na Release `latest` |
| `docs/` | **Markdown** | Documentação estruturada para IAs e devs (`ARCHITECTURE.md`, `API_REFERENCE.md`, `AI_WORKFLOW_SCHEMA.md`, `DEPLOYMENT_AND_OPS.md`) |

---

## 3. Modelo de Dados (Migrations Flyway `V1`..`V7`)

O banco padrão do backend Java é **H2 embarcado em arquivo** (`./data/run_qa_db.mv.db` em modo PostgreSQL) ou **PostgreSQL 16** via variável `APP_DB_URL`.

| Migration | Tabela | Conteúdo Principal |
|---|---|---|
| `V1` | `tb_users` | Usuários (`username`, `password_hash` BCrypt, `role`: `ADMIN`/`COMMON`, `active`). Cadastro público é fechado; `DefaultAdminBootstrap` cria um `ADMIN` inicial se o banco estiver vazio |
| `V2` | `tb_agent_apis` | Servidores Agente cadastrados (`name`, `url`, `port`, `description`, `active`) |
| `V3` | `tb_workflows` | Fluxos salvos (`name`, `description`, `nodes_json` contendo `{ nodes, edges, variables }`, `created_by`) |
| `V4` | `tb_workflow_executions` | Histórico de auditoria (`workflow_id`, `workflow_name`, `executed_by`, `status`, `console_output`, `error_message`, `started_at`, `finished_at`, `duration_ms`) |
| `V5` | `tb_tibco_templates` | Templates JSON de mensagens TIBCO RV (`name`, `description`, `config_json`) |
| `V6` | `tb_db_connections` | Conexões de banco para nós SQL (`name`, `db_type`, `host`, `port`, `database_name`, `jdbc_url`, `username`, `password`, `active`) |
| `V7` | `tb_workflow_schedules` | Agendamentos de fluxos (`name`, `workflow_id`, `target_agent_id`, `schedule_type`, `cron_expression`, `interval_minutes`, `time_of_day`, `days_of_week`, `run_at`, `timezone`, `input_overrides_json`, `active`, `next_run_at`, `last_run_at`, `last_status`, `last_execution_id`) |

---

## 4. Os Dois Motores de Execução de Fluxos

Todo workflow salvo em `tb_workflows.nodes_json` usa o **mesmo formato JSON** (documentado em [`AI_WORKFLOW_SCHEMA.md`](./AI_WORKFLOW_SCHEMA.md)) e pode ser executado de duas formas:

1. **Execução Interativa (no navegador)** — `frontend/src/components/FlowSection.tsx`
   - Dispara ao clicar em **Executar Fluxo** no editor.
   - Atualiza o status visual de cada nó em tempo real (azul = rodando, verde = sucesso, vermelho = falha) e exibe o console ao vivo.
   - Suporta botão **Stop** (cancela script no agente, interrompe `Delay` imediatamente e encerra a sessão JDBC).
   - Grava o resultado final em `tb_workflow_executions`.

2. **Execução Agendada / Orquestrada (no servidor)** — `backend/.../features/schedule/service/WorkflowOrchestratorService.java`
   - Dispara automaticamente via `@Scheduled` (polling a cada 30s) ou manualmente pelo botão **Executar Agora (Servidor)** no menu **Agendamentos**.
   - Roda mesmo com todos os navegadores fechados.
   - Despacha `script`, `file`, `log` e `tibco` via HTTP+JWT para o **Agente alvo** (padrão de cada nó ou sobrescrito por `targetAgentId` do agendamento).
   - Evita execuções simultâneas duplicadas do mesmo agendamento e grava todo o log em `tb_workflow_executions`.

---

## 5. Regras Técnicas e Restrições Importantes (Não Quebrar!)

1. **Python 100% Zero-Dependências**: `api-agent-python-stdlib/agent.py` e `backend-python/server.py` rodam em servidores corporativos **offline com Python 3.6.8**. **Nunca** importe bibliotecas externas (`requests`, `flask`, `fastapi`, `cryptography`, etc.) nem sintaxe exclusiva de Python 3.8+ (como walrus `:=`). Use apenas a biblioteca padrão Python 3.6.
2. **TIBCO Rendezvous Nativo (`ctypes`)**:
   - Carrega `libtibrv64.so` (Linux) ou `tibrv64.dll` (Windows) dinamicamente pelo caminho informado no nó (`tibrvLibPath`, aceita `{{var}}`) ou variável de ambiente `TIBRV_LIB_PATH`.
   - Tags numéricas (`1..65535`, ex.: `20000`, `20002`) **DEVEM** ser enviadas com `fieldId = c_uint16(id)` e `fieldName = b""` (com fallback para `fieldName = str(id)` se `TIBRV_NOT_PERMITTED`) — **nunca** `fieldName = NULL` com `fieldId != 0`.
   - Tags com `"type": "FIX"` convertem `|` → `\x01` (SOH) e calculam automaticamente `9=<BodyLength>` e `10=<CheckSum>` se ausentes.
   - Placeholders: `@MESSAGE@`, `@DATE@`, `@DATETIME@` (17 dígitos com ms), `@MILLISECONDS@`, `@COUNT_MILLISECONDS@`, `@COUNTER@`, `@SEQ_NUM(nome)@`.
3. **Banco de Dados (`db`)**:
   - Executa múltiplos comandos separados por `;` na mesma transação (`COMMIT` no sucesso, `ROLLBACK` no erro), ignorando comentários `--` e `/* */` e preservando blocos PL/SQL `BEGIN...END;`.
   - Reaproveita **1 única sessão JDBC por execução** via `sessionKey` e fecha imediatamente ao finalizar, falhar ou clicar em Stop (`POST /api/v1/db-connections/close-session`), com limpeza automática após 5 min de ociosidade.
   - Variável de saída do nó `db` é sempre do tipo **`table`** (armazena array JSON de linhas).
4. **Editor Visual (`FlowSection.tsx`)**:
   - Apenas 2 modos sincronizados: **`[ Flow | List ]`** (sem modo Dual).
   - Nó `break` só pode ser posicionado/movido dentro de um bloco `loop`.
   - Copiar/Colar nós (`Ctrl+C` / `Ctrl+V` e menu de contexto) usa `localStorage` para funcionar entre fluxos diferentes mesmo sobre `http://` (sem HTTPS).
   - `parseWorkflowGraph` deve sempre preservar todos os `VariableValueType`: `string | int | list | table | dictionary`.

---

## 6. Índice da Documentação (`docs/`)

- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) — Este documento (arquitetura, mapa de pastas, tabelas e invariantes).
- [`docs/API_REFERENCE.md`](./API_REFERENCE.md) — Contrato REST completo do Backend e dos Agentes.
- [`docs/AI_WORKFLOW_SCHEMA.md`](./AI_WORKFLOW_SCHEMA.md) — Schema JSON completo (`.runqa.json`) de todos os 14 nós para IAs gerarem cenários importáveis.
- [`docs/DEPLOYMENT_AND_OPS.md`](./DEPLOYMENT_AND_OPS.md) — CI/CD, pacotes offline `.zip` e comandos de instalação/atualização no Linux.
