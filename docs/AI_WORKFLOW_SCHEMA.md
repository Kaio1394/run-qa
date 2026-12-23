# Run-QA — Guia & Schema JSON para Geração de Fluxos por IA

> **Objetivo deste arquivo:** Forneça este documento como contexto para qualquer IA (ChatGPT, Claude, Gemini, Copilot, etc.) junto com a descrição do seu cenário de teste. A IA deverá responder com um **JSON válido no formato `.runqa.json`**, pronto para ser salvo e importado diretamente no menu **Fluxos → Importar** do **Run-QA**.

---

## 1. Estrutura Raiz do Arquivo `.runqa.json`

Todo workflow importável no Run-QA segue exatamente este envelope JSON:

```json
{
  "format": "run-qa-workflow",
  "version": 1,
  "name": "Nome do Cenário de Teste",
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "nodes": [ ],
  "edges": [ ],
  "variables": [ ]
}
```

### Regras Gerais Obrigatórias para a IA
1. **Saída JSON pura e válida** (sem comentários `//`, sem vírgula sobrando no final).
2. **IDs únicos**: cada nó (`nodes[].id`), cada aresta (`edges[].id`), cada variável (`variables[].id`) e cada condição (`conditions[].id`) deve ter um `id` único (ex.: `"n1"`, `"n2"`, `"e1"`, `"v1"`, `"c1"`).
3. **Coordenadas `x` e `y`**: obrigatórias como números em todo nó (ex.: `x: 120`, `y: 100 + idx * 140`). A ordem visual na lista e no fluxograma é definida pelas **arestas (`edges`)**.
4. **IDs de recursos do ambiente (`selectedAgentId`, `connectionId`, `templateId`, `targetWorkflowId`)**: se o usuário não informou o UUID exato, deixe `""` (string vazia). Após importar, o usuário apenas seleciona o Agente / Banco / Template no dropdown do nó.
5. **Nó comentado (desativado)**: qualquer nó aceita `"disabled": true` (opcional). Quando `true`, o motor pula o nó e segue normalmente para o próximo.
6. **Nó `db` (Banco de Dados)**: a variável em `outputVariableName` **DEVE** ser do tipo `"table"`. A variável em `rowCountVariableName` **DEVE** ser do tipo `"int"`.
7. **Nó `break`**: **SÓ PODE** existir dentro de um bloco `loop` (alcançável pela saída `sourceHandle: "loop_body"` de um nó `loop`).
8. **Comparações numéricas em `if`/`assert`**: sempre use `"INT_EQUALS"` (ele faz parse de `Number`, comparando decimais corretamente — ex.: `320.2 == 320.20`). Use `"STRING_EQUALS"` apenas para textos.
9. **SQL com `CASE` ou funções**: sempre adicione `AS NOME_COLUNA` (ex.: `END AS VALUE`) para facilitar o acesso via `{{db_result[0].VALUE}}`.

---

## 2. Variáveis (`variables[]`)

```json
{
  "id": "v1",
  "name": "expected_results",
  "scope": "internal",
  "valueType": "table",
  "defaultValue": "Simbolo,Valor,Regra\nBGIA1,320.20,BGI.F.1.VL.R5.LI\nBGIB2,208.40,BGI.F.2.VE.R4.ND",
  "description": "Gabarito esperado do cenário"
}
```

| Campo | Valores Permitidos | Descrição |
|---|---|---|
| `id` | string única | Ex.: `"v1"` |
| `name` | `[A-Za-z_][A-Za-z0-9_]*` | Sem espaços ou acentos |
| `scope` | `"internal"` \| `"input"` \| `"output"` | `input` aparece como campo quando chamado por `subflow` ou `Agendamentos`; `output` pode ser mapeado de volta para o fluxo pai |
| `valueType` | `"string"` \| `"int"` \| `"list"` \| `"table"` \| `"dictionary"` | Tipo do dado |
| `defaultValue` | string | Valor inicial. Para `table`: CSV (separado por `,` ou `;`) ou JSON array de objetos. Para `dictionary`: JSON objeto `{"k":"v"}` ou linhas `k=v`. Para `list`: JSON array `["a","b"]` ou linhas |
| `description` | string | Descrição opcional |

