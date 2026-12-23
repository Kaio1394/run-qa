# Run-QA — Plataforma Institucional de Automação de Testes e Fluxos

O **Run-QA** é uma plataforma web para criação, execução, agendamento e auditoria de fluxos visuais de automação de QA (no estilo **Automation Anywhere A360** com visões `Flow` e `List`), projetada para rodar **100% offline** em ambientes corporativos (incluindo **Red Hat Enterprise Linux 8/9** sem acesso à internet) e também em desenvolvimento local no Windows.

---

## Documentação Estruturada (para IAs e Desenvolvedores)

| Documento | Para que serve |
|---|---|
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Arquitetura completa, mapa de pastas, tabelas Flyway `V1`..`V7`, motores de execução (navegador vs orquestrador server-side) e invariantes técnicos |
| [`docs/API_REFERENCE.md`](./docs/API_REFERENCE.md) | Contrato REST completo do Backend (`run-qa-api`) e dos Agentes remotos (scripts, arquivos, TIBCO RV, SQL, agendamentos) |
| [`docs/AI_WORKFLOW_SCHEMA.md`](./docs/AI_WORKFLOW_SCHEMA.md) | Schema `.runqa.json` completo de todos os 14 nós, variáveis, arestas, exemplo pronto e prompt para qualquer IA gerar cenários importáveis |
| [`docs/DEPLOYMENT_AND_OPS.md`](./docs/DEPLOYMENT_AND_OPS.md) | CI/CD, pacotes `.zip` offline na Release `latest`, comandos de atualização no Linux e troubleshooting |

---

## Arquitetura do Sistema

```
┌────────────────────────────────┐        /api/*         ┌──────────────────────────────────────┐
│   Frontend (run-qa-web)        │ ────────────────────▶ │   Backend (run-qa-api)               │
│   React + TypeScript + Vite    │  Nginx / Vite Proxy   │   Java 17 (Spring Boot + H2 + JDBC)  │
│   Porta padrão: 5191           │                       │   ou Python 3.6+ Stdlib + SQLite     │
└────────────────────────────────┘                       │   Porta padrão: 8091                 │
                │                                        └──────────────────────────────────────┘
                │  JWT HS256 compartilhado (Bearer)                         │
                ▼                                                           │ JDBC (Oracle ojdbc11,
┌────────────────────────────────┐                                          │ Postgres, MySQL, SQLServer)
│   Agentes Remotos (Linux/Win)  │                                          ▼
│   - api-agent-python-stdlib    │                               ┌──────────────────────┐
│     (Python 3.6+ Zero-Deps)    │                               │  Bancos Corporativos │
│   - api-agent (Java 17)        │                               │  (Oracle, etc.)      │
│   Porta padrão: 9043           │                               └──────────────────────┘
└────────────────────────────────┘
   │  Scripts (Bash / PS / CMD)
   │  Ações em Arquivos
   │  TIBCO Rendezvous (libtibrv64.so / tibrv64.dll via ctypes)
```

---

## Estrutura do Repositório

| Pasta / Arquivo | Descrição |
|---|---|
| `frontend/` | Interface web institucional (React + TypeScript + Vite) com editor visual de fluxos, menus operacionais, seletor de idioma **PT / EN** e instalador Nginx (`install-linux.sh`). |
| `backend/` | Backend principal em **Java 17 + Spring Boot 3.5**, banco em arquivo **H2** (`./data/run_qa_db.mv.db`), migrations Flyway (`V1`–`V6`), drivers JDBC embutidos (**Oracle `ojdbc11`**, PostgreSQL, MySQL, SQL Server) e instalador `systemd` (`install-linux.sh`). |
| `backend-python/` | Backend alternativo em **Python 3.6+ Zero-Dependências + SQLite** (`server.py`, sem `pip`/`.venv`) com o mesmo contrato REST. |
| `api-agent-python-stdlib/` | **Agente remoto em Python 3.6+ Zero-Dependências** (`agent.py`): executa scripts assíncronos, manipula arquivos e envia mensagens **TIBCO Rendezvous** via `ctypes` (`libtibrv64.so` / `tibrv64.dll`). Ideal para servidores RHEL 8 sem internet. |
| `api-agent/` | Agente remoto em **Java 17 + Spring Boot** (stateless, sem banco). |
| `api-agent-python/` | Agente remoto em Python FastAPI (para ambientes Python 3.11+). |
| `.github/workflows/build-release.yml` | Pipeline de CI/CD que compila, testa e publica automaticamente os `.zip` prontos para deploy offline em **GitHub Releases (`latest`)**. |

