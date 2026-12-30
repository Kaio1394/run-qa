import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Trash2,
  WrapText,
  X,
} from 'lucide-react';
import {
  AgentApiDto,
  executeAgentFileAction,
  executeAgentScript,
  getAgentApis,
  getAgentScriptStatus,
  resolveAgentBaseUrl,
} from '../api/client';

interface LogFileEntry {
  path: string;
  name: string;
  size: number;
  mtime: number;
}

interface FavoriteLogFolder {
  id: string;
  label: string;
  agentId: string;
  folderPath: string;
}

interface FileMeta {
  inode: string;
  size: number;
  mtime: number;
}

const FAVORITES_KEY = 'run_qa_log_viewer_favorites_v1';
const MAX_BUFFER_LINES = 8000;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function shellQuote(val: string): string {
  return `'${val.replace(/'/g, "'\\''")}'`;
}

function loadFavorites(): FavoriteLogFolder[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveFavorites(list: FavoriteLogFolder[]) {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
}

async function runQuickAgentCommand(
  agentBaseUrl: string,
  script: string,
  timeoutSeconds = 30
): Promise<{ ok: boolean; stdout: string; stderr: string; combined: string; status: string }> {
  const accepted = await executeAgentScript(agentBaseUrl, {
    script,
    timeoutSeconds,
    shell: 'bash',
  });

  let dto = await getAgentScriptStatus(agentBaseUrl, accepted.executionId);
  while (dto.status === 'QUEUED' || dto.status === 'RUNNING') {
    await new Promise((resolve) => window.setTimeout(resolve, 280));
    dto = await getAgentScriptStatus(agentBaseUrl, accepted.executionId);
  }

  return {
    ok: dto.status === 'SUCCEEDED',
    stdout: dto.stdout || '',
    stderr: dto.stderr || '',
    combined: dto.combinedOutput || dto.stdout || dto.stderr || '',
    status: dto.status,
  };
}

function getLineColor(line: string): string | undefined {
  if (line.startsWith('⟳ [ROTAÇÃO DETECTADA]')) return '#fbbf24';
  if (/\b(ERROR|FATAL|SEVERE|CRITICAL|EXCEPTION)\b/i.test(line)) return '#fca5a5';
  if (/\b(WARN|WARNING)\b/i.test(line)) return '#fde68a';
  if (/\b(DEBUG|TRACE)\b/i.test(line)) return '#94a3b8';
  return undefined;
}

export function LogViewerSection() {
  const [agents, setAgents] = useState<AgentApiDto[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');
  const [folderPath, setFolderPath] = useState('');
  const [recursive, setRecursive] = useState(true);
  const [showAllFiles, setShowAllFiles] = useState(false);

  const [favorites, setFavorites] = useState<FavoriteLogFolder[]>(() => loadFavorites());

  // Folder file listing
  const [files, setFiles] = useState<LogFileEntry[]>([]);
  const [fileSearch, setFileSearch] = useState('');
  const [listingLoading, setListingLoading] = useState(false);
  const [hasListed, setHasListed] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Selected log file & content
  const [selectedFile, setSelectedFile] = useState<LogFileEntry | null>(null);
  const [directFilePath, setDirectFilePath] = useState('');
  const [tailLines, setTailLines] = useState(300);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [fileMeta, setFileMeta] = useState<FileMeta | null>(null);
  const [loadingLog, setLoadingLog] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);

  // Live tail & rotation tracking
  const [liveTail, setLiveTail] = useState(false);
  const [pollIntervalMs, setPollIntervalMs] = useState(3000);
  const [rotationCount, setRotationCount] = useState(0);
  const [waitingAfterRotation, setWaitingAfterRotation] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  // Viewer controls
  const [grepFilter, setGrepFilter] = useState('');
  const [onlyMatching, setOnlyMatching] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const [wrapLines, setWrapLines] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const fileMetaRef = useRef<FileMeta | null>(null);
  const pollingBusyRef = useRef(false);

  useEffect(() => {
    fileMetaRef.current = fileMeta;
  }, [fileMeta]);

  useEffect(() => {
    getAgentApis()
      .then((list) => {
        setAgents(list);
        const firstActive = list.find((a) => a.active) ?? list[0];
        if (firstActive) setSelectedAgentId((prev) => prev || firstActive.id);
      })
      .catch((err) => {
        setListError(err instanceof Error ? err.message : 'Erro ao carregar Agentes API.');
      });
  }, []);

  const agentById = useMemo(() => {
    const map = new Map<string, AgentApiDto>();
    for (const a of agents) map.set(a.id, a);
    return map;
  }, [agents]);

  const activeAgent = agentById.get(selectedAgentId) ?? null;

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) => f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q)
    );
  }, [files, fileSearch]);

  const displayedLines = useMemo(() => {
    const q = grepFilter.trim().toLowerCase();
    if (!q || !onlyMatching) return logLines;
    return logLines.filter((line) => line.toLowerCase().includes(q));
  }, [logLines, grepFilter, onlyMatching]);

  useEffect(() => {
    if (autoScroll && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [displayedLines, autoScroll]);

  const handleListFolder = async (e?: FormEvent, overrideAgentId?: string, overridePath?: string) => {
    if (e) e.preventDefault();
    const targetAgentId = overrideAgentId ?? selectedAgentId;
    const targetPath = (overridePath ?? folderPath).trim();
    const agent = agentById.get(targetAgentId);

    setListError(null);
    if (!agent) {
      setListError('Selecione um Agente API.');
      return;
    }
    if (!agent.active) {
      setListError(`O Agente API "${agent.name}" está inativo.`);
      return;
    }
    if (!targetPath) {
      setListError('Informe a pasta de logs no servidor (ex.: /apps/logs).');
      return;
    }

    setListingLoading(true);
    try {
      const baseUrl = resolveAgentBaseUrl(agent);
      const qDir = shellQuote(targetPath);
      const depthArg = recursive ? '-maxdepth 3' : '-maxdepth 1';
      const nameFilter = showAllFiles
        ? ''
        : '\\( -name "*.log" -o -name "*.log.*" -o -name "*.out" -o -name "*.err" -o -name "*.txt" -o -name "*.gz" \\)';

      // GNU find -printf with safe fallback
      const cmd = [
        `if [ ! -d ${qDir} ]; then echo "__DIR_NOT_FOUND__"; exit 1; fi`,
        `find ${qDir} ${depthArg} -type f ${nameFilter} -printf '%T@|%s|%p\\n' 2>/dev/null | sort -rn | head -n 300`,
      ].join('; ');

      const res = await runQuickAgentCommand(baseUrl, cmd, 30);
      if (res.combined.includes('__DIR_NOT_FOUND__')) {
        setListError(`Pasta não encontrada no servidor: ${targetPath}`);
        setFiles([]);
        setHasListed(true);
        return;
      }
      if (!res.ok) {
        setListError(`Falha ao listar logs (${res.status}): ${res.stderr || res.combined}`);
        return;
      }

      const parsed: LogFileEntry[] = [];
      for (const rawLine of res.stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        const firstSep = line.indexOf('|');
        const secondSep = firstSep >= 0 ? line.indexOf('|', firstSep + 1) : -1;
        if (firstSep < 0 || secondSep < 0) continue;
        const mtime = Math.floor(Number(line.slice(0, firstSep)) || 0);
        const size = Number(line.slice(firstSep + 1, secondSep)) || 0;
        const fullPath = line.slice(secondSep + 1).trim();
        if (!fullPath) continue;
        const name = fullPath.split('/').pop() || fullPath;
        parsed.push({ path: fullPath, name, size, mtime });
      }

      setFiles(parsed);
      setHasListed(true);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Erro ao listar arquivos de log.');
    } finally {
      setListingLoading(false);
    }
  };

  const loadLogInitial = useCallback(
    async (file: LogFileEntry, linesCount = tailLines) => {
      const agent = agentById.get(selectedAgentId);
      if (!agent || !agent.active) {
        setLogError('Agente API selecionado está indisponível ou inativo.');
        return;
      }

      setSelectedFile(file);
      setDirectFilePath(file.path);
      setLoadingLog(true);
      setLogError(null);
      setWaitingAfterRotation(false);
      setRotationCount(0);

      try {
        const baseUrl = resolveAgentBaseUrl(agent);
        const qFile = shellQuote(file.path);
        const isGz = file.path.toLowerCase().endsWith('.gz');
        const readCmd = isGz
          ? `zcat ${qFile} 2>/dev/null | tail -n ${linesCount} | head -c 900000`
          : `tail -n ${linesCount} ${qFile} 2>/dev/null | head -c 900000`;

        const cmd = [
          `if [ ! -f ${qFile} ]; then echo "__FILE_NOT_FOUND__"; exit 1; fi`,
          `META=$(stat -c '%i:%s:%Y' ${qFile} 2>/dev/null || echo "0:0:0")`,
          `echo "__META__:$META"`,
          readCmd,
        ].join('; ');

        const res = await runQuickAgentCommand(baseUrl, cmd, 30);
        if (res.combined.includes('__FILE_NOT_FOUND__')) {
          setLogError(`Arquivo não encontrado no servidor: ${file.path}`);
          setLogLines([]);
          setFileMeta(null);
          return;
        }
        if (!res.ok) {
          setLogError(`Erro ao ler log (${res.status}): ${res.stderr || res.combined}`);
          return;
        }

        const rawLines = res.stdout.split(/\r?\n/);
        let parsedMeta: FileMeta = { inode: '0', size: file.size, mtime: file.mtime };
        let contentStartIdx = 0;

        if (rawLines[0]?.startsWith('__META__:')) {
          const parts = rawLines[0].slice('__META__:'.length).trim().split(':');
          parsedMeta = {
            inode: parts[0] || '0',
            size: Number(parts[1]) || 0,
            mtime: Number(parts[2]) || 0,
          };
          contentStartIdx = 1;
        }

        const contentLines = rawLines.slice(contentStartIdx);
        if (contentLines.length > 0 && contentLines[contentLines.length - 1] === '') {
          contentLines.pop();
        }

        setFileMeta(parsedMeta);
        setLogLines(contentLines.slice(-MAX_BUFFER_LINES));
        setLastUpdatedAt(new Date().toLocaleTimeString('pt-BR'));
      } catch (err) {
        setLogError(err instanceof Error ? err.message : 'Erro ao carregar arquivo de log.');
      } finally {
        setLoadingLog(false);
      }
    },
    [agentById, selectedAgentId, tailLines]
  );

  // Rotation-safe incremental polling when Live Tail is active
  useEffect(() => {
    if (!liveTail || !selectedFile || !activeAgent || !activeAgent.active) return;
    if (selectedFile.path.toLowerCase().endsWith('.gz')) {
      setLiveTail(false);
      return;
    }

    let cancelled = false;
    const baseUrl = resolveAgentBaseUrl(activeAgent);
    const qFile = shellQuote(selectedFile.path);

    const pollOnce = async () => {
      if (cancelled || pollingBusyRef.current) return;
      pollingBusyRef.current = true;
      try {
        const prev = fileMetaRef.current;
        const prevInode = prev?.inode || '0';
        const prevSize = prev?.size ?? 0;

        const cmd = [
          `if [ ! -f ${qFile} ]; then echo "__MISSING__"; exit 0; fi`,
          `CUR_INODE=$(stat -c '%i' ${qFile} 2>/dev/null || echo 0)`,
          `CUR_SIZE=$(stat -c '%s' ${qFile} 2>/dev/null || echo 0)`,
          `CUR_MTIME=$(stat -c '%Y' ${qFile} 2>/dev/null || echo 0)`,
          `if [ "$CUR_INODE" != "${prevInode}" ] || [ "$CUR_SIZE" -lt ${prevSize} ]; then`,
          `  echo "__ROTATED__:$CUR_INODE:$CUR_SIZE:$CUR_MTIME"`,
          `  tail -n 200 ${qFile} 2>/dev/null | head -c 524288`,
          `elif [ "$CUR_SIZE" -gt ${prevSize} ]; then`,
          `  echo "__APPEND__:$CUR_INODE:$CUR_SIZE:$CUR_MTIME"`,
          `  tail -c +$((${prevSize} + 1)) ${qFile} 2>/dev/null | head -c 524288`,
          `else`,
          `  echo "__UNCHANGED__:$CUR_INODE:$CUR_SIZE:$CUR_MTIME"`,
          `fi`,
        ].join('\n');

        const res = await runQuickAgentCommand(baseUrl, cmd, 15);
        if (cancelled || !res.ok) return;

        const outLines = res.stdout.split(/\r?\n/);
        const header = (outLines[0] || '').trim();

        if (header === '__MISSING__') {
          setWaitingAfterRotation(true);
          return;
        }

        setWaitingAfterRotation(false);

        if (header.startsWith('__UNCHANGED__:')) {
          setLastUpdatedAt(new Date().toLocaleTimeString('pt-BR'));
          return;
        }

        if (header.startsWith('__ROTATED__:')) {
          const [, inode, sizeStr, mtimeStr] = header.split(':');
          const nextMeta: FileMeta = {
            inode: inode || '0',
            size: Number(sizeStr) || 0,
            mtime: Number(mtimeStr) || 0,
          };
          const newLines = outLines.slice(1);
          if (newLines.length > 0 && newLines[newLines.length - 1] === '') newLines.pop();

          setFileMeta(nextMeta);
          setRotationCount((c) => c + 1);
          setLastUpdatedAt(new Date().toLocaleTimeString('pt-BR'));
          setLogLines((prevLines) => {
            const divider = `⟳ [ROTAÇÃO DETECTADA] ${new Date().toLocaleTimeString('pt-BR')} — Arquivo recriado/truncado (novo inode=${nextMeta.inode}, ${formatBytes(nextMeta.size)}). Retomando leitura...`;
            return [...prevLines, '', divider, ...newLines].slice(-MAX_BUFFER_LINES);
          });
          return;
        }

        if (header.startsWith('__APPEND__:')) {
          const [, inode, sizeStr, mtimeStr] = header.split(':');
          const nextMeta: FileMeta = {
            inode: inode || '0',
            size: Number(sizeStr) || 0,
            mtime: Number(mtimeStr) || 0,
          };
          const appended = outLines.slice(1);
          if (appended.length > 0 && appended[appended.length - 1] === '') appended.pop();

          setFileMeta(nextMeta);
          setLastUpdatedAt(new Date().toLocaleTimeString('pt-BR'));
          if (appended.length > 0) {
            setLogLines((prevLines) => [...prevLines, ...appended].slice(-MAX_BUFFER_LINES));
          }
        }
      } catch {
        // non-blocking on transient network blip
      } finally {
        pollingBusyRef.current = false;
      }
    };

    const timer = window.setInterval(pollOnce, pollIntervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveTail, selectedFile, activeAgent, pollIntervalMs]);

  const handleOpenDirectFile = (e: FormEvent) => {
    e.preventDefault();
    const p = directFilePath.trim();
    if (!p) return;
    const name = p.split('/').pop() || p;
    setLiveTail(false);
    loadLogInitial({ path: p, name, size: 0, mtime: 0 });
  };

  const triggerTextDownload = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullLog = async () => {
    if (!selectedFile || !activeAgent) return;
    const currentSize = fileMeta?.size ?? selectedFile.size ?? 0;

    if (selectedFile.path.toLowerCase().endsWith('.gz')) {
      triggerTextDownload(
        selectedFile.name.replace(/\.gz$/i, '.log'),
        logLines.join('\n')
      );
      return;
    }

    if (currentSize > 20 * 1024 * 1024) {
      const ok = window.confirm(
        `Este arquivo tem ${formatBytes(currentSize)}. Baixar o arquivo inteiro via navegador pode demorar ou consumir bastante memória. Deseja continuar mesmo assim? (Clique em Cancelar para usar "Baixar Exibido").`
      );
      if (!ok) return;
    }

    setDownloading(true);
    setLogError(null);
    try {
      const baseUrl = resolveAgentBaseUrl(activeAgent);
      const res = await executeAgentFileAction(baseUrl, {
        action: 'READ',
        path: selectedFile.path,
      });
      triggerTextDownload(selectedFile.name, res.content ?? '');
    } catch (err) {
      setLogError(
        err instanceof Error
          ? `Erro ao baixar log completo: ${err.message}`
          : 'Erro ao baixar log completo.'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadDisplayed = () => {
    if (!selectedFile) return;
    const suffix = grepFilter.trim() ? '.filtrado' : '.trecho';
    triggerTextDownload(`${selectedFile.name}${suffix}.log`, displayedLines.join('\n'));
  };

  const handleCopyVisible = async () => {
    if (displayedLines.length === 0) return;
    try {
      await navigator.clipboard.writeText(displayedLines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const isCurrentFavorite = favorites.some(
    (f) => f.agentId === selectedAgentId && f.folderPath.trim() === folderPath.trim()
  );

  const handleToggleFavorite = () => {
    const clean = folderPath.trim();
    if (!selectedAgentId || !clean) return;

    if (isCurrentFavorite) {
      const next = favorites.filter(
        (f) => !(f.agentId === selectedAgentId && f.folderPath.trim() === clean)
      );
      setFavorites(next);
      saveFavorites(next);
      return;
    }

    const agentName = activeAgent?.name || 'Agente';
    const shortDir = clean.split('/').filter(Boolean).pop() || clean;
    const next: FavoriteLogFolder[] = [
      {
        id: `${Date.now()}`,
        label: `${agentName}: ${shortDir}`,
        agentId: selectedAgentId,
        folderPath: clean,
      },
      ...favorites,
    ].slice(0, 12);
    setFavorites(next);
    saveFavorites(next);
  };

  const handleRemoveFavorite = (id: string) => {
    const next = favorites.filter((f) => f.id !== id);
    setFavorites(next);
    saveFavorites(next);
  };

  return (
    <>
      <section className="sei-card" style={{ marginBottom: 14 }}>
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
              <ScrollText size={20} />
              Visualizador de Logs
            </h1>
            <p className="sei-section-subtitle">
              Aponte uma pasta de logs no servidor via Agente API, selecione o arquivo desejado, acompanhe em tempo real (com detecção automática de rotação) e faça download.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => handleListFolder(e)} style={{ marginTop: 12, display: 'grid', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 320px) 1fr auto auto', gap: 8, alignItems: 'end' }}>
            <div className="sei-field" style={{ margin: 0 }}>
              <label htmlFor="log-agent">Agente API (Servidor)</label>
              <select
                id="log-agent"
                className="sei-select"
                value={selectedAgentId}
                onChange={(e) => {
                  setSelectedAgentId(e.target.value);
                  setLiveTail(false);
                }}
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

            <div className="sei-field" style={{ margin: 0 }}>
              <label htmlFor="log-folder">Pasta de Logs no Servidor</label>
              <input
                id="log-folder"
                className="sei-input"
                style={{ fontFamily: 'monospace', fontSize: 12.5 }}
                type="text"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder="Ex.: /apps/logs ou /var/log"
              />
            </div>

            <button
              type="button"
              className="sei-btn sei-btn-secondary"
              style={{ height: 38 }}
              disabled={!selectedAgentId || !folderPath.trim()}
              onClick={handleToggleFavorite}
              title={isCurrentFavorite ? 'Remover dos favoritos' : 'Salvar pasta nos favoritos'}
            >
              {isCurrentFavorite ? <BookmarkCheck size={15} color="#003366" /> : <Bookmark size={15} />}
            </button>

            <button
              type="submit"
              className="sei-btn sei-btn-primary"
              style={{ height: 38 }}
              disabled={listingLoading || !selectedAgentId || !folderPath.trim()}
            >
              {listingLoading ? (
                <Loader2 size={15} style={{ animation: 'spin 1s linear infinite' }} />
              ) : (
                <FolderOpen size={15} />
              )}
              {listingLoading ? 'Listando...' : 'Listar Logs'}
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, fontSize: 12 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={recursive}
                onChange={(e) => setRecursive(e.target.checked)}
              />
              Incluir subpastas (até 3 níveis)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showAllFiles}
                onChange={(e) => setShowAllFiles(e.target.checked)}
              />
              Mostrar todos os arquivos (não apenas .log/.out/.err/.txt/.gz)
            </label>
          </div>
        </form>

        {favorites.length > 0 && (
          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#475569' }}>Favoritos:</span>
            {favorites.map((fav) => (
              <span
                key={fav.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1e3a8a',
                  borderRadius: 999,
                  padding: '2px 8px',
                  fontSize: 11.5,
                }}
              >
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                    fontWeight: 600,
                    fontSize: 11.5,
                  }}
                  title={`${fav.folderPath}`}
                  onClick={() => {
                    setSelectedAgentId(fav.agentId);
                    setFolderPath(fav.folderPath);
                    handleListFolder(undefined, fav.agentId, fav.folderPath);
                  }}
                >
                  {fav.label}
                </button>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#64748b',
                    cursor: 'pointer',
                    padding: 0,
                    display: 'inline-flex',
                  }}
                  onClick={() => handleRemoveFavorite(fav.id)}
                  title="Remover favorito"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        {listError && (
          <div className="sei-alert sei-alert-error" style={{ marginTop: 12 }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{listError}</span>
          </div>
        )}
      </section>

      {/* Split Layout: Lista de Arquivos (Esquerda) + Terminal de Log (Direita) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(260px, 320px) 1fr',
          gap: 14,
          alignItems: 'stretch',
        }}
      >
        {/* Painel Esquerdo: Lista de Arquivos da Pasta */}
        <section
          className="sei-card"
          style={{
            margin: 0,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            maxHeight: '72vh',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13, color: 'var(--navy)' }}>
              Arquivos ({filteredFiles.length})
            </strong>
            {hasListed && (
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => handleListFolder()}
                disabled={listingLoading}
                title="Atualizar lista de arquivos"
              >
                <RefreshCw size={11} />
              </button>
            )}
          </div>

          <div style={{ position: 'relative' }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#64748b',
                pointerEvents: 'none',
              }}
            />
            <input
              className="sei-input"
              style={{ paddingLeft: 28, fontSize: 12 }}
              type="text"
              value={fileSearch}
              onChange={(e) => setFileSearch(e.target.value)}
              placeholder="Filtrar arquivos..."
            />
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minHeight: 220,
            }}
          >
            {listingLoading ? (
              <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12.5, padding: 24 }}>
                Buscando arquivos...
              </div>
            ) : !hasListed ? (
              <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12, padding: 20, lineHeight: 1.5 }}>
                Informe a pasta de logs acima e clique em <strong>Listar Logs</strong> para ver os arquivos disponíveis.
              </div>
            ) : filteredFiles.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 12, padding: 20 }}>
                Nenhum arquivo de log encontrado.
              </div>
            ) : (
              filteredFiles.map((file) => {
                const isSelected = selectedFile?.path === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => {
                      setLiveTail(false);
                      loadLogInitial(file);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      border: `1px solid ${isSelected ? '#2563eb' : '#e2e8f0'}`,
                      background: isSelected ? '#eff6ff' : '#ffffff',
                      borderRadius: 6,
                      padding: '8px 9px',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                    title={file.path}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <FileText size={13} color={isSelected ? '#1d4ed8' : '#64748b'} style={{ flexShrink: 0 }} />
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontSize: 12,
                          fontWeight: 700,
                          color: isSelected ? '#1e3a8a' : '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {file.name}
                      </span>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 10.5,
                        color: '#64748b',
                      }}
                    >
                      <span>{formatBytes(file.size)}</span>
                      <span>
                        {file.mtime
                          ? new Date(file.mtime * 1000).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Atalho abrir arquivo direto */}
          <form
            onSubmit={handleOpenDirectFile}
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: 8,
              display: 'flex',
              gap: 6,
            }}
          >
            <input
              className="sei-input"
              style={{ fontFamily: 'monospace', fontSize: 11.5, flex: 1 }}
              type="text"
              value={directFilePath}
              onChange={(e) => setDirectFilePath(e.target.value)}
              placeholder="Ou abra caminho direto..."
            />
            <button
              type="submit"
              className="sei-btn sei-btn-secondary sei-btn-sm"
              disabled={!selectedAgentId || !directFilePath.trim()}
            >
              Abrir
            </button>
          </form>
        </section>

        {/* Painel Direito: Terminal de Visualização */}
        <section
          className="sei-card"
          style={{
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            height: '72vh',
            background: '#0f172a',
            border: '1px solid #334155',
          }}
        >
          {/* Barra superior do visualizador */}
          <div
            style={{
              padding: '10px 14px',
              background: '#003366',
              borderBottom: '1px solid #1e3a5f',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              color: '#ffffff',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 13.5,
                  fontFamily: 'monospace',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={selectedFile?.path || ''}
              >
                {selectedFile ? selectedFile.path : 'Nenhum arquivo selecionado'}
              </div>
              <div style={{ fontSize: 11, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 2 }}>
                {fileMeta && <span>Tamanho: {formatBytes(fileMeta.size)}</span>}
                {fileMeta && fileMeta.inode !== '0' && <span>Inode: {fileMeta.inode}</span>}
                <span>Linhas: {displayedLines.length}{grepFilter.trim() ? ` / ${logLines.length}` : ''}</span>
                {lastUpdatedAt && <span>Atualizado: {lastUpdatedAt}</span>}
                {rotationCount > 0 && (
                  <span style={{ color: '#fde68a', fontWeight: 700 }}>
                    ⟳ {rotationCount} rotação(ões) detectada(s)
                  </span>
                )}
                {waitingAfterRotation && (
                  <span style={{ color: '#fde68a', fontWeight: 700 }}>
                    Aguardando recriação do arquivo...
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <select
                className="sei-select"
                style={{
                  width: 'auto',
                  padding: '4px 8px',
                  fontSize: 11.5,
                  background: '#0f172a',
                  color: '#e2e8f0',
                  borderColor: '#475569',
                }}
                value={tailLines}
                onChange={(e) => {
                  const n = Number(e.target.value) || 300;
                  setTailLines(n);
                  if (selectedFile) loadLogInitial(selectedFile, n);
                }}
                title="Quantidade de linhas iniciais"
              >
                <option value={100}>Últimas 100</option>
                <option value={300}>Últimas 300</option>
                <option value={500}>Últimas 500</option>
                <option value={1000}>Últimas 1.000</option>
                <option value={3000}>Últimas 3.000</option>
              </select>

              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                disabled={!selectedFile || loadingLog}
                onClick={() => selectedFile && loadLogInitial(selectedFile)}
                title="Recarregar arquivo"
              >
                <RotateCcw size={13} />
              </button>

              {selectedFile && !selectedFile.path.toLowerCase().endsWith('.gz') && (
                <>
                  <button
                    type="button"
                    className={`sei-btn sei-btn-sm ${liveTail ? 'sei-btn-danger' : 'sei-btn-primary'}`}
                    style={{
                      background: liveTail ? '#dc2626' : '#16a34a',
                      borderColor: liveTail ? '#dc2626' : '#16a34a',
                    }}
                    onClick={() => setLiveTail((prev) => !prev)}
                  >
                    {liveTail ? <Pause size={13} /> : <Play size={13} />}
                    {liveTail ? 'Pausar Live' : 'Ao Vivo (Tail)'}
                  </button>
                  <select
                    className="sei-select"
                    style={{
                      width: 'auto',
                      padding: '4px 6px',
                      fontSize: 11,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      borderColor: '#475569',
                    }}
                    value={pollIntervalMs}
                    onChange={(e) => setPollIntervalMs(Number(e.target.value) || 3000)}
                    title="Intervalo de atualização do Live Tail"
                  >
                    <option value={2000}>2s</option>
                    <option value={3000}>3s</option>
                    <option value={5000}>5s</option>
                  </select>
                </>
              )}

              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                disabled={!selectedFile || downloading}
                onClick={handleDownloadFullLog}
                title="Baixar o arquivo de log completo do servidor"
              >
                {downloading ? (
                  <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />
                ) : (
                  <Download size={13} />
                )}
                {downloading ? 'Baixando...' : 'Baixar Log'}
              </button>
            </div>
          </div>

          {/* Barra de filtro / grep e controles de tela */}
          <div
            style={{
              padding: '7px 12px',
              background: '#1e293b',
              borderBottom: '1px solid #334155',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 1 260px' }}>
              <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
                <Search
                  size={13}
                  style={{
                    position: 'absolute',
                    left: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  className="sei-input"
                  style={{
                    paddingLeft: 26,
                    paddingTop: 4,
                    paddingBottom: 4,
                    fontSize: 12,
                    background: '#0f172a',
                    color: '#f8fafc',
                    borderColor: '#475569',
                  }}
                  type="text"
                  value={grepFilter}
                  onChange={(e) => setGrepFilter(e.target.value)}
                  placeholder="Filtrar linhas (grep)..."
                />
              </div>

              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '3px 7px', fontSize: 11 }}
                onClick={() => setGrepFilter((prev) => (prev === 'ERROR' ? '' : 'ERROR'))}
              >
                ERROR
              </button>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '3px 7px', fontSize: 11 }}
                onClick={() => setGrepFilter((prev) => (prev === 'WARN' ? '' : 'WARN'))}
              >
                WARN
              </button>
              {grepFilter && (
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary sei-btn-sm"
                  style={{ padding: '3px 6px', fontSize: 11 }}
                  onClick={() => setGrepFilter('')}
                  title="Limpar filtro"
                >
                  <X size={11} />
                </button>
              )}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlyMatching}
                  onChange={(e) => setOnlyMatching(e.target.checked)}
                />
                Só correspondentes
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{
                  padding: '3px 7px',
                  fontSize: 11,
                  background: autoScroll ? '#dbeafe' : undefined,
                  color: autoScroll ? '#1e40af' : undefined,
                }}
                onClick={() => setAutoScroll((prev) => !prev)}
                title="Rolar automaticamente para o final"
              >
                <ArrowDownToLine size={12} />
                Auto-scroll
              </button>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{
                  padding: '3px 7px',
                  fontSize: 11,
                  background: wrapLines ? '#dbeafe' : undefined,
                  color: wrapLines ? '#1e40af' : undefined,
                }}
                onClick={() => setWrapLines((prev) => !prev)}
                title="Quebrar linhas longas"
              >
                <WrapText size={12} />
              </button>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '3px 7px', fontSize: 11 }}
                disabled={displayedLines.length === 0}
                onClick={handleCopyVisible}
                title="Copiar linhas exibidas"
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
              </button>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '3px 7px', fontSize: 11 }}
                disabled={!selectedFile || displayedLines.length === 0}
                onClick={handleDownloadDisplayed}
                title="Baixar apenas o trecho/filtro exibido"
              >
                <Download size={12} />
                Trecho
              </button>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                style={{ padding: '3px 7px', fontSize: 11 }}
                disabled={logLines.length === 0}
                onClick={() => setLogLines([])}
                title="Limpar tela"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>

          {logError && (
            <div
              style={{
                padding: '8px 14px',
                background: 'rgba(220, 38, 38, 0.2)',
                borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#fca5a5',
                fontSize: 12,
              }}
            >
              {logError}
            </div>
          )}

          {/* Conteúdo do Log */}
          <div
            ref={logContainerRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
              if (!nearBottom && autoScroll) setAutoScroll(false);
            }}
            style={{
              flex: 1,
              overflow: 'auto',
              padding: '10px 14px',
              fontFamily: 'Consolas, "Fira Code", ui-monospace, monospace',
              fontSize: 12,
              lineHeight: 1.55,
              color: '#e2e8f0',
            }}
          >
            {loadingLog ? (
              <div style={{ color: '#94a3b8', padding: 16 }}>
                Carregando log...
              </div>
            ) : !selectedFile ? (
              <div style={{ color: '#64748b', padding: 24, textAlign: 'center' }}>
                Selecione um arquivo de log na lista à esquerda (ou informe o caminho direto) para visualizar aqui.
              </div>
            ) : displayedLines.length === 0 ? (
              <div style={{ color: '#64748b', padding: 16 }}>
                {grepFilter.trim()
                  ? `Nenhuma linha corresponde ao filtro "${grepFilter}".`
                  : '(Arquivo vazio ou tela limpa.)'}
              </div>
            ) : (
              displayedLines.map((line, idx) => {
                const color = getLineColor(line);
                const isMatchHighlight =
                  !onlyMatching &&
                  grepFilter.trim() &&
                  line.toLowerCase().includes(grepFilter.trim().toLowerCase());
                return (
                  <div
                    key={idx}
                    style={{
                      color,
                      background: isMatchHighlight ? 'rgba(250, 204, 21, 0.16)' : undefined,
                      whiteSpace: wrapLines ? 'pre-wrap' : 'pre',
                      wordBreak: wrapLines ? 'break-word' : undefined,
                    }}
                  >
                    {line || ' '}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>
    </>
  );
}
