# Run-QA — Referência Completa de APIs (Backend & Agentes)

> Todos os endpoints (exceto `/api/v1/public/*` e `/api/v1/auth/login`) exigem header:
> `Authorization: Bearer <JWT_TOKEN>`

---

## 1. Backend Principal (`run-qa-api` — padrão porta `8091`)

### 1.1 Público & Autenticação
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/public/version` | Versão da API, commit e build timestamp |
| `GET` | `/actuator/health` | Health check do Spring Boot |
| `POST` | `/api/v1/auth/login` | Login (`{ username, password }`) → retorna `{ token, user }` |
| `GET` | `/api/v1/me` | Dados do usuário autenticado |
| `PUT` | `/api/v1/me/password` | Troca da própria senha (`{ currentPassword, newPassword }`) |

### 1.2 Usuários (somente `ADMIN`)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/users` | Lista todos os usuários |
| `POST` | `/api/v1/users` | Cria usuário (`{ username, fullName, password, role }`) |
| `PUT` | `/api/v1/users` | Edita usuário (`{ id, fullName, role, active, password? }`) |
| `DELETE` | `/api/v1/users` | Remove usuário (`{ id }`) |

### 1.3 APIs Agente (Servidores Alvo)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/agent-apis` | Lista agentes cadastrados |
| `POST` | `/api/v1/agent-apis` | Cadastra agente (`{ name, url, port, description, active }`) |
| `PUT` | `/api/v1/agent-apis` | Atualiza agente |
| `DELETE` | `/api/v1/agent-apis` | Remove agente (`{ id }`) |
| `POST` | `/api/v1/agent-apis/discover` | Testa conectividade com um agente (`{ url, port }`) |

### 1.4 Fluxos (Workflows) & Proxy HTTP
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/workflows` | Lista workflows salvos |
| `POST` | `/api/v1/workflows` | Cria workflow (`{ name, description, nodesJson }`) |
| `PUT` | `/api/v1/workflows` | Atualiza workflow (`{ id, name, description, nodesJson }`) |
| `DELETE` | `/api/v1/workflows` | Exclui workflow (`{ id }`) |
| `POST` | `/api/v1/workflows/http-execute` | Proxy HTTP server-side (`{ method, url, headers, body, timeoutSeconds }`) |

### 1.5 Histórico de Execuções (Auditoria)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/executions` | Lista execuções recentes (mais novas primeiro) |
| `POST` | `/api/v1/executions/start` | Registra início (`{ workflowId, workflowName }`) → `{ id }` |
| `PUT` | `/api/v1/executions/{id}/finish` | Finaliza (`{ status, consoleOutput, errorMessage, durationMs }`) |
| `DELETE` | `/api/v1/executions/{id}` | Exclui registro de execução |

### 1.6 Templates TIBCO Rendezvous
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/tibco-templates` | Lista templates salvos |
| `POST` | `/api/v1/tibco-templates` | Cria template (`{ name, description, configJson }`) |
| `PUT` | `/api/v1/tibco-templates` | Atualiza template (`{ id, name, description, configJson }`) |
| `DELETE` | `/api/v1/tibco-templates` | Exclui template (`{ id }`) |

### 1.7 Conexões de Banco & Execução SQL
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/db-connections` | Lista conexões (`hasPassword` boolean, nunca retorna senha) |
| `POST` | `/api/v1/db-connections` | Cria conexão (`{ name, dbType, host, port, databaseName, jdbcUrl, username, password, description, active }`) |
| `PUT` | `/api/v1/db-connections` | Atualiza conexão (fecha sessões abertas dessa conexão) |
| `DELETE` | `/api/v1/db-connections` | Exclui conexão |
| `POST` | `/api/v1/db-connections/test` | Testa conexão JDBC (`connectionId` ou parâmetros diretos) |
| `POST` | `/api/v1/db-connections/execute` | Executa SQL (suporta múltiplos comandos `;` e `sessionKey` para reuso de sessão) |
| `POST` | `/api/v1/db-connections/close-session` | Encerra imediatamente todas as sessões JDBC de um `sessionKey` |

