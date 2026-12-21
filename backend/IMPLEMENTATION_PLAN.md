# Plano de Implantação — Backend (`run-qa-api`)

> **Pasta Raiz do Projeto Backend**: `K:\spring-projects\run-qa\backend`
> **Skill de Referência**: `spring-single-tenant-starter` (Single-Tenant — SEM workspaces / SEM multi-tenancy)

---

## 1. Objetivo e Regras Gerais

Criar a API REST **`run-qa-api`** em Java 17 + Spring Boot 3.5+, seguindo rigorosamente a arquitetura Single-Tenant com autenticação JWT stateless, controle de acesso por roles (`ADMIN` e `COMMON`), SemVer (`0.1.0`) + `build-info`, Flyway + PostgreSQL 16 e **sem campo `email`** no modelo de usuários (mantendo `full_name` como opcional).

### Regra de Diretórios
- Todos os arquivos do backend (`pom.xml`, `mvnw`, `mvnw.cmd`, `.mvn/`, `src/`, `deploy/`, `.github/`, `.gitignore`, `README.md`) devem ficar **estritamente na pasta raiz** `K:\spring-projects\run-qa\backend\`.

---

## 2. Stack e Configuração Base

### `pom.xml`
- **Parent**: `org.springframework.boot:spring-boot-starter-parent:3.5.15`
- **Coordenadas**: `groupId = br.com.lksystem`, `artifactId = run-qa-api`, `version = 0.1.0`, `finalName = run-qa-api`
- **Java**: `17` (`<java.version>17</java.version>`, `<git.commit>local</git.commit>`)
- **Dependências**:
  - `io.jsonwebtoken:jjwt-api:0.11.5`, `jjwt-impl:0.11.5` (`runtime`), `jjwt-jackson:0.11.5` (`runtime`)
  - `org.flywaydb:flyway-core`, `org.flywaydb:flyway-database-postgresql`
  - `spring-boot-starter-data-jpa`, `spring-boot-starter-security`, `spring-boot-starter-web`, `spring-boot-starter-validation`, `spring-boot-starter-actuator`
  - `org.springdoc:springdoc-openapi-starter-webmvc-ui:2.8.16`
  - `org.postgresql:postgresql` (`runtime`)
  - `org.projectlombok:lombok` (`optional`)
  - `spring-boot-starter-test`, `spring-security-test` (`test`)
- **Plugins**:
  - `spring-boot-maven-plugin` com goal `build-info` e `<additionalProperties><commit>${git.commit}</commit></additionalProperties>`
  - `maven-compiler-plugin` com annotation processor do Lombok (`compile` e `testCompile`)

### `src/main/resources/application.properties`
- Externalizar variáveis de ambiente:
  - `spring.application.name=run-qa-api`
  - `server.port=${APP_PORT:8080}`
  - `spring.datasource.url=${APP_DB_URL:jdbc:postgresql://localhost:5432/run_qa_db}`
  - `spring.datasource.username=${APP_DB_USERNAME:app}`
  - `spring.datasource.password=${APP_DB_PASSWORD:app_dev_password}`
  - `spring.jpa.hibernate.ddl-auto=validate`, `spring.jpa.open-in-view=false`
  - `spring.flyway.enabled=true`, `spring.flyway.locations=classpath:db/migration`, `spring.flyway.baseline-on-migrate=true`
  - `security.jwt.secret=${JWT_SECRET:run-qa-default-secret-key-must-be-at-least-32-bytes-long}`
  - `security.jwt.expiration=${JWT_EXPIRATION:86400000}`
  - `cors.allowed-origins=${APP_CORS_ORIGINS:*}`
  - `app.registration.enabled=${APP_REGISTRATION_ENABLED:false}`
  - `management.endpoints.web.exposure.include=health,info`, `management.info.build.enabled=true`

### `src/main/resources/messages.properties` (UTF-8 sem BOM)
- `exception.user.already.exists=O nome de usuário ''{0}'' já está em uso.`
- `exception.registration.closed=O cadastro público está desativado. Solicite acesso a um administrador.`
- `exception.invalid.credentials=Usuário ou senha inválidos.`
- `exception.forbidden=Você não tem permissão para esta ação.`
- `exception.agent.api.already.exists=Já existe uma API Agente cadastrada com o nome ''{0}''.`
- *(Sem nenhuma mensagem relacionada a e-mail.)*

---

## 3. Migrations Flyway (`src/main/resources/db/migration/`)

Todas as constraints (`UNIQUE`, `FOREIGN KEY`, `INDEX`) devem ser definidas **exclusivamente** nas migrations SQL (nunca via `@Table(uniqueConstraints = ...)` nas entidades JPA).

### `V1__create_table_users.sql`
```sql
CREATE TABLE tb_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(100) NOT NULL,
    password VARCHAR(255) NOT NULL,
    full_name VARCHAR(150),
    role VARCHAR(30) NOT NULL DEFAULT 'COMMON',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_username UNIQUE (username)
);

CREATE INDEX idx_users_role ON tb_users(role);
```

### `V2__create_table_agent_apis.sql`
```sql
CREATE TABLE tb_agent_apis (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    url VARCHAR(255) NOT NULL,
    port INTEGER,
    description TEXT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_agent_apis_name UNIQUE (name)
);

CREATE INDEX idx_agent_apis_active ON tb_agent_apis(active);
```

---

## 4. Estrutura de Pacotes (`br.com.lksystem.runqa`)

```text
br.com.lksystem.runqa/
├── RunQaApiApplication.java
├── common/
│   ├── config/CorsConfig.java
│   ├── entity/BaseEntity.java
│   ├── model/ErrorResponse.java
│   ├── security/
│   │   ├── CurrentUser.java
│   │   ├── JwtFilter.java
│   │   ├── JwtService.java
│   │   ├── JwtServiceImpl.java
│   │   └── SecurityConfig.java
│   └── service/BaseService.java
├── exception/
│   ├── BusinessException.java
│   ├── ForbiddenOperationException.java
│   ├── GlobalExceptionHandler.java
│   ├── InvalidCredentialsException.java
│   ├── ResourceNotFoundException.java
│   └── UserAlreadyExistsException.java
└── features/
    ├── auth/
    │   ├── controller/{AuthController,MeController}.java
    │   ├── dto/{LoginRequestDto,RegisterRequestDto,AuthResponseDto,BootstrapStatusDto}.java
    │   └── service/{AuthService,AuthServiceImpl}.java
    ├── user/
    │   ├── controller/UserController.java
    │   ├── dto/{UserCreateDto,UserUpdateDto,UserDeleteDto,UserGetDto}.java
    │   ├── entity/UserEntity.java
    │   ├── enums/Role.java
    │   ├── repository/UserRepository.java
    │   └── service/{UserService,UserServiceImpl}.java
    ├── agentapi/
    │   ├── controller/AgentApiController.java
    │   ├── dto/{AgentApiCreateDto,AgentApiUpdateDto,AgentApiDeleteDto,AgentApiGetDto,AgentDiscoverRequestDto,AgentDiscoverResponseDto}.java
    │   ├── entity/AgentApiEntity.java
    │   ├── repository/AgentApiRepository.java
    │   └── service/{AgentApiService,AgentApiServiceImpl}.java
    └── version/
        └── VersionController.java
```

---

## 5. Regras de Negócio e Endpoints

### Segurança (`SecurityConfig`)
- **`permitAll()`**: `/api/v1/auth/**`, `/api/v1/public/**`, `/actuator/health`, `/actuator/info`, `/swagger-ui/**`, `/swagger-ui.html`, `/v3/api-docs/**`.
- **`hasRole("ADMIN")`**:
  - `/api/v1/users/**`
  - `POST`, `PUT`, `DELETE` em `/api/v1/agent-apis/**` (exceto `/api/v1/agent-apis/discover`)
- **`authenticated()`**: `/api/v1/me`, `GET /api/v1/agent-apis/**`, `POST /api/v1/agent-apis/discover` e demais rotas.

### Feature `auth`
- `GET /api/v1/auth/bootstrap-status` → `{ registrationOpen, firstUserBootstrap }`
- `POST /api/v1/auth/register` → `RegisterRequestDto(@NotBlank String username, @NotBlank @Size(min = 6) String password, String fullName)`
  - Se `userRepository.count() == 0`, atribui `Role.ADMIN` ao primeiro usuário.
  - Após o bootstrap, com `app.registration.enabled=false`, bloqueia novos registros públicos (`403 Forbidden`).
- `POST /api/v1/auth/login` → `LoginRequestDto(@NotBlank String username, @NotBlank String password)` → retorna `AuthResponseDto(user, token, expiresIn)`.
- `GET /api/v1/me` → retorna `UserGetDto` do usuário autenticado via `CurrentUser.get()`.

### Feature `user` (`/api/v1/users`, exclusivo `ROLE_ADMIN`)
- `Role`: `ADMIN`, `COMMON`.
- `UserEntity`: `tb_users`, `username` (obrigatório/único), `password` (BCrypt), `fullName` (opcional), `role`, `active`. **Sem `email`**.
- Endpoints CRUD: `GET`, `POST`, `PUT`, `DELETE` `/api/v1/users`.

### Feature `agentapi` (`/api/v1/agent-apis`)
- `GET /api/v1/agent-apis` — lista todas as APIs Agente salvas ordenadas por nome.
- `POST /api/v1/agent-apis/discover` — recebe `AgentDiscoverRequestDto(String url, Integer port)`, monta a URL final e realiza uma sondagem HTTP rápida (com timeout curto no servidor, evitando CORS no frontend), retornando `{ reachable, statusCode, resolvedUrl, message }`.
- `POST /api/v1/agent-apis` — cria uma nova API Agente (`name`, `url`, `port`, `description`, `active`).
- `PUT /api/v1/agent-apis` — atualiza uma API Agente existente.
- `DELETE /api/v1/agent-apis` — remove uma API Agente.

### Feature `version`
- `GET /api/v1/public/version` → retorna `name`, `version`, `commit`, `buildTime` a partir de `BuildProperties`.

---

## 6. Scripts de Deploy e CI/CD

Criar na raiz de `backend/`:
- `deploy/run-qa-api.service` (systemd unit)
- `deploy/server-setup.sh` (provisionamento idempotente na VPS Linux)
- `.github/workflows/ci-deploy.yml` (testes com PostgreSQL 16, `build-info`, auto tag `vX.Y.Z`, deploy SSH condicional)
- `.gitignore`, `mvnw`, `mvnw.cmd`, `README.md`

---

## 7. Verificação (quando for implementar)

```powershell
# Na raiz K:\spring-projects\run-qa\backend\
.\mvnw.cmd -B clean package "-Dgit.commit=init010"
```
- Validar geração do JAR `target/run-qa-api.jar` com `META-INF/build-info.properties`.
- Validar testes de autenticação, bootstrap `ADMIN`, bloqueio `403` para `COMMON` em `/api/v1/users` e CRUD/discover de `/api/v1/agent-apis`.
