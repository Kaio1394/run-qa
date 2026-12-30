import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

export type Language = 'pt' | 'en';

const LANG_KEY = 'run_qa_lang';

const TRANSLATIONS: Record<Language, Record<string, string>> = {
  pt: {
    // Topbar & Sidebar
    'topbar.subtitle': 'Sistema Institucional de Automação e Agentes',
    'topbar.logout': 'Sair',
    'sidebar.header': 'MENU DE OPERAÇÕES',
    'nav.home': 'Início',
    'nav.agentApis': 'APIs Agente',
    'nav.scriptCards': 'Scripts (.sh)',
    'nav.logViewer': 'Visualizador de Logs',
    'nav.dbConnections': 'Bancos de Dados',
    'nav.tibcoTemplates': 'Templates TIBCO',
    'nav.flow': 'Fluxo',
    'nav.schedules': 'Agendamentos',
    'nav.executions': 'Execuções',
    'nav.settings': 'Configurações',
    'footer.brand': 'Run-QA • Sistema Institucional',

    // Flow list & toolbar
    'flow.title': 'Fluxos (Workflows)',
    'flow.subtitle': 'Gerencie os fluxos de automação salvos ou crie um novo workflow visual.',
    'flow.refresh': 'Atualizar',
    'flow.import': 'Importar',
    'flow.create': 'Criar Workflow',
    'flow.back': 'Voltar',
    'flow.save': 'Salvar',
    'flow.saving': 'Salvando...',
    'flow.run': 'Executar Fluxo',
    'flow.stop': 'Parar',
    'flow.export': 'Exportar',
    'flow.palette.title': 'NÓS DISPONÍVEIS',
    'flow.palette.hint': 'Arraste os nós para o canvas, mova livremente e arraste da bolinha direita para ligar a seta a outro nó.',
    'flow.tab.node': 'Propriedades',
    'flow.tab.variables': 'Variáveis',
    'flow.context.copy': 'Copiar nó (Ctrl+C)',
    'flow.context.paste': 'Colar nó abaixo (Ctrl+V)',
    'flow.context.comment': 'Comentar nó (desativar)',
    'flow.context.uncomment': 'Descomentar nó (ativar)',
    'flow.context.remove': 'Remover nó',
    'flow.badge.commented': 'COMENTADO',
    'flow.console.title': 'Console de Saída',
    'flow.view.flowchart': 'Flow',
    'flow.view.list': 'Lista',
    'flow.actions.title': 'Ações (Actions)',
    'flow.actions.search': 'Pesquisar ações...',
    'node.step.title': 'Step',
    'node.step.desc': 'Separador / Agrupador de passos',
    'node.step.type': 'Etapa (Step)',
    'node.loop.title': 'Loop',
    'node.loop.desc': 'Repetir por Tabela, Lista, Dicionário ou N vezes',
    'node.loop.type': 'Repetição (Loop)',
    'node.break.title': 'Break',
    'node.break.desc': 'Interromper Loop (somente dentro de Loop)',
    'node.break.type': 'Interrupção (Break)',
    'node.delay.title': 'Delay',
    'node.delay.desc': 'Aguardar tempo (segundos / ms)',
    'node.delay.type': 'Espera (Delay)',

    // Node titles & descriptions
    'node.log.title': 'Log',
    'node.log.desc': 'Linux & Windows',
    'node.log.type': 'Arquivo de Log',
    'node.script.title': 'Executar Script',
    'node.script.desc': 'Bash / PowerShell / CMD',
    'node.script.type': 'Script',
    'node.file.title': 'Arquivo',
    'node.file.desc': 'Ler, criar, mover, excluir',
    'node.file.type': 'Arquivo',
    'node.http.title': 'Chamar API',
    'node.http.desc': 'Requisição HTTP / REST',
    'node.http.type': 'HTTP',
    'node.db.title': 'Banco de Dados (SQL)',
    'node.db.desc': 'Oracle / Postgres / SQL',
    'node.db.type': 'SQL',
    'node.tibco.title': 'TIBCO Rendezvous',
    'node.tibco.desc': 'Mensageria CSV + Template',
    'node.tibco.type': 'TIBCO Rendezvous',
    'node.if.title': 'IF (Condição)',
    'node.if.desc': 'Desvio Sim / Não',
    'node.if.type': 'Condição (IF)',
    'node.assert.title': 'Assert',
    'node.assert.desc': 'Validação de QA (Pass / Fail)',
    'node.assert.type': 'Validação (Assert)',
    'node.try_catch.title': 'Try / Catch',
    'node.try_catch.desc': 'Tratamento de erro (Try / Catch)',
    'node.try_catch.type': 'Tratamento de Erro',
    'node.subflow.title': 'Chamar Fluxo',
    'node.subflow.desc': 'Executar outro workflow salvo',
    'node.subflow.type': 'Subfluxo',

    // Inspector headers
    'inspector.none': 'Nenhum nó selecionado',
    'inspector.hint': 'Clique em um nó no canvas para editar seus parâmetros. Para ligar dois nós, arraste a bolinha direita de um nó até o outro.',
    'inspector.nodeLabel': 'Título do Nó',
    'inspector.prefix': 'Nó:',
  },
  en: {
    // Topbar & Sidebar
    'topbar.subtitle': 'Institutional Automation & Agents Platform',
    'topbar.logout': 'Sign Out',
    'sidebar.header': 'OPERATIONS MENU',
    'nav.home': 'Home',
    'nav.agentApis': 'Agent APIs',
    'nav.scriptCards': 'Scripts (.sh)',
    'nav.logViewer': 'Log Viewer',
    'nav.dbConnections': 'Databases',
    'nav.tibcoTemplates': 'TIBCO Templates',
    'nav.flow': 'Workflows',
    'nav.schedules': 'Schedules',
    'nav.executions': 'Executions',
    'nav.settings': 'Settings',
    'footer.brand': 'Run-QA • Institutional Platform',

    // Flow list & toolbar
    'flow.title': 'Workflows',
    'flow.subtitle': 'Manage saved automation workflows or build a new visual flow.',
    'flow.refresh': 'Refresh',
    'flow.import': 'Import',
    'flow.create': 'Create Workflow',
    'flow.back': 'Back',
    'flow.save': 'Save',
    'flow.saving': 'Saving...',
    'flow.run': 'Run Workflow',
    'flow.stop': 'Stop',
    'flow.export': 'Export',
    'flow.palette.title': 'AVAILABLE NODES',
    'flow.palette.hint': 'Drag nodes onto the canvas, move freely, and drag from the right handle to connect nodes.',
    'flow.tab.node': 'Properties',
    'flow.tab.variables': 'Variables',
    'flow.context.copy': 'Copy node (Ctrl+C)',
    'flow.context.paste': 'Paste node below (Ctrl+V)',
    'flow.context.comment': 'Comment node (disable)',
    'flow.context.uncomment': 'Uncomment node (enable)',
    'flow.context.remove': 'Remove node',
    'flow.badge.commented': 'DISABLED',
    'flow.console.title': 'Output Console',
    'flow.view.flowchart': 'Flow',
    'flow.view.list': 'List',
    'flow.actions.title': 'Actions',
    'flow.actions.search': 'Search actions...',
    'node.step.title': 'Step',
    'node.step.desc': 'Group / Organize actions',
    'node.step.type': 'Step',
    'node.loop.title': 'Loop',
    'node.loop.desc': 'Iterate Table, List, Dictionary or N times',
    'node.loop.type': 'Loop',
    'node.break.title': 'Break',
    'node.break.desc': 'Exit Loop (only inside a Loop)',
    'node.break.type': 'Break',
    'node.delay.title': 'Delay',
    'node.delay.desc': 'Wait for a duration (seconds / ms)',
    'node.delay.type': 'Delay',

    // Node titles & descriptions
    'node.log.title': 'Log',
    'node.log.desc': 'Linux & Windows',
    'node.log.type': 'Log File',
    'node.script.title': 'Run Script',
    'node.script.desc': 'Bash / PowerShell / CMD',
    'node.script.type': 'Script',
    'node.file.title': 'File',
    'node.file.desc': 'Read, create, move, delete',
    'node.file.type': 'File',
    'node.http.title': 'HTTP Request',
    'node.http.desc': 'HTTP / REST Request',
    'node.http.type': 'HTTP',
    'node.db.title': 'Database (SQL)',
    'node.db.desc': 'Oracle / Postgres / SQL',
    'node.db.type': 'SQL',
    'node.tibco.title': 'TIBCO Rendezvous',
    'node.tibco.desc': 'CSV + Template Messaging',
    'node.tibco.type': 'TIBCO Rendezvous',
    'node.if.title': 'IF (Condition)',
    'node.if.desc': 'True / False Branch',
    'node.if.type': 'Condition (IF)',
    'node.assert.title': 'Assert',
    'node.assert.desc': 'QA Assertion (Pass / Fail)',
    'node.assert.type': 'Assertion (Assert)',
    'node.try_catch.title': 'Try / Catch',
    'node.try_catch.desc': 'Error Handling (Try / Catch)',
    'node.try_catch.type': 'Error Handling',
    'node.subflow.title': 'Call Workflow',
    'node.subflow.desc': 'Run another saved workflow',
    'node.subflow.type': 'Subflow',

    // Inspector headers
    'inspector.none': 'No node selected',
    'inspector.hint': 'Click a node on the canvas to edit its parameters. Drag from the right handle of a node to connect to another.',
    'inspector.nodeLabel': 'Node Title',
    'inspector.prefix': 'Node:',
  },
};

