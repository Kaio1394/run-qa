import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FolderSearch,
  History,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  Server,
  Square,
  Terminal,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  AgentApiDto,
  AgentExecutionStatus,
  cancelAgentScript,
  createScriptCard,
  deleteScriptCard,
  executeAgentScript,
  finishWorkflowExecution,
  getAgentApis,
  getAgentScriptStatus,
  getScriptCards,
  getWorkflowExecutions,
  resolveAgentBaseUrl,
  ScriptCardCategory,
  ScriptCardDto,
  startWorkflowExecution,
  updateScriptCard,
  WorkflowExecutionDto,
  WorkflowExecutionStatus,
} from '../api/client';

const CATEGORY_META: Record<
  ScriptCardCategory,
  { label: string; bg: string; color: string; border: string; accent: string }
> = {
  START: {
    label: 'Start',
    bg: '#dcfce7',
    color: '#15803d',
    border: '#bbf7d0',
    accent: '#16a34a',
  },
  STOP: {
    label: 'Stop',
    bg: '#fee2e2',
    color: '#b91c1c',
    border: '#fecaca',
    accent: '#dc2626',
  },
  CLEANUP: {
    label: 'Cleanup',
    bg: '#fef3c7',
    color: '#b45309',
    border: '#fde68a',
    accent: '#d97706',
  },
  RESTART: {
    label: 'Restart',
    bg: '#dbeafe',
    color: '#1d4ed8',
    border: '#bfdbfe',
    accent: '#2563eb',
  },
  CUSTOM: {
    label: 'Outro',
    bg: '#e2e8f0',
    color: '#334155',
    border: '#cbd5e1',
    accent: '#003366',
  },
};