**Exemplo `POST /api/v1/db-connections/execute`:**
```json
{
  "connectionId": "uuid-da-conexao",
  "query": "SELECT ID, VALOR AS VALUE FROM TABELA FETCH FIRST 10 ROWS ONLY;",
  "timeoutSeconds": 30,
  "maxRows": 500,
  "sessionKey": "run-abc123"
}
```
Resposta:
```json
{
  "success": true,
  "queryType": "SELECT",
  "columns": ["ID", "VALUE"],
  "rows": [{ "ID": 1, "VALUE": 320.2 }],
  "rowCount": 1,
  "affectedRows": 0,
  "durationMs": 42,
  "message": "1 linha(s) retornada(s) em 42ms."
}
```

### 1.8 Agendamentos de Fluxos (Orquestrador Server-Side)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/schedules` | Lista agendamentos com `nextRunAt`, `lastStatus`, `runningNow` |
| `POST` | `/api/v1/schedules` | Cria agendamento (`ONCE` \| `INTERVAL` \| `DAILY` \| `WEEKLY` \| `CRON`) |
| `PUT` | `/api/v1/schedules` | Edita, ativa ou pausa agendamento |
| `DELETE` | `/api/v1/schedules` | Exclui agendamento (`{ id }`) |
| `POST` | `/api/v1/schedules/{id}/run-now` | Dispara execução imediata no servidor (orquestrando para o agente alvo) |

---

## 2. API Agente Remoto (`api-agent-python-stdlib` / `api-agent` — padrão porta `9043`)

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/api/v1/public/health` | Health check público |
| `GET` | `/api/v1/public/version` | Versão do agente e runtime |
| `POST` | `/api/v1/scripts/execute` | Inicia script assíncrono (`{ script, workingDirectory?, timeoutSeconds?, environment?, shell? }`) → `202 { executionId }` |
| `GET` | `/api/v1/scripts/{executionId}` | Consulta status e saída (`RUNNING`, `SUCCEEDED`, `FAILED`, `CANCELLED`, `TIMEOUT`, `stdout`, `stderr`, `combinedOutput`, `exitCode`) |
| `POST` | `/api/v1/scripts/{executionId}/cancel` | Cancela execução em andamento |
| `POST` | `/api/v1/files/action` | Executa operação de arquivo (`READ`, `WRITE`, `APPEND`, `COPY`, `MOVE`, `DELETE`, `EXISTS`, `LIST_DIR`, `MKDIR`) |
| `POST` | `/api/v1/tibco/send` | Envia mensagens TIBCO Rendezvous usando biblioteca nativa (`libtibrv64.so` / `tibrv64.dll`) |

**Exemplo `POST /api/v1/tibco/send`:**
```json
{
  "configJson": "{\"tibcoConfig\":{\"daemon\":\"tcp:host:9025\",\"network\":\"em3;239.x.x.x\",\"service\":\"4250\"},\"messages\":[{\"tags\":[{\"20000\":{\"type\":\"FIX\",\"value\":\"@MESSAGE@\"}}]}]}",
  "csvContent": "subject;mensagem\nV2.GPS.MAESTRO.RESET;8=FIXT.1.1|35=UMR|52=@DATETIME@",
  "tibrvLibPath": "/opt/tibco/tibrv/8.5/lib",
  "fixPipeToSoh": true,
  "dryRun": false,
  "delayMs": 0
}
```
Resposta:
```json
{
  "success": true,
  "dryRun": false,
  "sentCount": 1,
  "failedCount": 0,
  "libraryLoaded": "/opt/tibco/tibrv/8.5/lib/libtibrv64.so",
  "resolvedConfig": { "daemon": "tcp:host:9025", "network": "em3;239.x.x.x", "service": "4250" },
  "preview": [
    {
      "line": 2,
      "subject": "V2.GPS.MAESTRO.RESET",
      "tags": { "20000": { "type": "FIX", "value": "8=FIXT.1.1<SOH>9=28<SOH>35=UMR<SOH>52=20261223110000123<SOH>10=236<SOH>" } }
    }
  ],
  "message": "1 mensagem(ns) enviada(s) via TIBCO Rendezvous com sucesso."
}
```
