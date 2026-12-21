# Plano de Implantação — API Agente (`run-qa-agent`)

> **Pasta Raiz do Projeto Agente**: `K:\spring-projects\run-qa\api-agent`
> **Arquitetura**: Spring Boot 3.5+ Stateless (sem banco de dados) + Autenticação JWT compartilhada com `run-qa-api` + Execução Assíncrona de Scripts Linux

---

## 1. Objetivo e Regras Gerais

Criar a API REST **`run-qa-agent`** em Java 17 + Spring Boot 3.5+, projetada para rodar em servidores Linux alvo como um agente leve de automação e QA:
- **Autenticação federada via JWT compartilhado**: valida o mesmo token JWT emitido pelo backend principal (`run-qa-api`), utilizando exatamente o mesmo `security.jwt.secret` (HS256) e `issuer` (`run-qa-api`), **sem necessidade de banco de dados** no agente.
- **Endpoint de Checkhealth**: expõe um endpoint público leve (`GET /api/v1/public/health`) para o backend principal (`POST /api/v1/agent-apis/discover`) e o frontend validarem se o agente está de pé e obterem metadados do host Linux.
- **Execução Assíncrona de Scripts Linux**: expõe um endpoint assíncrono (`POST /api/v1/scripts/execute` → `202 Accepted`) que dispara a execução de comandos/scripts no ambiente Linux em um pool dedicado (`@Async`), captura a saída de terminal (`stdout` / `stderr` / `exitCode`) e disponibiliza consulta de status/saída (`GET /api/v1/scripts/{executionId}`), streaming em tempo real via SSE e cancelamento.