function buildBashCommand(card: Pick<ScriptCardDto, 'scriptPath' | 'arguments'>): string {
  const rawPath = card.scriptPath.trim();
  const args = (card.arguments || '').trim();
  const quotedPath = /[\s"'`$]/.test(rawPath) ? `"${rawPath.replace(/"/g, '\\"')}"` : rawPath;
  return `bash ${quotedPath}${args ? ` ${args}` : ''}`;
}

function inferCategoryFromPath(scriptPath: string): ScriptCardCategory {
  const lower = scriptPath.toLowerCase();
  const filename = lower.split('/').pop() || lower;
  if (filename.includes('restart') || filename.includes('reinic')) return 'RESTART';
  if (filename.includes('clean') || filename.includes('limp') || filename.includes('purge') || filename.includes('clear')) return 'CLEANUP';
  if (filename.includes('stop') || filename.includes('parar') || filename.includes('kill') || filename.includes('shutdown')) return 'STOP';
  if (filename.includes('start') || filename.includes('subir') || filename.includes('boot') || filename.includes('run')) return 'START';
  return 'CUSTOM';
}

function suggestCardNameFromPath(scriptPath: string, includeParent: boolean): string {
  const parts = scriptPath.replace(/\\/g, '/').split('/').filter(Boolean);
  const file = (parts.pop() || scriptPath).replace(/\.sh$/i, '');
  const parent = parts.pop();
  if (includeParent && parent) {
    return `${parent} — ${file}`.slice(0, 150);
  }
  return file.slice(0, 150);
}

const SCRIPT_EXEC_PREFIX = '[Script] ';

function stripScriptPrefix(name: string): string {
  return name.startsWith(SCRIPT_EXEC_PREFIX) ? name.slice(SCRIPT_EXEC_PREFIX.length) : name;
}

function formatDurationMs(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function renderExecStatusBadge(status: WorkflowExecutionStatus) {
  if (status === 'SUCCEEDED') {
    return (
      <span className="sei-status-badge sei-status-badge--active">
        <CheckCircle2 size={12} />
        Sucesso
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span
        className="sei-status-badge"
        style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}
      >
        <XCircle size={12} />
        Falhou
      </span>
    );
  }
  if (status === 'RUNNING') {
    return (
      <span
        className="sei-status-badge"
        style={{ background: '#e0f2fe', color: '#0369a1' }}
      >
        <Clock size={12} />
        Em execução
      </span>
    );
  }
  return <span className="sei-status-badge sei-status-badge--inactive">Cancelado</span>;
}

interface ActiveRunModal {
  card: ScriptCardDto;
  agentName: string;
  agentBaseUrl: string;
  command: string;
  executionId: string | null;
  status: AgentExecutionStatus | 'STARTING' | 'ERROR';
  output: string;
  exitCode: number | null;
  durationMs: number | null;
  errorMessage: string | null;
}

export function ScriptCardsSection() {
  const [activeSubTab, setActiveSubTab] = useState<'cards' | 'history'>('cards');
  const [cards, setCards] = useState<ScriptCardDto[]>([]);
  const [agents, setAgents] = useState<AgentApiDto[]>([]);
  const [executions, setExecutions] = useState<WorkflowExecutionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filters
  const [searchText, setSearchText] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ScriptCardCategory>('ALL');

  // History filters & log viewer modal
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | WorkflowExecutionStatus>('ALL');
  const [selectedHistoryExec, setSelectedHistoryExec] = useState<WorkflowExecutionDto | null>(null);
  const [copiedHistoryOutput, setCopiedHistoryOutput] = useState(false);

  // Create / Edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<ScriptCardDto | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<ScriptCardCategory>('START');
  const [formAgentId, setFormAgentId] = useState('');
  const [formScriptPath, setFormScriptPath] = useState('');
  const [formArguments, setFormArguments] = useState('');
  const [formWorkingDir, setFormWorkingDir] = useState('');
  const [formTimeout, setFormTimeout] = useState(120);
  const [formDescription, setFormDescription] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Live execution terminal modal
  const [runModal, setRunModal] = useState<ActiveRunModal | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const terminalRef = useRef<HTMLPreElement | null>(null);
  const runTokenRef = useRef(0);

  // Discover .sh files in root folder modal
  const [discoverOpen, setDiscoverOpen] = useState(false);
  const [discoverAgentId, setDiscoverAgentId] = useState('');
  const [discoverRootPath, setDiscoverRootPath] = useState('');
  const [discoverRecursive, setDiscoverRecursive] = useState(true);
  const [discoverLoading, setDiscoverLoading] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoveredPaths, setDiscoveredPaths] = useState<string[]>([]);
  const [discoverHasSearched, setDiscoverHasSearched] = useState(false);
  const [selectedDiscovered, setSelectedDiscovered] = useState<Record<string, boolean>>({});
  const [importingDiscovered, setImportingDiscovered] = useState(false);
  const [copiedDiscovered, setCopiedDiscovered] = useState(false);

  const loadExecutionsOnly = useCallback(async () => {
    try {
      const execList = await getWorkflowExecutions();
      setExecutions(execList.filter((ex) => ex.workflowName.startsWith(SCRIPT_EXEC_PREFIX)));
    } catch {
      // non-blocking
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cardsList, agentsList, execList] = await Promise.all([
        getScriptCards(),
        getAgentApis(),
        getWorkflowExecutions().catch(() => [] as WorkflowExecutionDto[]),
      ]);
      setCards(cardsList);
      setAgents(agentsList);
      setExecutions(execList.filter((ex) => ex.workflowName.startsWith(SCRIPT_EXEC_PREFIX)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar cards de scripts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    return () => {
      runTokenRef.current += 1;
    };
  }, [loadData]);

  useEffect(() => {
    if (terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [runModal?.output]);

  const activeAgents = useMemo(() => agents.filter((a) => a.active), [agents]);

  const agentById = useMemo(() => {
    const map = new Map<string, AgentApiDto>();
    for (const a of agents) map.set(a.id, a);
    return map;
  }, [agents]);

  const cardByNameLower = useMemo(() => {
    const map = new Map<string, ScriptCardDto>();
    for (const c of cards) map.set(c.name.trim().toLowerCase(), c);
    return map;
  }, [cards]);

  const lastExecutionByCardName = useMemo(() => {
    const map = new Map<string, WorkflowExecutionDto>();
    for (const ex of executions) {
      const key = stripScriptPrefix(ex.workflowName).trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, ex);
      }
    }
    return map;
  }, [executions]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return executions.filter((ex) => {
      if (historyStatusFilter !== 'ALL' && ex.status !== historyStatusFilter) return false;
      if (!q) return true;
      return (
        stripScriptPrefix(ex.workflowName).toLowerCase().includes(q) ||
        ex.executedBy.toLowerCase().includes(q) ||
        ex.status.toLowerCase().includes(q)
      );
    });
  }, [executions, historySearch, historyStatusFilter]);

  const filteredCards = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return cards.filter((c) => {
      if (categoryFilter !== 'ALL' && c.category !== categoryFilter) return false;
      if (!q) return true;
      const agent = agentById.get(c.agentId);
      return (
        c.name.toLowerCase().includes(q) ||
        c.scriptPath.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        (agent?.name || '').toLowerCase().includes(q)
      );
    });
  }, [cards, searchText, categoryFilter, agentById]);

  const openCreateModal = (prefill?: { agentId?: string; scriptPath?: string; name?: string; category?: ScriptCardCategory }) => {
    setEditingCard(null);
    setFormName(prefill?.name ?? '');
    setFormCategory(prefill?.category ?? 'START');
    setFormAgentId(prefill?.agentId ?? activeAgents[0]?.id ?? agents[0]?.id ?? '');
    setFormScriptPath(prefill?.scriptPath ?? '');
    setFormArguments('');
    setFormWorkingDir('');
    setFormTimeout(120);
    setFormDescription('');
    setFormError(null);
    setFormOpen(true);
  };

  const openDiscoverModal = () => {
    setDiscoverAgentId((prev) => prev || activeAgents[0]?.id || agents[0]?.id || '');
    setDiscoverError(null);
    setCopiedDiscovered(false);
    setDiscoverOpen(true);
  };

  const handleDiscoverScripts = async (e: FormEvent) => {
    e.preventDefault();
    setDiscoverError(null);
    setDiscoverHasSearched(false);
    setDiscoveredPaths([]);
    setSelectedDiscovered({});

    const agent = agentById.get(discoverAgentId);
    if (!agent) {
      setDiscoverError('Selecione um Agente API no combobox.');
      return;
    }
    if (!agent.active) {
      setDiscoverError(`O Agente API "${agent.name}" está inativo.`);
      return;
    }
    const cleanRoot = discoverRootPath.trim();
    if (!cleanRoot) {
      setDiscoverError('Informe a pasta raiz no servidor (ex.: /apps/scripts).');
      return;
    }

    setDiscoverLoading(true);
    try {
      const agentBaseUrl = resolveAgentBaseUrl(agent);
      const quotedRoot = `'${cleanRoot.replace(/'/g, "'\\''")}'`;
      const depthFlag = discoverRecursive ? '' : '-maxdepth 1 ';
      const cmd = `if [ ! -d ${quotedRoot} ]; then echo "__DIR_NOT_FOUND__"; exit 1; fi; find ${quotedRoot} ${depthFlag}-type f -name "*.sh" 2>/dev/null | sort`;

      const accepted = await executeAgentScript(agentBaseUrl, {
        script: cmd,
        timeoutSeconds: 45,
        shell: 'bash',
      });

      let finalDto = await getAgentScriptStatus(agentBaseUrl, accepted.executionId);
      while (finalDto.status === 'QUEUED' || finalDto.status === 'RUNNING') {
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        finalDto = await getAgentScriptStatus(agentBaseUrl, accepted.executionId);
      }

      const out = (finalDto.stdout || finalDto.combinedOutput || '').trim();
      if (out.includes('__DIR_NOT_FOUND__')) {
        setDiscoverError(`Pasta raiz não encontrada no servidor: ${cleanRoot}`);
        return;
      }
      if (finalDto.status !== 'SUCCEEDED') {
        setDiscoverError(
          `Falha ao buscar arquivos .sh (${finalDto.status}): ${finalDto.stderr || finalDto.combinedOutput || 'erro desconhecido'}`
        );
        return;
      }

      const paths = out
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && line.toLowerCase().endsWith('.sh'));

      setDiscoveredPaths(paths);
      setDiscoverHasSearched(true);
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : 'Erro ao buscar scripts .sh no agente.');
    } finally {
      setDiscoverLoading(false);
    }
  };

  const handleBulkCreateDiscovered = async () => {
    const chosen = discoveredPaths.filter((p) => selectedDiscovered[p]);
    if (chosen.length === 0) return;

    setImportingDiscovered(true);
    setDiscoverError(null);

    // Detect duplicate basenames so we include parent folder in card name when needed
    const baseCounts = new Map<string, number>();
    for (const p of chosen) {
      const b = (p.split('/').pop() || p).toLowerCase();
      baseCounts.set(b, (baseCounts.get(b) || 0) + 1);
    }

    const existingNames = new Set(cards.map((c) => c.name.toLowerCase()));
    let createdCount = 0;
    const skipped: string[] = [];

    for (const p of chosen) {
      const baseKey = (p.split('/').pop() || p).toLowerCase();
      let candidateName = suggestCardNameFromPath(p, (baseCounts.get(baseKey) || 0) > 1);
      if (existingNames.has(candidateName.toLowerCase())) {
        candidateName = suggestCardNameFromPath(p, true);
      }
      let suffix = 2;
      const baseCandidate = candidateName;
      while (existingNames.has(candidateName.toLowerCase())) {
        candidateName = `${baseCandidate} (${suffix++})`;
      }

      try {
        await createScriptCard({
          name: candidateName,
          category: inferCategoryFromPath(p),
          agentId: discoverAgentId,
          scriptPath: p,
          timeoutSeconds: 120,
        });
        existingNames.add(candidateName.toLowerCase());
        createdCount++;
      } catch {
        skipped.push(p);
      }
    }

    setImportingDiscovered(false);
    setSelectedDiscovered({});
    await loadData();
    setSuccess(
      `${createdCount} card(s) cadastrado(s) a partir da pasta "${discoverRootPath.trim()}".` +
        (skipped.length > 0 ? ` Ignorados: ${skipped.length}.` : '')
    );
    if (skipped.length === 0) {
      setDiscoverOpen(false);
    }
  };

  const handleCopyDiscoveredPaths = async () => {
    if (discoveredPaths.length === 0) return;
    try {
      await navigator.clipboard.writeText(discoveredPaths.join('\n'));
      setCopiedDiscovered(true);
      window.setTimeout(() => setCopiedDiscovered(false), 1800);
    } catch {
      // ignore
    }
  };

  const openEditModal = (card: ScriptCardDto) => {
    setEditingCard(card);
    setFormName(card.name);
    setFormCategory(card.category || 'CUSTOM');
    setFormAgentId(card.agentId);
    setFormScriptPath(card.scriptPath);
    setFormArguments(card.arguments || '');
    setFormWorkingDir(card.workingDirectory || '');
    setFormTimeout(card.timeoutSeconds || 120);
    setFormDescription(card.description || '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formName.trim()) {
      setFormError('Informe o nome do card.');
      return;
    }
    if (!formAgentId) {
      setFormError('Selecione um Agente API no combobox.');
      return;
    }
    if (!formScriptPath.trim()) {
      setFormError('Informe o caminho do script .sh no servidor.');
      return;
    }

    setSavingForm(true);
    try {
      if (editingCard) {
        await updateScriptCard({
          id: editingCard.id,
          name: formName.trim(),
          category: formCategory,
          description: formDescription.trim(),
          agentId: formAgentId,
          scriptPath: formScriptPath.trim(),
          arguments: formArguments.trim(),
          workingDirectory: formWorkingDir.trim(),
          timeoutSeconds: Number(formTimeout) || 120,
        });
        setSuccess(`Card "${formName.trim()}" atualizado com sucesso.`);
      } else {
        await createScriptCard({
          name: formName.trim(),
          category: formCategory,
          description: formDescription.trim() || undefined,
          agentId: formAgentId,
          scriptPath: formScriptPath.trim(),
          arguments: formArguments.trim() || undefined,
          workingDirectory: formWorkingDir.trim() || undefined,
          timeoutSeconds: Number(formTimeout) || 120,
        });
        setSuccess(`Card "${formName.trim()}" criado com sucesso.`);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar card.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteCard = async (card: ScriptCardDto) => {
    if (!window.confirm(`Deseja realmente remover o card "${card.name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteScriptCard(card.id);
      setSuccess(`Card "${card.name}" removido com sucesso.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover card.');
    }
  };

  const handleExecuteCard = async (card: ScriptCardDto) => {
    const agent = agentById.get(card.agentId);
    if (!agent) {
      setError(`O Agente API vinculado ao card "${card.name}" não foi encontrado. Edite o card e selecione outro agente.`);
      return;
    }
    if (!agent.active) {
      setError(`O Agente API "${agent.name}" está inativo. Ative-o em APIs Agente antes de executar.`);
      return;
    }

    setError(null);
    const currentRunToken = ++runTokenRef.current;
    const agentBaseUrl = resolveAgentBaseUrl(agent);
    const command = buildBashCommand(card);
    const startedAt = Date.now();

    setCopiedOutput(false);
    setRunModal({
      card,
      agentName: `${agent.name} (${agent.url}${agent.port ? `:${agent.port}` : ''})`,
      agentBaseUrl,
      command,
      executionId: null,
      status: 'STARTING',
      output: `[${new Date().toLocaleTimeString('pt-BR')}] Conectando ao agente ${agent.name}...\n$ ${command}\n\n`,
      exitCode: null,
      durationMs: null,
      errorMessage: null,
    });

    let auditExecutionId: string | null = null;
    try {
      const rec = await startWorkflowExecution({
        workflowId: null,
        workflowName: `[Script] ${card.name}`,
      });
      auditExecutionId = rec.id;
    } catch {
      // non-blocking
    }

    try {
      const accepted = await executeAgentScript(agentBaseUrl, {
        script: command,
        workingDirectory: card.workingDirectory?.trim() || undefined,
        timeoutSeconds: card.timeoutSeconds || 120,
        shell: 'bash',
      });

      if (runTokenRef.current !== currentRunToken) return;

      setRunModal((prev) =>
        prev
          ? {
              ...prev,
              executionId: accepted.executionId,
              status: accepted.status,
            }
          : null
      );

      let finalOutput = '';
      let finalStatus: WorkflowExecutionStatus = 'SUCCEEDED';
      let finalErr: string | null = null;

      while (runTokenRef.current === currentRunToken) {
        const statusDto = await getAgentScriptStatus(agentBaseUrl, accepted.executionId);
        if (runTokenRef.current !== currentRunToken) return;

        const liveText =
          statusDto.combinedOutput ||
          [statusDto.stdout, statusDto.stderr].filter(Boolean).join('\n');
        finalOutput = liveText;

        setRunModal((prev) =>
          prev
            ? {
                ...prev,
                status: statusDto.status,
                output: liveText || prev.output,
                exitCode: statusDto.exitCode,
                durationMs: statusDto.durationMs ?? Date.now() - startedAt,
              }
            : null
        );

        if (
          statusDto.status === 'SUCCEEDED' ||
          statusDto.status === 'FAILED' ||
          statusDto.status === 'TIMED_OUT' ||
          statusDto.status === 'CANCELLED'
        ) {
          if (statusDto.status === 'SUCCEEDED') {
            finalStatus = 'SUCCEEDED';
          } else if (statusDto.status === 'CANCELLED') {
            finalStatus = 'CANCELLED';
            finalErr = 'Execução cancelada pelo usuário.';
          } else {
            finalStatus = 'FAILED';
            finalErr = `Script finalizado com status ${statusDto.status} (exitCode=${statusDto.exitCode ?? '-'}).`;
          }
          break;
        }

        await new Promise((resolve) => window.setTimeout(resolve, 600));
      }

      if (auditExecutionId) {
        finishWorkflowExecution(auditExecutionId, {
          status: finalStatus,
          consoleOutput: `$ ${command}\n\n${finalOutput}`,
          errorMessage: finalErr,
          durationMs: Date.now() - startedAt,
        })
          .then(() => loadExecutionsOnly())
          .catch(() => {});
      }
    } catch (err) {
      if (runTokenRef.current !== currentRunToken) return;
      const msg = err instanceof Error ? err.message : 'Erro ao executar script no agente.';
      setRunModal((prev) =>
        prev
          ? {
              ...prev,
              status: 'ERROR',
              errorMessage: msg,
              durationMs: Date.now() - startedAt,
              output: `${prev.output}\n[ERRO] ${msg}\n`,
            }
          : null
      );
      if (auditExecutionId) {
        finishWorkflowExecution(auditExecutionId, {
          status: 'FAILED',
          consoleOutput: `$ ${command}\n\n[ERRO] ${msg}`,
          errorMessage: msg,
          durationMs: Date.now() - startedAt,
        })
          .then(() => loadExecutionsOnly())
          .catch(() => {});
      }
    }
  };

  const handleCancelExecution = async () => {
    if (!runModal?.executionId) return;
    try {
      await cancelAgentScript(runModal.agentBaseUrl, runModal.executionId);
    } catch (err) {
      setRunModal((prev) =>
        prev
          ? {
              ...prev,
              errorMessage: err instanceof Error ? err.message : 'Erro ao cancelar execução.',
            }
          : null
      );
    }
  };

  const handleCloseRunModal = () => {
    const isRunning =
      runModal &&
      (runModal.status === 'STARTING' ||
        runModal.status === 'QUEUED' ||
        runModal.status === 'RUNNING');
    if (isRunning) {
      if (!window.confirm('O script ainda está em execução no servidor. Deseja fechar a janela de acompanhamento?')) {
        return;
      }
    }
    runTokenRef.current += 1;
    setRunModal(null);
  };

  const handleCopyOutput = async () => {
    if (!runModal?.output) return;
    try {
      await navigator.clipboard.writeText(runModal.output);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const isModalRunning =
    runModal !== null &&
    (runModal.status === 'STARTING' ||
      runModal.status === 'QUEUED' ||
      runModal.status === 'RUNNING');

  return (
    <>
      <section className="sei-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1 className="sei-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Terminal size={20} />
              Scripts (.sh) — Controle de Serviços
            </h1>
            <p className="sei-section-subtitle">
              Cadastre cards de execução rápida de scripts <code>.sh</code> (start, stop, cleanup, restart) vinculados aos seus Agentes API e acompanhe a saída em tempo real.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="sei-btn sei-btn-secondary sei-btn-sm"
              onClick={loadData}
              disabled={loading}
            >
              <RefreshCw size={14} />
              Atualizar
            </button>
            <button
              type="button"
              className="sei-btn sei-btn-secondary sei-btn-sm"
              onClick={openDiscoverModal}
            >
              <FolderSearch size={14} />
              Descobrir .sh em Pasta
            </button>
            <button type="button" className="sei-btn sei-btn-primary sei-btn-sm" onClick={() => openCreateModal()}>
              <Plus size={15} />
              Novo Card (.sh)
            </button>
          </div>
        </div>

        {error && (
          <div className="sei-alert sei-alert-error" style={{ marginTop: 14 }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="sei-alert sei-alert-success" style={{ marginTop: 14 }}>
            {success}
          </div>
        )}

        <div
          style={{
            marginTop: 14,
            display: 'flex',
            gap: 8,
            borderBottom: '1px solid var(--border)',
            paddingBottom: 10,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className={`sei-btn sei-btn-sm ${activeSubTab === 'cards' ? 'sei-btn-primary' : 'sei-btn-secondary'}`}
            onClick={() => setActiveSubTab('cards')}
          >
            <Terminal size={14} />
            Cards (.sh) ({cards.length})
          </button>
          <button
            type="button"
            className={`sei-btn sei-btn-sm ${activeSubTab === 'history' ? 'sei-btn-primary' : 'sei-btn-secondary'}`}
            onClick={() => {
              setActiveSubTab('history');
              loadExecutionsOnly();
            }}
          >
            <History size={14} />
            Histórico de Execuções ({executions.length})
          </button>
        </div>

        {activeSubTab === 'cards' ? (
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(['ALL', 'START', 'STOP', 'CLEANUP', 'RESTART', 'CUSTOM'] as const).map((cat) => {
                const active = categoryFilter === cat;
                const label = cat === 'ALL' ? `Todos (${cards.length})` : CATEGORY_META[cat].label;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`sei-btn sei-btn-sm ${active ? 'sei-btn-primary' : 'sei-btn-secondary'}`}
                    style={{ padding: '4px 10px', fontSize: 12 }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div style={{ position: 'relative', minWidth: 240, flex: '0 1 300px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="sei-input"
                style={{ paddingLeft: 30, fontSize: 12.5 }}
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Filtrar por nome, .sh ou agente..."
              />
            </div>
          </div>
        ) : (
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(
                [
                  { key: 'ALL', label: `Todos (${executions.length})` },
                  { key: 'SUCCEEDED', label: 'Sucesso' },
                  { key: 'FAILED', label: 'Falhou' },
                  { key: 'RUNNING', label: 'Em execução' },
                  { key: 'CANCELLED', label: 'Cancelado' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setHistoryStatusFilter(item.key)}
                  className={`sei-btn sei-btn-sm ${historyStatusFilter === item.key ? 'sei-btn-primary' : 'sei-btn-secondary'}`}
                  style={{ padding: '4px 10px', fontSize: 12 }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div style={{ position: 'relative', minWidth: 240, flex: '0 1 300px' }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  pointerEvents: 'none',
                }}
              />
              <input
                className="sei-input"
                style={{ paddingLeft: 30, fontSize: 12.5 }}
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Filtrar por script ou usuário..."
              />
            </div>
          </div>
        )}
      </section>

      {activeSubTab === 'history' ? (
        <section className="sei-card">
          <div className="sei-card-header">
            <h2 className="sei-card-title">
              Execuções de Scripts (.sh) ({filteredHistory.length})
            </h2>
          </div>

          <div className="sei-table-wrap">
            <table className="sei-table">
              <thead>
                <tr>
                  <th>Script</th>
                  <th>Executado por</th>
                  <th>Status</th>
                  <th>Início</th>
                  <th>Duração</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      Carregando histórico...
                    </td>
                  </tr>
                ) : filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      Nenhuma execução de script registrada ainda.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((ex) => {
                    const scriptName = stripScriptPrefix(ex.workflowName);
                    const matchingCard = cardByNameLower.get(scriptName.trim().toLowerCase());
                    return (
                      <tr key={ex.id}>
                        <td style={{ fontWeight: 600 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <Terminal size={14} color="var(--navy)" />
                            {scriptName}
                          </span>
                        </td>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <User size={13} color="var(--muted)" />
                            {ex.executedBy}
                          </span>
                        </td>
                        <td>{renderExecStatusBadge(ex.status)}</td>
                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {new Date(ex.startedAt).toLocaleString('pt-BR')}
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {formatDurationMs(ex.durationMs)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="sei-btn sei-btn-secondary sei-btn-sm"
                              onClick={() => {
                                setCopiedHistoryOutput(false);
                                setSelectedHistoryExec(ex);
                              }}
                            >
                              <Eye size={13} />
                              Ver Saída
                            </button>
                            {matchingCard && (
                              <button
                                type="button"
                                className="sei-btn sei-btn-primary sei-btn-sm"
                                title={`Executar novamente "${matchingCard.name}"`}
                                onClick={() => handleExecuteCard(matchingCard)}
                              >
                                <RotateCw size={13} />
                                Reexecutar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : loading ? (
        <section className="sei-card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
          Carregando cards de scripts...
        </section>
      ) : filteredCards.length === 0 ? (
        <section className="sei-card" style={{ textAlign: 'center', padding: 36 }}>
          <Terminal size={30} color="#94a3b8" style={{ marginBottom: 8 }} />
          <div style={{ fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>
            {cards.length === 0 ? 'Nenhum card cadastrado ainda' : 'Nenhum card encontrado para o filtro atual'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
            {cards.length === 0
              ? 'Crie cards para start, stop ou cleanup de serviços apontando para o Agente API e o caminho do arquivo .sh.'
              : 'Ajuste a busca ou a categoria selecionada.'}
          </div>
          {cards.length === 0 && (
            <button type="button" className="sei-btn sei-btn-primary" onClick={() => openCreateModal()}>
              <Plus size={15} />
              Cadastrar Primeiro Card
            </button>
          )}
        </section>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
            gap: 16,
          }}
        >
          {filteredCards.map((card) => {
            const meta = CATEGORY_META[card.category] || CATEGORY_META.CUSTOM;
            const agent = agentById.get(card.agentId);
            const fullCmd = buildBashCommand(card);

            return (
              <div
                key={card.id}
                className="sei-card"
                style={{
                  margin: 0,
                  padding: 16,
                  borderTop: `4px solid ${meta.accent}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <span
                      style={{
                        display: 'inline-block',
                        fontSize: 10.5,
                        fontWeight: 800,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`,
                        marginBottom: 6,
                      }}
                    >
                      {meta.label}
                    </span>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 15,
                        fontWeight: 700,
                        color: 'var(--navy)',
                        wordBreak: 'break-word',
                      }}
                    >
                      {card.name}
                    </h3>
                  </div>

                  <ActionMenu
                    ariaLabel={`Opções do card ${card.name}`}
                    items={[
                      {
                        label: 'Editar',
                        icon: <Pencil size={14} />,
                        onClick: () => openEditModal(card),
                      },
                      {
                        label: 'Remover',
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onClick: () => handleDeleteCard(card),
                      },
                    ]}
                  />
                </div>

                {card.description && (
                  <p style={{ margin: 0, fontSize: 12.5, color: '#475569', lineHeight: 1.45 }}>
                    {card.description}
                  </p>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: agent && agent.active ? '#334155' : '#b45309',
                    background: agent && agent.active ? '#f8fafc' : '#fffbeb',
                    border: `1px solid ${agent && agent.active ? '#e2e8f0' : '#fde68a'}`,
                    borderRadius: 6,
                    padding: '6px 9px',
                  }}
                >
                  <Server size={13} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {agent
                      ? `${agent.name} (${agent.url}${agent.port ? `:${agent.port}` : ''})${agent.active ? '' : ' — INATIVO'}`
                      : 'Agente API removido — edite o card'}
                  </span>
                </div>

                <div
                  style={{
                    background: '#0f172a',
                    color: '#e2e8f0',
                    borderRadius: 6,
                    padding: '8px 10px',
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    fontSize: 11.5,
                    wordBreak: 'break-all',
                    lineHeight: 1.4,
                  }}
                  title={fullCmd}
                >
                  <span style={{ color: '#38bdf8', marginRight: 6 }}>$</span>
                  {card.scriptPath}
                  {card.arguments ? <span style={{ color: '#94a3b8' }}> {card.arguments}</span> : null}
                </div>

                <div
                  style={{
                    marginTop: 'auto',
                    paddingTop: 6,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 11, color: '#64748b' }}>
                    {(() => {
                      const lastExec = lastExecutionByCardName.get(card.name.trim().toLowerCase());
                      if (!lastExec) return `Timeout: ${card.timeoutSeconds || 120}s`;
                      const statusLabel =
                        lastExec.status === 'SUCCEEDED'
                          ? 'Sucesso'
                          : lastExec.status === 'FAILED'
                            ? 'Falhou'
                            : lastExec.status === 'RUNNING'
                              ? 'Executando'
                              : 'Cancelado';
                      const statusColor =
                        lastExec.status === 'SUCCEEDED'
                          ? '#15803d'
                          : lastExec.status === 'FAILED'
                            ? '#dc2626'
                            : '#0369a1';
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setCopiedHistoryOutput(false);
                            setSelectedHistoryExec(lastExec);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            cursor: 'pointer',
                            fontSize: 11,
                            color: '#475569',
                            textAlign: 'left',
                          }}
                          title="Clique para abrir o log da última execução"
                        >
                          Última:{' '}
                          <strong style={{ color: statusColor }}>{statusLabel}</strong> •{' '}
                          {new Date(lastExec.startedAt).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </button>
                      );
                    })()}
                  </span>
                  <button
                    type="button"
                    className="sei-btn sei-btn-primary sei-btn-sm"
                    style={{
                      background: meta.accent,
                      borderColor: meta.accent,
                      padding: '6px 14px',
                    }}
                    disabled={!agent || !agent.active}
                    onClick={() => handleExecuteCard(card)}
                  >
                    <Play size={13} />
                    Executar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Descobrir .sh em Pasta Raiz */}
      {discoverOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1150,
            padding: 16,
          }}
          onClick={() => !discoverLoading && !importingDiscovered && setDiscoverOpen(false)}
        >
          <div
            className="sei-card"
            style={{
              width: '100%',
              maxWidth: 760,
              maxHeight: '88vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 0,
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="sei-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FolderSearch size={17} />
                Descobrir Scripts (.sh) em Pasta Raiz
              </h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '4px 8px' }}
                onClick={() => setDiscoverOpen(false)}
                disabled={discoverLoading || importingDiscovered}
                aria-label="Fechar"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleDiscoverScripts} style={{ display: 'grid', gap: 10 }}>
              <div className="sei-form-grid">
                <div className="sei-field">
                  <label htmlFor="disc-agent">API Agente (Servidor)</label>
                  <select
                    id="disc-agent"
                    className="sei-select"
                    value={discoverAgentId}
                    onChange={(e) => setDiscoverAgentId(e.target.value)}
                    required
                  >
                    <option value="">Selecione um Agente API...</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.url}
                        {a.port ? `:${a.port}` : ''}){a.active ? '' : ' [INATIVO]'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sei-field">
                  <label htmlFor="disc-root">Pasta Raiz no Servidor</label>
                  <input
                    id="disc-root"
                    className="sei-input"
                    style={{ fontFamily: 'monospace', fontSize: 12.5 }}
                    type="text"
                    value={discoverRootPath}
                    onChange={(e) => setDiscoverRootPath(e.target.value)}
                    placeholder="Ex.: /apps/scripts ou /opt/services"
                    required
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={discoverRecursive}
                    onChange={(e) => setDiscoverRecursive(e.target.checked)}
                  />
                  Buscar também em subpastas (recursivo)
                </label>

                <button
                  type="submit"
                  className="sei-btn sei-btn-primary sei-btn-sm"
                  disabled={discoverLoading || importingDiscovered}
                >
                  {discoverLoading ? (
                    <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Search size={14} />
                  )}
                  {discoverLoading ? 'Buscando .sh...' : 'Buscar .sh'}
                </button>
              </div>
            </form>

            {discoverError && (
              <div className="sei-alert sei-alert-error" style={{ marginTop: 12 }}>
                {discoverError}
              </div>
            )}

            {discoverHasSearched && (
              <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong style={{ fontSize: 13, color: 'var(--navy)' }}>
                    Arquivos .sh encontrados ({discoveredPaths.length})
                  </strong>
                  {discoveredPaths.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="sei-btn sei-btn-secondary sei-btn-sm"
                        style={{ padding: '3px 8px', fontSize: 11.5 }}
                        onClick={handleCopyDiscoveredPaths}
                      >
                        {copiedDiscovered ? <Check size={12} /> : <Copy size={12} />}
                        {copiedDiscovered ? 'Copiado!' : 'Copiar Caminhos'}
                      </button>
                      <button
                        type="button"
                        className="sei-btn sei-btn-secondary sei-btn-sm"
                        style={{ padding: '3px 8px', fontSize: 11.5 }}
                        onClick={() => {
                          const allSelected =
                            discoveredPaths.length > 0 &&
                            discoveredPaths.every((p) => selectedDiscovered[p]);
                          if (allSelected) {
                            setSelectedDiscovered({});
                          } else {
                            const next: Record<string, boolean> = {};
                            for (const p of discoveredPaths) next[p] = true;
                            setSelectedDiscovered(next);
                          }
                        }}
                      >
                        {discoveredPaths.every((p) => selectedDiscovered[p])
                          ? 'Desmarcar Todos'
                          : 'Selecionar Todos'}
                      </button>
                    </div>
                  )}
                </div>

                {discoveredPaths.length === 0 ? (
                  <div
                    style={{
                      padding: 20,
                      textAlign: 'center',
                      fontSize: 13,
                      color: 'var(--muted)',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      background: '#f8fafc',
                    }}
                  >
                    Nenhum arquivo <code>.sh</code> encontrado em <code>{discoverRootPath}</code>.
                  </div>
                ) : (
                  <div
                    style={{
                      overflowY: 'auto',
                      maxHeight: '42vh',
                      border: '1px solid var(--border)',
                      borderRadius: 8,
                      background: '#ffffff',
                    }}
                  >
                    {discoveredPaths.map((p) => {
                      const alreadyRegistered = cards.some(
                        (c) => c.agentId === discoverAgentId && c.scriptPath.trim() === p
                      );
                      const inferredCat = inferCategoryFromPath(p);
                      const meta = CATEGORY_META[inferredCat];

                      return (
                        <div
                          key={p}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            padding: '8px 10px',
                            borderBottom: '1px solid #f1f5f9',
                            background: selectedDiscovered[p] ? '#eff6ff' : 'transparent',
                          }}
                        >
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              minWidth: 0,
                              flex: 1,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(selectedDiscovered[p])}
                              onChange={(e) =>
                                setSelectedDiscovered((prev) => ({ ...prev, [p]: e.target.checked }))
                              }
                            />
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 4,
                                background: meta.bg,
                                color: meta.color,
                                flexShrink: 0,
                              }}
                            >
                              {meta.label}
                            </span>
                            <code
                              style={{
                                fontSize: 12,
                                color: '#0f172a',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={p}
                            >
                              {p}
                            </code>
                            {alreadyRegistered && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  color: '#15803d',
                                  background: '#dcfce7',
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  flexShrink: 0,
                                }}
                              >
                                Já cadastrado
                              </span>
                            )}
                          </label>

                          <button
                            type="button"
                            className="sei-btn sei-btn-secondary sei-btn-sm"
                            style={{ padding: '3px 8px', fontSize: 11.5, flexShrink: 0 }}
                            onClick={() => {
                              setDiscoverOpen(false);
                              openCreateModal({
                                agentId: discoverAgentId,
                                scriptPath: p,
                                name: suggestCardNameFromPath(p, false),
                                category: inferredCat,
                              });
                            }}
                          >
                            <Plus size={12} />
                            Criar Card
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {discoveredPaths.some((p) => selectedDiscovered[p]) && (
                  <div
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 8,
                    }}
                  >
                    <button
                      type="button"
                      className="sei-btn sei-btn-primary sei-btn-sm"
                      disabled={importingDiscovered}
                      onClick={handleBulkCreateDiscovered}
                    >
                      <Plus size={14} />
                      {importingDiscovered
                        ? 'Cadastrando...'
                        : `Cadastrar Selecionados (${discoveredPaths.filter((p) => selectedDiscovered[p]).length})`}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Criar / Editar Card */}
      {formOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1100,
            padding: 16,
          }}
          onClick={() => !savingForm && setFormOpen(false)}
        >
          <div
            className="sei-card"
            style={{
              width: '100%',
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
              margin: 0,
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="sei-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Terminal size={16} />
                {editingCard ? `Editar Card — ${editingCard.name}` : 'Novo Card de Script (.sh)'}
              </h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '4px 8px' }}
                onClick={() => setFormOpen(false)}
                disabled={savingForm}
                aria-label="Fechar"
              >
                <X size={15} />
              </button>
            </div>

            {formError && (
              <div className="sei-alert sei-alert-error" style={{ marginBottom: 12 }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveForm} style={{ display: 'grid', gap: 12 }}>
              <div className="sei-form-grid">
                <div className="sei-field">
                  <label htmlFor="sc-name">Nome do Card</label>
                  <input
                    id="sc-name"
                    className="sei-input"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex.: Start Serviço GPS"
                    required
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="sc-category">Tipo / Categoria</label>
                  <select
                    id="sc-category"
                    className="sei-select"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ScriptCardCategory)}
                  >
                    <option value="START">Start (Subir serviço)</option>
                    <option value="STOP">Stop (Parar serviço)</option>
                    <option value="CLEANUP">Cleanup (Limpeza)</option>
                    <option value="RESTART">Restart (Reiniciar)</option>
                    <option value="CUSTOM">Outro</option>
                  </select>
                </div>
              </div>

              <div className="sei-field">
                <label htmlFor="sc-agent">API Agente (Servidor Destino)</label>
                <select
                  id="sc-agent"
                  className="sei-select"
                  value={formAgentId}
                  onChange={(e) => setFormAgentId(e.target.value)}
                  required
                >
                  <option value="">Selecione um Agente API cadastrado...</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.url}
                      {a.port ? `:${a.port}` : ''}){a.active ? '' : ' [INATIVO]'}
                    </option>
                  ))}
                </select>
                {agents.length === 0 && (
                  <div style={{ fontSize: 11.5, color: '#b45309', marginTop: 4 }}>
                    Nenhum Agente API cadastrado. Cadastre primeiro no menu "APIs Agente".
                  </div>
                )}
              </div>

              <div className="sei-field">
                <label htmlFor="sc-path">Caminho do Script .sh no Servidor</label>
                <input
                  id="sc-path"
                  className="sei-input"
                  style={{ fontFamily: 'monospace', fontSize: 12.5 }}
                  type="text"
                  value={formScriptPath}
                  onChange={(e) => setFormScriptPath(e.target.value)}
                  placeholder="/apps/scripts/start_gps.sh"
                  required
                />
              </div>

              <div className="sei-form-grid">
                <div className="sei-field">
                  <label htmlFor="sc-args">Argumentos (Opcional)</label>
                  <input
                    id="sc-args"
                    className="sei-input"
                    style={{ fontFamily: 'monospace', fontSize: 12 }}
                    type="text"
                    value={formArguments}
                    onChange={(e) => setFormArguments(e.target.value)}
                    placeholder="Ex.: --env qaa --force"
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="sc-timeout">Timeout (segundos)</label>
                  <input
                    id="sc-timeout"
                    className="sei-input"
                    type="number"
                    min={1}
                    max={3600}
                    value={formTimeout}
                    onChange={(e) => setFormTimeout(Number(e.target.value) || 120)}
                  />
                </div>
              </div>

              <div className="sei-field">
                <label htmlFor="sc-workdir">Diretório de Trabalho (Opcional)</label>
                <input
                  id="sc-workdir"
                  className="sei-input"
                  style={{ fontFamily: 'monospace', fontSize: 12 }}
                  type="text"
                  value={formWorkingDir}
                  onChange={(e) => setFormWorkingDir(e.target.value)}
                  placeholder="Ex.: /apps/scripts"
                />
              </div>

              <div className="sei-field">
                <label htmlFor="sc-desc">Descrição (Opcional)</label>
                <input
                  id="sc-desc"
                  className="sei-input"
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Ex.: Sobe o processo GPS no ambiente QAA"
                />
              </div>

              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary"
                  onClick={() => setFormOpen(false)}
                  disabled={savingForm}
                >
                  Cancelar
                </button>
                <button type="submit" className="sei-btn sei-btn-primary" disabled={savingForm}>
                  <Save size={15} />
                  {savingForm ? 'Salvando...' : 'Salvar Card'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Saída do Histórico */}
      {selectedHistoryExec && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            padding: 18,
          }}
          onClick={() => setSelectedHistoryExec(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 900,
              height: '76vh',
              background: '#0f172a',
              color: '#e2e8f0',
              borderRadius: 10,
              border: '1px solid #334155',
              boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '12px 16px',
                background: '#003366',
                borderBottom: '1px solid #1e3a5f',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <History size={18} color="#38bdf8" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: '#ffffff' }}>
                    {stripScriptPrefix(selectedHistoryExec.workflowName)}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#cbd5e1' }}>
                    Executado por <strong>{selectedHistoryExec.executedBy}</strong> •{' '}
                    {new Date(selectedHistoryExec.startedAt).toLocaleString('pt-BR')} • Duração:{' '}
                    {formatDurationMs(selectedHistoryExec.durationMs)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {renderExecStatusBadge(selectedHistoryExec.status)}
                <button
                  type="button"
                  className="sei-btn sei-btn-ghost-light sei-btn-sm"
                  onClick={() => setSelectedHistoryExec(null)}
                  aria-label="Fechar"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {selectedHistoryExec.errorMessage && (
              <div
                style={{
                  padding: '8px 16px',
                  background: 'rgba(220, 38, 38, 0.18)',
                  borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#fca5a5',
                  fontSize: 12.5,
                }}
              >
                <strong>Erro:</strong> {selectedHistoryExec.errorMessage}
              </div>
            )}

            <pre
              style={{
                flex: 1,
                margin: 0,
                padding: '14px 16px',
                overflow: 'auto',
                fontFamily: 'Consolas, "Fira Code", ui-monospace, monospace',
                fontSize: 12.5,
                lineHeight: 1.55,
                color: '#e2e8f0',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {selectedHistoryExec.consoleOutput || '(Sem saída registrada para esta execução.)'}
            </pre>

            <div
              style={{
                padding: '10px 16px',
                background: '#1e293b',
                borderTop: '1px solid #334155',
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                disabled={!selectedHistoryExec.consoleOutput}
                onClick={async () => {
                  if (!selectedHistoryExec.consoleOutput) return;
                  try {
                    await navigator.clipboard.writeText(selectedHistoryExec.consoleOutput);
                    setCopiedHistoryOutput(true);
                    window.setTimeout(() => setCopiedHistoryOutput(false), 1800);
                  } catch {
                    // ignore
                  }
                }}
              >
                {copiedHistoryOutput ? <Check size={13} /> : <Copy size={13} />}
                {copiedHistoryOutput ? 'Copiado!' : 'Copiar Saída'}
              </button>

              {(() => {
                const scriptName = stripScriptPrefix(selectedHistoryExec.workflowName);
                const matchingCard = cardByNameLower.get(scriptName.trim().toLowerCase());
                if (!matchingCard) return null;
                return (
                  <button
                    type="button"
                    className="sei-btn sei-btn-primary sei-btn-sm"
                    onClick={() => {
                      setSelectedHistoryExec(null);
                      handleExecuteCard(matchingCard);
                    }}
                  >
                    <RotateCw size={13} />
                    Reexecutar
                  </button>
                );
              })()}

              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                onClick={() => setSelectedHistoryExec(null)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Janela de Execução em Tempo Real */}
      {runModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1300,
            padding: 18,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 920,
              height: '78vh',
              background: '#0f172a',
              color: '#e2e8f0',
              borderRadius: 10,
              border: '1px solid #334155',
              boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Header da janela */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '12px 16px',
                background: '#003366',
                borderBottom: '1px solid #1e3a5f',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <Terminal size={18} color="#38bdf8" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: '#ffffff' }}>
                    {runModal.card.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#cbd5e1' }}>
                    {runModal.agentName} • <code style={{ color: '#7dd3fc' }}>{runModal.command}</code>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {isModalRunning ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(56, 189, 248, 0.2)',
                      color: '#7dd3fc',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />
                    Executando...
                  </span>
                ) : runModal.status === 'SUCCEEDED' ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(34, 197, 94, 0.2)',
                      color: '#86efac',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    <CheckCircle2 size={13} />
                    Concluído (exit 0)
                  </span>
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(239, 68, 68, 0.22)',
                      color: '#fca5a5',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    <XCircle size={13} />
                    {runModal.status}
                    {runModal.exitCode !== null ? ` (exit ${runModal.exitCode})` : ''}
                  </span>
                )}

                <button
                  type="button"
                  className="sei-btn sei-btn-ghost-light sei-btn-sm"
                  onClick={handleCloseRunModal}
                  aria-label="Fechar janela"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {/* Corpo do terminal */}
            <pre
              ref={terminalRef}
              style={{
                flex: 1,
                margin: 0,
                padding: '14px 16px',
                overflow: 'auto',
                fontFamily: 'Consolas, "Fira Code", ui-monospace, monospace',
                fontSize: 12.5,
                lineHeight: 1.55,
                color: '#e2e8f0',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {runModal.output || 'Aguardando saída do script...'}
            </pre>

            {/* Rodapé da janela */}
            <div
              style={{
                padding: '10px 16px',
                background: '#1e293b',
                borderTop: '1px solid #334155',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 12, color: '#94a3b8' }}>
                {runModal.durationMs !== null ? `Duração: ${(runModal.durationMs / 1000).toFixed(2)}s` : 'Iniciando...'}
                {runModal.exitCode !== null ? ` • Exit Code: ${runModal.exitCode}` : ''}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary sei-btn-sm"
                  onClick={handleCopyOutput}
                  disabled={!runModal.output}
                >
                  {copiedOutput ? <Check size={13} /> : <Copy size={13} />}
                  {copiedOutput ? 'Copiado!' : 'Copiar Saída'}
                </button>

                {isModalRunning ? (
                  <button
                    type="button"
                    className="sei-btn sei-btn-danger sei-btn-sm"
                    onClick={handleCancelExecution}
                    disabled={!runModal.executionId}
                  >
                    <Square size={13} />
                    Cancelar Execução
                  </button>
                ) : (
                  <button
                    type="button"
                    className="sei-btn sei-btn-primary sei-btn-sm"
                    onClick={() => handleExecuteCard(runModal.card)}
                  >
                    <RotateCw size={13} />
                    Executar Novamente
                  </button>
                )}

                <button
                  type="button"
                  className="sei-btn sei-btn-secondary sei-btn-sm"
                  onClick={handleCloseRunModal}
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