### Sintaxe de Interpolação de Variáveis (`{{...}}`)
Funciona em praticamente todos os campos de texto (queries SQL, scripts, URLs, headers, bodies, caminhos de arquivo, CSV/config TIBCO, condições de `if`/`assert`, mensagens de erro e inputs de `subflow`):
- Variável simples: `{{minha_var}}`
- Célula de tabela (`table`) por índice (base 0, coluna case-insensitive): `{{tabela[0].VALUE}}`, `{{tabela[0].CLCN_RULE_NAME}}`
- Tamanho de tabela/lista/dicionário: `{{tabela.length}}`
- Chave de dicionário (`dictionary`): `{{config.daemon}}`
- Variáveis automáticas dentro de um **`Loop`** (supondo `itemVariableName: "row"`):
  - Modo `table`: `{{row.Simbolo}}`, `{{row.Valor}}`, `{{row_index}}` (base 0), `{{row_number}}` (base 1), `{{row}}` (JSON da linha)
  - Modo `list`: `{{row}}`, `{{row_index}}`, `{{row_number}}`
  - Modo `dictionary`: `{{row.key}}`, `{{row.value}}`, `{{row_index}}`
  - Modo `times`: `{{row}}` (1..N), `{{row_index}}` (0..N-1)

---

## 3. Conexões / Arestas (`edges[]`)

```json
{
  "id": "e1",
  "source": "n1",
  "target": "n2",
  "sourceHandle": "default"
}
```

| Tipo do Nó `source` | `sourceHandle` | Significado |
|---|---|---|
| Nós sequenciais (`log`, `script`, `file`, `http`, `db`, `tibco`, `assert`, `delay`, `subflow`) | `"default"` | Próximo passo na sequência |
| `step` | `"default"` | Primeiro passo **dentro** do bloco `Step` (os passos internos encadeiam entre si com `"default"`) |
| `if` | `"true"` / `"false"` | Ramo **Sim** (`"true"`) e ramo **Não** (`"false"`) |
| `try_catch` | `"true"` / `"false"` | Bloco protegido **Try** (`"true"`) e tratamento **Catch** (`"false"`) |
| `loop` | `"loop_body"` | Primeiro passo **dentro** do corpo do Loop (os passos internos encadeiam entre si com `"default"`) |
| `loop` | `"default"` | Primeiro passo **após** o término do Loop (ou após um `break`) |

> **Dica de encadeamento:** dentro de um ramo (`true`, `false`, `loop_body`, `step`), ligue o nó pai ao **primeiro** filho usando o handle do ramo, e os filhos seguintes entre si usando `"default"`:
> `loop --loop_body--> db1 --default--> assert1 --default--> assert2`
> E para continuar depois do loop:
> `loop --default--> proximo_no_apos_loop`

---

## 4. Catálogo Completo de Nós (`nodes[]`)

Todos os nós compartilham os campos base:
```json
{
  "id": "n1",
  "kind": "...",
  "label": "Título exibido no cartão",
  "x": 120,
  "y": 100,
  "disabled": false
}
```

### 4.1 `step` — Agrupador / Separador Visual
Organiza passos por fase (ex.: *"1. Preparação"*, *"2. Validação"*). Na execução, registra `--- [Step] <label> ---` no console.
```json
{
  "id": "n_step1",
  "kind": "step",
  "label": "Preparação do Ambiente",
  "x": 120,
  "y": 100,
  "description": "Limpa tabelas e reinicia serviços"
}
```

### 4.2 `delay` — Espera / Pausa
```json
{
  "id": "n_delay",
  "kind": "delay",
  "label": "Aguardar processamento",
  "x": 120,
  "y": 200,
  "duration": 10,
  "unit": "seconds"
}
```
- `unit`: `"seconds"` | `"milliseconds"`

### 4.3 `log` — Arquivo de Log (Linux / Windows)
Se `message` estiver vazio, configura o arquivo de log herdado pelos nós `script` ligados a seguir. Se `message` estiver preenchido, grava a mensagem imediatamente no agente.
```json
{
  "id": "n_log",
  "kind": "log",
  "label": "Log de Execução",
  "x": 120,
  "y": 100,
  "logPath": "{{path_log}}",
  "logMode": "append",
  "message": "Iniciando cenário {{cenario}}",
  "selectedAgentId": ""
}
```
- `logMode`: `"append"` | `"overwrite"`