### Regra de Diretórios
- Todos os arquivos do agente (`pom.xml`, `mvnw`, `mvnw.cmd`, `.mvn/`, `src/`, `deploy/`, `.github/`, `.gitignore`, `README.md`) devem ficar **estritamente na pasta raiz** `K:\spring-projects\run-qa\api-agent\`.

---

## 2. Stack e Configuração Base

### `pom.xml`
- **Parent**: `org.springframework.boot:spring-boot-starter-parent:3.5.15`
- **Coordenadas**: `groupId = br.com.lksystem`, `artifactId = run-qa-agent`, `version = 0.1.0`, `finalName = run-qa-agent`
- **Java**: `17` (`<java.version>17</java.version>`, `<git.commit>local</git.commit>`)
- **Dependências** *(enxutas — sem JPA / Flyway / PostgreSQL)*:
  - `io.jsonwebtoken:jjwt-api:0.11.5`, `jjwt-impl:0.11.5` (`runtime`), `jjwt-jackson:0.11.5` (`runtime`)
  - `spring-boot-starter-web`, `spring-boot-starter-security`, `spring-boot-starter-validation`, `spring-boot-starter-actuator`
  - `org.springdoc:springdoc-openapi-starter-webmvc-ui:2.8.16`
  - `org.projectlombok:lombok` (`optional`)
  - `spring-boot-starter-test`, `spring-security-test` (`test`)
- **Plugins**:
  - `spring-boot-maven-plugin` com goal `build-info` e `<additionalProperties><commit>${git.commit}</commit></additionalProperties>`
  - `maven-compiler-plugin` com annotation processor do Lombok (`compile` e `testCompile`)

### `src/main/resources/application.properties`
- Externalizar todas as configurações via variáveis de ambiente:
  - `spring.application.name=run-qa-agent`
  - `server.port=${APP_PORT:8092}`
  - `security.jwt.secret=${JWT_SECRET:run-qa-default-secret-key-must-be-at-least-32-bytes-long}` *(deve ser idêntico ao `JWT_SECRET` do `run-qa-api`)*
  - `security.jwt.issuer=${JWT_ISSUER:run-qa-api}` *(mesmo `spring.application.name` do backend principal)*
  - `cors.allowed-origins=${APP_CORS_ORIGINS:*}`
  - **Configurações de execução de scripts**:
    - `agent.script.shell=${AGENT_SCRIPT_SHELL:/bin/bash}`
    - `agent.script.default-timeout-seconds=${AGENT_SCRIPT_DEFAULT_TIMEOUT:300}`
    - `agent.script.max-timeout-seconds=${AGENT_SCRIPT_MAX_TIMEOUT:1800}`
    - `agent.script.max-output-bytes=${AGENT_SCRIPT_MAX_OUTPUT_BYTES:1048576}` *(1 MB por execução para evitar OOM)*
    - `agent.script.max-concurrent-jobs=${AGENT_SCRIPT_MAX_CONCURRENT_JOBS:4}`
    - `agent.script.history-limit=${AGENT_SCRIPT_HISTORY_LIMIT:100}`
    - `agent.script.allowed-workdir=${AGENT_SCRIPT_ALLOWED_WORKDIR:}` *(opcional: restringe o diretório de trabalho)*
  - **Actuator / version**:
    - `management.endpoints.web.exposure.include=health,info`
    - `management.info.build.enabled=true`

---

## 3. Estrutura de Pacotes (`br.com.lksystem.runqaagent`)

```text
br.com.lksystem.runqaagent/
├── RunQaAgentApplication.java
├── common/
│   ├── config/
│   │   ├── AsyncConfig.java              # ThreadPoolTaskExecutor ("scriptExecutor")
│   │   └── CorsConfig.java
│   ├── model/
│   │   └── ErrorResponse.java
│   └── security/
│       ├── AuthenticatedPrincipal.java   # Record (userId, username, role) extraído do JWT
│       ├── JwtFilter.java                # Valida JWT via secret compartilhado (sem DB)
│       ├── JwtTokenValidator.java        # Validação HS256 + requireIssuer("run-qa-api")
│       └── SecurityConfig.java
├── exception/
│   ├── BusinessException.java
│   ├── GlobalExceptionHandler.java
│   └── ResourceNotFoundException.java
└── features/
    ├── health/
    │   ├── controller/HealthController.java
    │   └── dto/HealthResponseDto.java
    ├── script/
    │   ├── controller/ScriptExecutionController.java
    │   ├── dto/
    │   │   ├── ScriptExecuteRequestDto.java
    │   │   ├── ScriptExecuteAcceptedDto.java
    │   │   └── ScriptExecutionStatusDto.java
    │   ├── enums/ExecutionStatus.java    # QUEUED, RUNNING, SUCCEEDED, FAILED, TIMED_OUT, CANCELLED
    │   ├── model/ScriptExecutionJob.java # Estado em memória + buffers stdout/stderr + Process ref
    │   ├── repository/InMemoryExecutionStore.java
    │   └── service/
    │       ├── ScriptExecutionService.java
    │       └── ScriptExecutionServiceImpl.java
    └── version/
        └── VersionController.java
