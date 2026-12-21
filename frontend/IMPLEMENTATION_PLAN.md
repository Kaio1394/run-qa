# Plano de Implantação — Frontend (`run-qa-web`)

> **Pasta Raiz do Projeto Frontend**: `K:\spring-projects\run-qa\frontend`
> **Skill de Referência**: `lksystem-sei-ui` (Identidade visual institucional do **InspecHub** / SEI)

---

## 1. Objetivo e Regras Gerais

Criar o frontend **`run-qa-web`** em React + TypeScript + Vite seguindo rigorosamente a identidade visual institucional do **InspecHub** (`lksystem-sei-ui`), adaptado para arquitetura **Single-Tenant** (sem cadastro ou seleção de Workspace), consumindo a API `run-qa-api` para autenticação JWT, gestão de usuários (`ADMIN`) e descoberta + CRUD de **APIs Agente**.

### Regra de Diretórios
- Todos os arquivos do frontend (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/`, `public/`, `.env.example`, `.gitignore`, `README.md`) devem ficar **estritamente na pasta raiz** `K:\spring-projects\run-qa\frontend\`.

---

## 2. Stack e Design System (Padrão InspecHub / SEI)

### Dependências (`package.json`)
- `name`: `"run-qa-web"`, `version`: `"0.1.0"`
- React `18.3.x`, React DOM `18.3.x`, `lucide-react`, TypeScript `5.6.x`, Vite `6.x`, `@vitejs/plugin-react`.
- Proxy de desenvolvimento em `vite.config.ts`: `/api` → `http://localhost:8080`.
- `public/version.json` e constante `__APP_VERSION__` injetada no build.

### Tokens Visuais (`src/index.css`)
Replicar os tokens institucionais do InspecHub (`lksystem-sei-ui`):
- `--bg: #eef1f4` (fundo da página)
- `--surface: #ffffff` (cards com `1px solid #d8e0e8` e `border-radius: 6px`)
- `--navy: #003366` / `--navy-dark: #002244` (topbar, item ativo do menu, botões primários, cabeçalhos de tabela)
- `--text: #1f2933` / `--muted: #64748b`
- Fonte: `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- Estrutura `.sei-page`, `.sei-topbar` (`60px`), `.sei-body` (`max-width: 1320px`), `.sei-sidebar` (`240px`, cabeçalho `MENU DE OPERAÇÕES`), `.sei-nav-item`, `.sei-main`, `.sei-table` (thead `#003366` texto branco `11.5px` uppercase), `.sei-footer`.

---

## 3. Estrutura de Arquivos (`src/`)

```text
frontend/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── .env.example
├── .gitignore
├── README.md
├── public/
│   └── version.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── api/
    │   └── client.ts
    ├── pages/
    │   ├── LoginPage.tsx
    │   └── DashboardPage.tsx
    └── components/
        ├── HomeSection.tsx
        ├── AgentApisSection.tsx
        ├── AgentSearchModal.tsx
        └── SettingsSection.tsx
```

---

## 4. Telas, Fluxos e Permissões

### 4.1. Camada de API (`src/api/client.ts`)
- Wrapper `fetch` tipado com injeção automática de `Authorization: Bearer <token>` e limpeza de sessão em respostas `401`.
- Métodos:
  - Auth/Meta: `getBootstrapStatus()`, `login(username, password)`, `register(username, password, fullName?)`, `getMe()`, `getApiVersion()`
  - Usuários (`ADMIN`): `getUsers()`, `createUser()`, `updateUser()`, `deleteUser()`
  - APIs Agente: `getAgentApis()`, `discoverAgentApi(url, port)`, `createAgentApi()`, `updateAgentApi()`, `deleteAgentApi()`

### 4.2. Tela de Login (`src/pages/LoginPage.tsx`)
- Card institucional centralizado (`max-width: 640px`) com barra superior `#003366` (**sem** opção de Workspace).
- Ao carregar, consulta `GET /api/v1/auth/bootstrap-status`:
  - Se `firstUserBootstrap === true`: exibe alternador entre **Login** e **Criar Administrador Inicial** (`username`, `password` e `fullName` opcional — **sem e-mail**).
  - Após o bootstrap: exibe apenas **AUTENTICAÇÃO DE USUÁRIO CADASTRADO** (`username`, `password`, botão `CONFIRMAR ACESSO`).
- Barra inferior de status: `Terminal: RUN-QA-WEB` à esquerda e `STATUS: OPERACIONAL` à direita.

### 4.3. Shell Principal (`src/pages/DashboardPage.tsx`)
- **Topbar (`#003366`)**:
  - Esquerda: ícone + `RUN-QA` + subtítulo institucional.
  - Direita: `username` (ou `fullName`), badge da role (`ADMIN` ou `COMMON`) e botão **Sair**.
- **Sidebar (`MENU DE OPERAÇÕES`)**:
  1. **Início** (`HomeSection`)
  2. **APIs Agente** (`AgentApisSection`)
  3. **Configurações** (`SettingsSection`)
- **Rodapé (`.sei-footer`)**:
  - Esquerda: `Run-QA • Sistema Institucional`
  - Direita: `Web v0.1.0 • API vX.Y.Z` (consumido de `GET /api/v1/public/version`).

### 4.4. Página Inicial (`src/components/HomeSection.tsx`)
- Boas-vindas com resumo do ambiente, status de conectividade com a API principal (`/api/v1/public/version`), indicação da role logada (`ADMIN` ou `COMMON`) e atalhos rápidos para **APIs Agente** e **Configurações**.

### 4.5. Menu `APIs Agente` (`AgentApisSection.tsx` + `AgentSearchModal.tsx`)
- **Ação Principal**: Botão **"Pesquisar Agente"** no topo da seção (junto com filtro rápido na lista).
- **Modal `AgentSearchModal`**:
  - Abre uma janela modal institucional (`#003366`) para informar **URL** e **Porta** da API Agente.
  - Botão para **Pesquisar / Testar Conexão** (`POST /api/v1/agent-apis/discover`), exibindo o resultado (`reachable`, `statusCode`, `resolvedUrl`, mensagem).
  - Campos de **Nome** e **Descrição** + botão **Salvar** integrado ao CRUD (`POST /api/v1/agent-apis` para novo registro ou `PUT /api/v1/agent-apis` para edição).
- **Tabela Institucional (`#003366`)**:
  - Lista todas as APIs Agente salvas (`Nome`, `URL`, `Porta`, `Descrição`, `Status`) com ações de CRUD (**Editar**, **Ativar/Inativar**, **Excluir** — visíveis conforme a role do usuário).

### 4.6. Página `Configurações` (`src/components/SettingsSection.tsx`)
- **Perfil e Sessão** (`COMMON` e `ADMIN`): exibe `username`, `fullName` (quando preenchido), `role` e status retornados por `GET /api/v1/me`.
- **Gestão de Usuários** (exclusivo `ADMIN`):
  - Formulário para cadastrar novos usuários com `username`, `password`, `fullName` (opcional) e `role` (`ADMIN` ou `COMMON`) — **sem campo de e-mail**.
  - Tabela `#003366` listando usuários (`/api/v1/users`) com ações para ativar/inativar e remover.

---

## 5. Verificação (quando for implementar)

```powershell
# Na raiz K:\spring-projects\run-qa\frontend\
npm install
npm run build
```
- Validar build limpo em `dist/` sem erros TypeScript ou Vite.
- Validar ponta a ponta com o backend:
  1. Bootstrap inicial do primeiro `ADMIN` sem e-mail.
  2. Login, exibição do `username` + badge de role no Topbar e versão no rodapé.
  3. Fluxo do botão **Pesquisar Agente** (modal com `URL` e `Porta` → pesquisar → salvar no CRUD → editar/excluir).
  4. Diferença de visibilidade em **Configurações** entre `ADMIN` e `COMMON`.