### 4.4 `script` — Executar Script (Bash / PowerShell / CMD no Agente)
```json
{
  "id": "n_script",
  "kind": "script",
  "label": "Reiniciar SP Engine",
  "x": 120,
  "y": 240,
  "selectedAgentId": "",
  "shell": "auto",
  "script": "/apps/sp-engine/scripts/stop.sh && /apps/sp-engine/scripts/start.sh",
  "workingDirectory": "",
  "timeoutSeconds": 60,
  "outputVariableName": ""
}
```
- `shell`: `"auto"` | `"bash"` | `"powershell"` | `"cmd"`
- Variáveis podem ser emitidas pelo script via stdout com `RUN_QA_OUTPUT_NOMEVAR=valor` ou `::set-output name=NOMEVAR::valor`, ou capturando todo o stdout em `outputVariableName`.

### 4.5 `file` — Operações de Arquivo / Pasta no Agente
```json
{
  "id": "n_file",
  "kind": "file",
  "label": "Ler arquivo de configuração",
  "x": 120,
  "y": 300,
  "selectedAgentId": "",
  "action": "READ",
  "path": "/tmp/dados.txt",
  "destinationPath": "",
  "content": "",
  "overwrite": true,
  "outputVariableName": "conteudo_arquivo"
}
```
- `action`: `"READ"` | `"WRITE"` | `"APPEND"` | `"COPY"` | `"MOVE"` | `"DELETE"` | `"EXISTS"` | `"LIST_DIR"` | `"MKDIR"`

### 4.6 `http` — Requisição HTTP / REST
```json
{
  "id": "n_http",
  "kind": "http",
  "label": "Consultar API",
  "x": 120,
  "y": 360,
  "method": "POST",
  "url": "https://api.exemplo.com/v1/orders",
  "headersJson": "{\"Content-Type\":\"application/json\",\"Authorization\":\"Bearer {{token}}\"}",
  "body": "{\"symbol\":\"{{row.Simbolo}}\"}",
  "timeoutSeconds": 30,
  "responseVariableName": "http_body",
  "statusVariableName": "http_status"
}
```
- `method`: `"GET"` | `"POST"` | `"PUT"` | `"PATCH"` | `"DELETE"`

### 4.7 `db` — Banco de Dados (SQL — Oracle / PostgreSQL / MySQL / SQL Server / H2)
Suporta múltiplos comandos separados por `;` (executados em transação única com `COMMIT`/`ROLLBACK`) e comentários `--` ou `/* */`. Reaproveita 1 sessão de banco por execução e encerra automaticamente ao finalizar/falhar/stop.
```json
{
  "id": "n_db",
  "kind": "db",
  "label": "Consultar Preço Calculado",
  "x": 120,
  "y": 420,
  "connectionId": "",
  "query": "SELECT p.ID, p.VALOR AS VALUE, r.RULE_NAME FROM TABELA p LEFT JOIN REGRAS r ON r.ID = p.RULE_ID WHERE p.SIMBOLO = '{{row.Simbolo}}' FETCH FIRST 1 ROWS ONLY;",
  "timeoutSeconds": 30,
  "maxRows": 500,
  "outputVariableName": "table_database",
  "rowCountVariableName": "db_rows_affected"
}
```
- `outputVariableName`: **deve apontar para uma variável `valueType: "table"`** (ou `""` para não salvar, ex.: apenas `DELETE`/`INSERT`).
- `rowCountVariableName`: **deve apontar para uma variável `valueType: "int"`** (ou `""`).