```

---

## 4. Autenticação Compartilhada com o Backend Principal (`run-qa-api`)

O `run-qa-api` gera tokens JWT assinados com `HS256` contendo:
- `iss`: `run-qa-api`
- `sub`: `<UUID do usuário>`
- `username`: `<nome do usuário>`
- `role`: `ADMIN` ou `COMMON`

No `run-qa-agent`:
1. `JwtTokenValidator` valida a assinatura com `Keys.hmacShaKeyFor(secret.getBytes(UTF_8))` usando o **mesmo `JWT_SECRET`** do `run-qa-api`, exigindo `requireIssuer(jwtIssuer)` e validando expiração (`exp`).
2. `JwtFilter` lê `Authorization: Bearer <token>`, valida o token sem consultar banco de dados, instancia `AuthenticatedPrincipal(userId, username, role)` e registra no `SecurityContextHolder` com a autoridade `ROLE_<role>`.
3. `SecurityConfig` (stateless):
   - **`permitAll()`**:
     - `GET /api/v1/public/health` *(checkhealth principal do agente)*
     - `GET /api/v1/public/version`
     - `/actuator/health`, `/actuator/info`
     - `/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`
   - **`authenticated()`** *(ou `hasRole("ADMIN")` se desejado restringir execução)*:
     - `/api/v1/scripts/**` *(recomendação: exigir `authenticated()` para leitura/acompanhamento e `hasRole("ADMIN")` ou `hasAnyRole("ADMIN", "COMMON")` configurável para disparo/cancelamento)*.

---

## 5. Endpoints e Contratos

### 5.1. Checkhealth (`HealthController`)
- **`GET /api/v1/public/health`** (`permitAll()`)
  - Resposta `200 OK` (`HealthResponseDto`):
    ```json
    {
      "status": "UP",
      "service": "run-qa-agent",
      "version": "0.1.0",
      "hostname": "srv-linux-01",
      "osName": "Linux",
      "osArch": "amd64",
      "uptimeSeconds": 1245,
      "activeExecutions": 1,
      "timestamp": "2026-12-19T00:35:00"
    }
    ```
  - Serve tanto para monitoramento quanto para o botão **"Pesquisar Agente"** do frontend (`POST /api/v1/agent-apis/discover` do `run-qa-api`).

### 5.2. Versão (`VersionController`)
- **`GET /api/v1/public/version`** (`permitAll()`)
  - Retorna `{ name, version, commit, buildTime }` lido de `BuildProperties`.

### 5.3. Execução Assíncrona de Scripts Linux (`ScriptExecutionController`)

#### 1) Disparar execução assíncrona
- **`POST /api/v1/scripts/execute`**
- Request (`ScriptExecuteRequestDto`):
  ```json
  {
    "script": "uname -a && ls -la /tmp",
    "workingDirectory": "/tmp",
    "timeoutSeconds": 60,
    "environment": {
      "ENV": "qa"
    }
  }
  ```
  - Validações: `script` obrigatório (`@NotBlank`), `timeoutSeconds` opcional (entre `1` e `agent.script.max-timeout-seconds`).
- Comportamento:
  1. Cria `ScriptExecutionJob` com `executionId` (UUID), `status = QUEUED`, `requestedBy = principal.username()`.
  2. Armazena no `InMemoryExecutionStore` (com limpeza automática ao exceder `history-limit`).
  3. Dispara execução assíncrona no `ThreadPoolTaskExecutor` (`scriptExecutor`) usando `ProcessBuilder(shell, "-c", script)`.
  4. Retorna imediatamente **`202 Accepted`** (`ScriptExecuteAcceptedDto`):
     ```json
     {
       "executionId": "c6f3e2d1-...",
       "status": "QUEUED",
       "requestedBy": "admin",
       "createdAt": "2026-12-19T00:40:00",
       "statusUrl": "/api/v1/scripts/c6f3e2d1-...",
       "streamUrl": "/api/v1/scripts/c6f3e2d1-.../stream"
     }
     ```

#### 2) Consultar status e saída de terminal (`cmd`)
- **`GET /api/v1/scripts/{executionId}`**
- Resposta `200 OK` (`ScriptExecutionStatusDto`):
  ```json
  {
    "executionId": "c6f3e2d1-...",
    "status": "SUCCEEDED",
    "exitCode": 0,
    "stdout": "Linux srv-linux-01 6.8.0 ...\n",
    "stderr": "",
    "combinedOutput": "Linux srv-linux-01 6.8.0 ...\n",
    "truncated": false,
    "workingDirectory": "/tmp",
    "requestedBy": "admin",
    "createdAt": "2026-12-19T00:40:00",
    "startedAt": "2026-12-19T00:40:00",
    "finishedAt": "2026-12-19T00:40:02",
    "durationMs": 1840
  }
  ```

#### 3) Streaming de saída em tempo real *(opcional / recomendado)*
- **`GET /api/v1/scripts/{executionId}/stream`** (`produces = MediaType.TEXT_EVENT_STREAM_VALUE`)
- Usa `SseEmitter` para enviar cada linha de saída do terminal conforme o processo Linux escreve em `stdout`/`stderr`, finalizando com evento `done` contendo `status` e `exitCode`.

#### 4) Listar execuções recentes
- **`GET /api/v1/scripts`**
- Retorna lista resumida das execuções recentes (ordenadas da mais nova para a mais antiga), útil para auditoria e acompanhamento no painel.

#### 5) Cancelar execução em andamento
- **`POST /api/v1/scripts/{executionId}/cancel`**
- Se o job estiver `QUEUED` ou `RUNNING`, encerra a árvore de processos (`process.descendants().forEach(ProcessHandle::destroyForcibly)` + `process.destroyForcibly()`), marca como `CANCELLED` e retorna `200 OK` com o status atualizado.

---

## 6. Detalhes Técnicos da Execução no Linux & Segurança

1. **Captura segura de `stdout` e `stderr`**:
   - Ler `process.getInputStream()` e `process.getErrorStream()` de forma concorrente (threads dedicadas) para evitar deadlock por enchimento de buffer do pipe do SO.
   - Manter tanto `stdout`/`stderr` separados quanto `combinedOutput` na ordem cronológica de emissão.
   - Aplicar limite de bytes (`agent.script.max-output-bytes`); se exceder, sinalizar `truncated = true` sem travar o processo.
2. **Timeout e encerramento limpo**:
   - Utilizar `process.waitFor(timeoutSeconds, TimeUnit.SECONDS)`.
   - Caso expire, matar processos filhos (`descendants()`) e o processo pai com `destroyForcibly()`, marcando `status = TIMED_OUT`.
3. **Compatibilidade de testes em Windows (desenvolvimento local)**:
   - Em Linux (produção), usa `/bin/bash -c <script>` (configurável em `agent.script.shell`).
   - Em testes unitários/locais no Windows, permitir configurar o shell via propriedade (`cmd.exe /c` ou mock de executor) para que `mvnw test` rode sem falhas também em Windows.
4. **Restrições opcionais de segurança**:
   - `agent.script.allowed-workdir`: quando preenchido, valida via `Path.toRealPath()` que `workingDirectory` está contido dentro do diretório autorizado.
   - Auditoria em log (`INFO`) contendo `executionId`, `username` do JWT, `workingDirectory`, `status`, `exitCode` e `durationMs`.

---

## 7. Scripts de Deploy e CI/CD

Criar na raiz de `api-agent/`:
- `deploy/run-qa-agent.service` (systemd unit apontando para `/app/run-qa-agent/run-qa-agent.jar` com `EnvironmentFile=/app/run-qa-agent/environment`)
- `deploy/server-setup.sh` (provisionamento na VPS Linux com geração/configuração do `JWT_SECRET` compartilhado com o `run-qa-api`, sem precisar de container Postgres)
- `.github/workflows/ci-deploy.yml` (testes Maven, `build-info`, auto tag `vX.Y.Z`, deploy SSH condicional)
- `.gitignore`, `mvnw`, `mvnw.cmd`, `README.md`

---

## 8. Verificação (quando for implementar)

```powershell
# Na raiz K:\spring-projects\run-qa\api-agent\
.\mvnw.cmd -B clean package "-Dgit.commit=init010"
```
- Validar que `GET /api/v1/public/health` retorna `200 OK` sem autenticação.
- Validar que `POST /api/v1/scripts/execute` rejeita requisições sem token ou com JWT assinado por segredo diferente (`401`/`403`).
- Validar que um token JWT real emitido pelo `run-qa-api` (mesmo `JWT_SECRET` e `issuer = run-qa-api`) autentica corretamente no `run-qa-agent`.
- Validar fluxo assíncrono completo: `POST /api/v1/scripts/execute` (`202 Accepted`) → polling em `GET /api/v1/scripts/{executionId}` até `SUCCEEDED` com captura correta de `stdout`, `stderr` e `exitCode`, além de teste de timeout (`TIMED_OUT`) e cancelamento (`CANCELLED`).