---

## Funcionalidades Principais

### 1. Autenticação, Perfis e Segurança
- **JWT HS256 compartilhado:** o mesmo `JWT_SECRET` é usado pelo Backend e pelos Agentes, garantindo que apenas usuários autenticados possam disparar scripts, manipular arquivos ou enviar mensagens TIBCO.
- **Cadastro público fechado por padrão:** na primeira inicialização com banco vazio, o sistema cria automaticamente um usuário `ADMIN` (`admin` / `admin123` ou definido via `--admin-user` e `--admin-password` no instalador).
- **Perfis (`ADMIN` e `COMMON`):**
  - `ADMIN`: gerencia usuários (criar, editar, redefinir senha, ativar/inativar, remover) e cadastra/edita/remove **APIs Agente**.
  - `COMMON`: acessa agentes cadastrados, gerencia templates/conexões, cria e executa fluxos e visualiza o histórico de execuções.
- **Troca da própria senha:** disponível para todos os usuários em **Configurações → Alterar Minha Senha** (`PUT /api/v1/me/password`).

### 2. Menus da Plataforma
- **Início:** visão geral da sessão, status da API e atalhos rápidos.
- **APIs Agente:** cadastro de servidores onde os agentes estão rodando (URL, porta e teste de descoberta). Disponível globalmente para todos os usuários nos fluxos.
- **Bancos de Dados:** cadastro de conexões **Oracle** (padrão, via `ojdbc11` Thin — sem precisar de Instant Client), PostgreSQL, MySQL, SQL Server e H2, com **Testar Conexão**, editar, inativar e remover.
- **Templates TIBCO:** cadastro dos arquivos JSON de configuração das tags TIBCO (`tibcoConfig` + `messages[].tags[]`). Ao carregar o `.json`, todas as tags aparecem automaticamente em uma grade editável (Tag ID, Tipo e Valor/Placeholder).
- **Fluxo (Workflows):** listagem de fluxos salvos, **Importar / Exportar (`.runqa.json`)** e editor visual em tela cheia com zoom, pan (arrastar com botão do meio / Ctrl) e conexões manuais.
- **Execuções:** histórico global de auditoria exibindo quem executou, qual workflow, status (`RUNNING`, `SUCCEEDED`, `FAILED`, `CANCELLED`), duração e console completo.
- **Configurações:** perfil, troca de senha e gestão de usuários (para `ADMIN`).
- **Idioma (`PT | EN`):** seletor no topo da tela que traduz os menus, controles e nomes dos nós.

### 3. Nós Disponíveis no Editor de Fluxos

| Nó | Descrição |
|---|---|
| **Log** | Grava mensagens (com `{{VARIAVEL}}`) ou saída encadeada de scripts em arquivo no servidor do agente (Linux ou Windows), em modo acrescentar (`>>`) ou sobrescrever (`>`). |
| **Executar Script** (`Run Script`) | Executa comandos/scripts assíncronos no agente (`auto`, `bash`, `powershell`, `cmd`), com diretório de trabalho, timeout e captura de saída em variável. |
| **Arquivo** (`File`) | Operações de filesystem no agente (Linux e Windows): `READ`, `WRITE`, `APPEND`, `COPY`, `MOVE`, `DELETE`, `EXISTS`, `LIST_DIR`, `MKDIR`. |
| **Chamar API** (`HTTP Request`) | Requisições REST (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) via proxy do backend, salvando **Response Body** e **HTTP Status (`int`)** em variáveis separadas. |
| **Banco de Dados (SQL)** (`Database (SQL)`) | Executa `SELECT`, `INSERT`, `UPDATE`, `DELETE` em qualquer conexão cadastrada (Oracle, Postgres, MySQL, SQL Server, H2), com replace de `{{VARIAVEL}}` na query e variáveis opcionais de resultado e contagem de linhas. |
| **TIBCO Rendezvous** | Seleciona um **Template TIBCO** salvo + massa CSV (`subject;mensagem`, por caminho no servidor ou upload direto), resolve os placeholders (`@MESSAGE@`, `@DATE@`, `@DATETIME@`, `@MILLISECONDS@`, `@COUNT_MILLISECONDS@`, `@COUNTER@`, `@SEQ_NUM(nome)@` e `{{VAR}}`), suporta **Modo Simulação (Dry-Run)** e exibe no console todas as mensagens enviadas. |
| **IF (Condição)** (`IF (Condition)`) | Desvio condicional com múltiplas regras (`AND` / `OR`) para Texto, Números, Listas e existência de Arquivos, com saídas independentes **Sim** e **Não**. |
| **Assert** | Validações de QA com múltiplas regras (`AND` / `OR`), suporte a `{{VARIAVEL}}`, mensagem de falha customizada, modo **Hard Assert** (falha a execução) ou **Soft Assert** (loga e continua), e variável opcional (`PASS`/`FAIL`). |