const DEFAULT_LABELS_BY_KIND: Record<string, string[]> = {
  log: ['Log'],
  script: ['Executar Script', 'Run Script'],
  file: ['Arquivo', 'File'],
  http: ['Chamar API', 'HTTP Request'],
  db: ['Banco de Dados (SQL)', 'Database (SQL)'],
  tibco: ['TIBCO Rendezvous'],
  if: ['IF (Condição)', 'IF (Condition)'],
  assert: ['Assert'],
  try_catch: ['Try / Catch'],
  subflow: ['Chamar Fluxo', 'Call Workflow'],
  step: ['Step'],
  loop: ['Loop'],
  break: ['Break'],
  delay: ['Delay'],
};

interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
  localizeNodeLabel: (kind: string, currentLabel: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem(LANG_KEY);
    return saved === 'en' ? 'en' : 'pt';
  });

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  const setLang = (next: Language) => setLangState(next);

  const t = (key: string): string => {
    return TRANSLATIONS[lang][key] ?? TRANSLATIONS.pt[key] ?? key;
  };

  const localizeNodeLabel = (kind: string, currentLabel: string): string => {
    const defaults = DEFAULT_LABELS_BY_KIND[kind];
    if (defaults && defaults.includes(currentLabel)) {
      return t(`node.${kind}.title`);
    }
    return currentLabel;
  };

  return (
    <I18nContext.Provider value={{ lang, setLang, t, localizeNodeLabel }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