### 4.8 `tibco` — Mensageria TIBCO Rendezvous (no Agente)
```json
{
  "id": "n_tibco",
  "kind": "tibco",
  "label": "Enviar Mensagens VWAP",
  "x": 120,
  "y": 480,
  "selectedAgentId": "",
  "templateId": "",
  "csvSource": "content",
  "csvPath": "",
  "csvContent": "subject;mensagem\nV2.GPS.MAESTRO.RESET;8=FIXT.1.1|35=UMR|52=@DATETIME@",
  "daemon": "",
  "network": "",
  "service": "",
  "tibrvLibPath": "{{path_tibco_lib}}",
  "baseDate": "",
  "delayMs": 0,
  "fixPipeToSoh": true,
  "dryRun": false,
  "outputVariableName": "output_tibco"
}
```
- `csvSource`: `"content"` (CSV embutido em `csvContent`) | `"path"` (caminho do CSV no servidor do agente em `csvPath`).
- `daemon`, `network`, `service`: opcionais — quando preenchidos (aceitam `{{var}}`), sobrescrevem o `tibcoConfig` do template.
- `fixPipeToSoh`: `true` converte `|` para `\x01` (SOH) e calcula automaticamente `9=BodyLength` e `10=CheckSum` em tags `FIX`.
- Placeholders nativos suportados pelo agente TIBCO: `@MESSAGE@`, `@DATE@` (`YYYYMMDD`), `@DATETIME@` (`YYYYMMDDHHMMSSmmm`), `@MILLISECONDS@`, `@COUNT_MILLISECONDS@`, `@COUNTER@`, `@SEQ_NUM(nome)@`.

### 4.9 `if` — Condição (Desvio Sim / Não)
```json
{
  "id": "n_if",
  "kind": "if",
  "label": "Verificar se inseriu linhas",
  "x": 120,
  "y": 540,
  "combinator": "AND",
  "conditions": [
    {
      "id": "c_if_1",
      "conditionType": "INT_GREATER_THAN",
      "leftValue": "{{db_rows_affected}}",
      "rightValue": "0",
      "selectedAgentId": ""
    }
  ]
}
```

### 4.10 `assert` — Validação de QA (Pass / Fail)
```json
{
  "id": "n_assert",
  "kind": "assert",
  "label": "Validar Valor e Regra",
  "x": 120,
  "y": 600,
  "combinator": "AND",
  "stopOnFail": true,
  "failureMessage": "Falha para {{row.Simbolo}}: esperado={{row.Valor}} / {{row.Regra}}, obtido={{table_database[0].VALUE}} / {{table_database[0].CLCN_RULE_NAME}}",
  "outputVariableName": "",
  "conditions": [
    {
      "id": "c_as_1",
      "conditionType": "INT_EQUALS",
      "leftValue": "{{table_database[0].VALUE}}",
      "rightValue": "{{row.Valor}}",
      "selectedAgentId": ""
    },
    {
      "id": "c_as_2",
      "conditionType": "STRING_EQUALS",
      "leftValue": "{{table_database[0].CLCN_RULE_NAME}}",
      "rightValue": "{{row.Regra}}",
      "selectedAgentId": ""
    }
  ]
}
```

#### Valores permitidos para `conditionType` (em `if` e `assert`)
- **Texto**: `"STRING_EQUALS"`, `"STRING_NOT_EQUALS"`, `"STRING_CONTAINS"`, `"STRING_NOT_CONTAINS"`, `"STRING_STARTS_WITH"`, `"STRING_ENDS_WITH"`, `"IS_EMPTY"`, `"IS_NOT_EMPTY"`
- **Número (int/decimal)**: `"INT_EQUALS"`, `"INT_NOT_EQUALS"`, `"INT_GREATER_THAN"`, `"INT_GREATER_OR_EQUAL"`, `"INT_LESS_THAN"`, `"INT_LESS_OR_EQUAL"`
- **Lista**: `"LIST_LEN_EQUALS"`, `"LIST_LEN_GREATER_THAN"`, `"LIST_LEN_LESS_THAN"`, `"LIST_IS_EMPTY"`, `"LIST_IS_NOT_EMPTY"`
- **Arquivo (no Agente)**: `"FILE_EXISTS"`, `"FILE_NOT_EXISTS"` (usa `leftValue` como caminho e `selectedAgentId`)

### 4.11 `try_catch` — Tratamento de Erro
```json
{
  "id": "n_try",
  "kind": "try_catch",
  "label": "Bloco Protegido",
  "x": 120,
  "y": 660,
  "errorVariableName": "last_error",
  "failedNodeVariableName": "failed_node",
  "failExecutionOnCatch": false
}
```
- Ligações: `"true"` = bloco Try, `"false"` = bloco Catch.