### 4. Recursos Extras do Editor de Fluxos
- **Variáveis do Fluxo:** 3 escopos (**Interna**, **Input** e **Output**) e 3 tipos (**`string`**, **`int`**, **`list`**), utilizáveis em qualquer campo compatível com `{{NOME_DA_VARIAVEL}}`.
- **Comentar / Desativar Nó:** clique com o **botão direito** sobre qualquer nó → **Comentar nó (desativar)**. O nó fica marcado como `COMENTADO`, não é validado nem executado, e o fluxo continua automaticamente para o próximo nó conectado.

---

## Instalação Offline no Linux (RHEL 8/9, Ubuntu, Debian)

Baixe os pacotes prontos (já compilados pelo CI/CD) em:
**https://github.com/Kaio1394/run-qa/releases/tag/latest**

### 1. Backend Java (`run-qa-backend-java.zip`)
```bash
unzip run-qa-backend-java.zip -d /apps/run-qa/backend
cd /apps/run-qa/backend
bash install-linux.sh \
  --port 8091 \
  --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
  --admin-user "admin" \
  --admin-password "sua-senha-admin" \
  --non-interactive
```
- **Banco H2 em arquivo:** `/opt/run-qa-api/data/run_qa_db.mv.db` (preservado em atualizações).

### 2. Frontend (`run-qa-frontend.zip`)
```bash
unzip run-qa-frontend.zip -d /apps/run-qa/frontend
cd /apps/run-qa/frontend
bash install-linux.sh \
  --port 5191 \
  --api-url "http://127.0.0.1:8091" \
  --non-interactive
```
*(No RHEL 8 com SELinux ativo, caso ocorra `502 Bad Gateway`, execute uma única vez: `setsebool -P httpd_can_network_connect 1`.)*

### 3. Agente Python 3.6+ Zero-Dependências (`run-qa-agent-python-py36.zip`)
```bash
unzip run-qa-agent-python-py36.zip -d /apps/run-qa/agent
cd /apps/run-qa/agent
bash install-linux.sh \
  --port 9043 \
  --jwt-secret "33f4dec8-d2a4-4362-8a7a-88a0dd9b8a04" \
  --tibrv-lib-path "/opt/tibco/tibrv/8.5/lib" \
  --non-interactive
```
> **Importante:** o `--jwt-secret` do agente deve ser **idêntico** ao do backend.

---

## Atualização Rápida em Produção

- **Somente Frontend:**
  ```bash
  rm -rf /var/www/run-qa-web/* && cp -r dist/* /var/www/run-qa-web/
  ```
- **Somente Agente Python 3.6+:**
  ```bash
  cp -f agent.py /opt/run-qa-agent-py36/agent.py && systemctl restart run-qa-agent-py36
  ```
- **Somente Backend Java:**
  ```bash
  cp -f run-qa-api.jar /opt/run-qa-api/run-qa-api.jar && systemctl restart run-qa-api
  ```

---

## Execução Local (Windows)

Na raiz do projeto existem scripts `.bat` prontos para subir cada componente localmente:
- `start-backend.bat` — sobe o Backend Java (porta `8091`, banco H2 local)
- `start-backend-python.bat` — sobe o Backend Python 3.6+ Zero-Dependências (porta `8091`, SQLite local)
- `start-frontend.bat` — sobe o Frontend React/Vite (porta `5191`, proxy `/api` → `localhost:8091`)
- `start-agent.bat` / `start-agent-python.bat` — sobe o Agente local

---

## CI/CD (GitHub Actions)

A cada `push` na branch `main`, o workflow `.github/workflows/build-release.yml` executa automaticamente:
1. Build e testes do **Backend Java** (`run-qa-api.jar`) e **Agente Java** (`run-qa-agent.jar`);
2. Testes automatizados do **Backend Python** e **Agente Python 3.6+**;
3. Build de produção do **Frontend** (`dist/`);
4. Empacotamento e publicação dos 5 `.zip` offline na Release `latest`.