### 4.12 `loop` — Repetição Nomeada
```json
{
  "id": "n_loop",
  "kind": "loop",
  "label": "Validar Gabarito",
  "x": 120,
  "y": 720,
  "loopName": "loop_gabarito",
  "loopMode": "table",
  "sourceVariableName": "expected_results",
  "itemVariableName": "row",
  "timesCount": 3
}
```
- `loopMode`: `"table"` | `"list"` | `"dictionary"` | `"times"`
- Ligações: `"loop_body"` = corpo interno do loop, `"default"` = próximo passo após o fim do loop.

### 4.13 `break` — Interromper Loop (somente dentro de `loop`)
```json
{
  "id": "n_break",
  "kind": "break",
  "label": "Sair do Loop",
  "x": 120,
  "y": 780,
  "targetLoopId": "n_loop"
}
```
- `targetLoopId`: `id` de um nó `loop` que envolve este `break` (ou `""` para parar o loop mais interno).

### 4.14 `subflow` — Chamar Outro Fluxo Salvo
```json
{
  "id": "n_sub",
  "kind": "subflow",
  "label": "Chamar Fluxo Auxiliar",
  "x": 120,
  "y": 840,
  "targetWorkflowId": "",
  "inputValues": {
    "ambiente": "QAA",
    "seq_ids": "{{seq_ids}}"
  },
  "outputMappings": {
    "resultado_subfluxo": "var_local_destino"
  }
}
```

---

## 5. Exemplo Completo e Pronto para Importar (`.runqa.json`)

Cenário: **Limpeza no Oracle → Envio TIBCO → Espera 5s → Loop no Gabarito CSV → SELECT no Oracle → Assert de Valor e Regra**.

```json
{
  "format": "run-qa-workflow",
  "version": 1,
  "name": "Cenario Exemplo - Validacao BGI",
  "exportedAt": "2026-12-23T09:55:00.000Z",
  "variables": [
    {
      "id": "v_lib",
      "name": "path_tibco_lib",
      "scope": "input",
      "valueType": "string",
      "defaultValue": "/opt/tibco/tibrv/8.5/lib",
      "description": "Pasta das libs nativas TIBCO RV no agente"
    },
    {
      "id": "v_ids",
      "name": "seq_ids",
      "scope": "input",
      "valueType": "string",
      "defaultValue": "20000000901,20000000902",
      "description": "IDs de instrumentos para limpeza"
    },
    {
      "id": "v_cnt",
      "name": "db_rows_affected",
      "scope": "internal",
      "valueType": "int",
      "defaultValue": "0",
      "description": "Quantidade de linhas afetadas"
    },
    {
      "id": "v_exp",
      "name": "expected_results",
      "scope": "input",
      "valueType": "table",
      "defaultValue": "Simbolo,Valor,Regra\nBGIA1,320.20,BGI.F.1.VL.R5.LI\nBGIB2,208.40,BGI.F.2.VE.R4.ND",
      "description": "Tabela gabarito esperada"
    },
    {
      "id": "v_db",
      "name": "table_database",
      "scope": "internal",
      "valueType": "table",
      "defaultValue": "",
      "description": "Resultado do SELECT no Oracle"
    }
  ],
  "nodes": [
    {
      "id": "n1",
      "kind": "db",
      "label": "Limpar Base Oracle",
      "x": 120,
      "y": 100,
      "connectionId": "",
      "query": "DELETE FROM TEPSSTLT_PRICE_CLCN WHERE INST_ID IN (SELECT INST_ID FROM TEPSINST WHERE SCRT_ID IN ({{seq_ids}}));",
      "timeoutSeconds": 30,
      "maxRows": 500,
      "outputVariableName": "",
      "rowCountVariableName": "db_rows_affected"
    },
    {
      "id": "n2",
      "kind": "tibco",
      "label": "Enviar Reset Maestro",
      "x": 120,
      "y": 240,
      "selectedAgentId": "",
      "templateId": "",
      "csvSource": "content",
      "csvPath": "",
      "csvContent": "subject;mensagem\nV2.GPS.MAESTRO.RESET;8=FIXT.1.1|35=UMR|52=@DATETIME@",
      "daemon": "",
      "network": "",
      "service": "",
      "tibrvLibPath": "{{path_tibco_lib}}",
      "baseDate": "",
      "delayMs": 0,
      "fixPipeToSoh": true,
      "dryRun": false,
      "outputVariableName": ""
    },
    {
      "id": "n3",
      "kind": "delay",
      "label": "Aguardar Processamento",
      "x": 120,
      "y": 380,
      "duration": 5,
      "unit": "seconds"
    },
    {
      "id": "n4",
      "kind": "loop",
      "label": "Loop Gabarito",
      "x": 120,
      "y": 520,
      "loopName": "loop_gabarito",
      "loopMode": "table",
      "sourceVariableName": "expected_results",
      "itemVariableName": "row",
      "timesCount": 1
    },
    {
      "id": "n5",
      "kind": "db",
      "label": "Consultar Preço no Oracle",
      "x": 400,
      "y": 520,
      "connectionId": "",
      "query": "SELECT p.STLT_PRICE_CLCN_ID, (CASE WHEN p.STLT_PRICE_VALUE = -32768 AND p.STLT_RATE_VALUE IS NOT NULL THEN p.STLT_RATE_VALUE ELSE p.STLT_PRICE_VALUE END) AS VALUE, r.CLCN_RULE_NAME FROM TEPSSTLT_PRICE_CLCN p LEFT JOIN TEPSCLCN_RULE r ON r.CLCN_RULE_ID = p.CLCN_RULE_ID WHERE p.TRADE_DATE = TO_CHAR(CURRENT_DATE, 'YYYYMMDD') AND p.INST_ID IN (SELECT INST_ID FROM TEPSINST WHERE INST_SMBL_ID = '{{row.Simbolo}}' AND DLTE_IND = '0') ORDER BY p.STLT_PRICE_CLCN_ID DESC FETCH FIRST 1 ROWS ONLY;",
      "timeoutSeconds": 30,
      "maxRows": 10,
      "outputVariableName": "table_database",
      "rowCountVariableName": ""
    },
    {
      "id": "n6",
      "kind": "assert",
      "label": "Validar Valor e Regra",
      "x": 400,
      "y": 660,
      "combinator": "AND",
      "stopOnFail": true,
      "failureMessage": "Falha em {{row.Simbolo}}: esperado={{row.Valor}} / {{row.Regra}}, obtido={{table_database[0].VALUE}} / {{table_database[0].CLCN_RULE_NAME}}",
      "outputVariableName": "",
      "conditions": [
        {
          "id": "c1",
          "conditionType": "INT_EQUALS",
          "leftValue": "{{table_database[0].VALUE}}",
          "rightValue": "{{row.Valor}}",
          "selectedAgentId": ""
        },
        {
          "id": "c2",
          "conditionType": "STRING_EQUALS",
          "leftValue": "{{table_database[0].CLCN_RULE_NAME}}",
          "rightValue": "{{row.Regra}}",
          "selectedAgentId": ""
        }
      ]
    }
  ],
  "edges": [
    { "id": "e1", "source": "n1", "target": "n2", "sourceHandle": "default" },
    { "id": "e2", "source": "n2", "target": "n3", "sourceHandle": "default" },
    { "id": "e3", "source": "n3", "target": "n4", "sourceHandle": "default" },
    { "id": "e4", "source": "n4", "target": "n5", "sourceHandle": "loop_body" },
    { "id": "e5", "source": "n5", "target": "n6", "sourceHandle": "default" }
  ]
}
```

---

## 6. Prompt Pronto para Usar com Qualquer IA

Copie o prompt abaixo, anexe este arquivo (`AI_WORKFLOW_SCHEMA.md`) e descreva o seu cenário:

> **Prompt:**
> *"Use o schema e as regras do arquivo `AI_WORKFLOW_SCHEMA.md` em anexo para gerar um arquivo `.runqa.json` 100% válido e pronto para importar no Run-QA. Retorne APENAS o bloco JSON válido, sem comentários dentro do JSON. Garanta que variáveis de saída de nós `db` sejam do tipo `table`, use `INT_EQUALS` para comparações numéricas, adicione `AS ALIAS` em expressões SQL calculadas e deixe `selectedAgentId`/`connectionId`/`templateId` vazios (`""`) se eu não informar o UUID.*
>
> *Cenário que quero automatizar:*
> *[Descreva aqui os passos, queries SQL, massas CSV/TIBCO e validações esperadas]"*
