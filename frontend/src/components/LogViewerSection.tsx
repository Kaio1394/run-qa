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

interface GrepLineMatch {
  lineNumber: string;
  text: string;
  isContext: boolean;
}

interface GrepFileGroup {
  filePath: string;
  matches: GrepLineMatch[];
}

function wildcardToEre(pattern: string): string {
  return pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
}

function renderGrepHighlightedText(
  text: string,
  regexStr: string,
  ignoreCase: boolean
) {
  if (!regexStr) return text;
  try {
    const re = new RegExp(`(${regexStr})`, ignoreCase ? 'gi' : 'g');
    const parts = text.split(re);
    if (parts.length <= 1) return text;
    return parts.map((part, idx) =>
      idx % 2 === 1 ? (
        <mark
          key={idx}
          style={{
            background: 'rgba(250, 204, 21, 0.35)',
            color: '#fef08a',
            borderRadius: 2,
            padding: '0 2px',
          }}
        >
          {part}
        </mark>
      ) : (
        <span key={idx}>{part}</span>
      )
    );
  } catch {
    return text;
  }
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
  const [checkedPaths, setCheckedPaths] = useState<Record<string, boolean>>({});
  const [listingLoading, setListingLoading] = useState(false);
  const [hasListed, setHasListed] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Modal window open state (Viewer / Tail or Server-side Grep)
  const [modalOpen, setModalOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'viewer' | 'grep'>('viewer');

  // Server-side Grep state
  const [grepPattern, setGrepPattern] = useState('');
  const [grepMode, setGrepMode] = useState<'wildcard' | 'regex'>('wildcard');
  const [grepScope, setGrepScope] = useState<'folder' | 'checked' | 'current'>('folder');
  const [grepFileGlob, setGrepFileGlob] = useState('');
  const [grepIgnoreCase, setGrepIgnoreCase] = useState(true);
  const [grepIncludeGz, setGrepIncludeGz] = useState(true);
  const [grepContextLines, setGrepContextLines] = useState(0);
  const [grepMaxResults, setGrepMaxResults] = useState(500);
  const [grepLoading, setGrepLoading] = useState(false);
  const [grepError, setGrepError] = useState<string | null>(null);
  const [grepResults, setGrepResults] = useState<GrepFileGroup[]>([]);
  const [grepHasRun, setGrepHasRun] = useState(false);
  const [grepTruncated, setGrepTruncated] = useState(false);
  const [grepLastRegex, setGrepLastRegex] = useState('');
  const [grepCopied, setGrepCopied] = useState(false);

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
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLiveTail(false);
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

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
    setRightTab('viewer');
    setModalOpen(true);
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

  const checkedCount = useMemo(
    () => files.filter((f) => checkedPaths[f.path]).length,
    [files, checkedPaths]
  );

  const totalGrepMatches = useMemo(
    () =>
      grepResults.reduce(
        (acc, grp) => acc + grp.matches.filter((m) => !m.isContext).length,
        0
      ),
    [grepResults]
  );

  const handleRunServerGrep = async (e: FormEvent) => {
    e.preventDefault();
    setGrepError(null);
    setGrepTruncated(false);

    if (!activeAgent) {
      setGrepError('Selecione um Agente API no topo da tela.');
      return;
    }
    if (!activeAgent.active) {
      setGrepError(`O Agente API "${activeAgent.name}" está inativo.`);
      return;
    }

    const rawPat = grepPattern.trim();
    if (!rawPat) {
      setGrepError('Informe o texto ou padrão para pesquisar (ex.: Esse é o log [*]).');
      return;
    }

    const effectiveRegex = grepMode === 'wildcard' ? wildcardToEre(rawPat) : rawPat;
    if (grepMode === 'regex') {
      try {
        new RegExp(effectiveRegex);
      } catch (rxErr) {
        setGrepError(
          `Expressão regular inválida: ${rxErr instanceof Error ? rxErr.message : 'verifique a sintaxe'}`
        );
        return;
      }
    }

    const targetFiles: string[] = [];
    if (grepScope === 'current') {
      if (!selectedFile) {
        setGrepError('Selecione um arquivo de log na lista à esquerda ou mude o escopo para "Toda a pasta".');
        return;
      }
      targetFiles.push(selectedFile.path);
    } else if (grepScope === 'checked') {
      for (const f of files) {
        if (checkedPaths[f.path]) targetFiles.push(f.path);
      }
      if (targetFiles.length === 0) {
        setGrepError('Marque pelo menos um arquivo na lista lateral esquerda.');
        return;
      }
    } else {
      if (!folderPath.trim()) {
        setGrepError('Informe a Pasta de Logs no topo da tela para buscar em toda a pasta.');
        return;
      }
    }

    setGrepLoading(true);
    setGrepResults([]);
    setGrepHasRun(false);
    setGrepLastRegex(effectiveRegex);

    try {
      const baseUrl = resolveAgentBaseUrl(activeAgent);
      const qPat = shellQuote(effectiveRegex);
      const flags = `${grepIgnoreCase ? '-i ' : ''}${grepContextLines > 0 ? `-C ${grepContextLines} ` : ''}-n -E`;
      const limit = Math.max(50, Math.min(2000, grepMaxResults));

      let fileProducer: string;
      if (grepScope === 'folder') {
        const qDir = shellQuote(folderPath.trim());
        const depthArg = recursive ? '-maxdepth 3' : '-maxdepth 1';
        const glob = grepFileGlob.trim();
        const nameFilter = glob
          ? `-name ${shellQuote(glob)}`
          : showAllFiles
            ? ''
            : grepIncludeGz
              ? '\\( -name "*.log" -o -name "*.log.*" -o -name "*.out" -o -name "*.err" -o -name "*.txt" -o -name "*.gz" \\)'
              : '\\( -name "*.log" -o -name "*.log.*" -o -name "*.out" -o -name "*.err" -o -name "*.txt" \\)';
        fileProducer = `if [ ! -d ${qDir} ]; then echo "__DIR_NOT_FOUND__"; exit 1; fi; find ${qDir} ${depthArg} -type f ${nameFilter} 2>/dev/null | sort`;
      } else {
        const quotedList = targetFiles.map((p) => shellQuote(p)).join(' ');
        fileProducer = `printf '%s\\n' ${quotedList}`;
      }

      const cmd = [
        `PAT=${qPat}`,
        `TOTAL=0`,
        `LIMIT=${limit}`,
        `while IFS= read -r f; do`,
        `  [ -f "$f" ] || continue`,
        `  case "$f" in`,
        `    *.gz)`,
        grepIncludeGz
          ? `      OUT=$(zgrep ${flags} -- "$PAT" "$f" 2>/dev/null | head -n $((LIMIT - TOTAL + 1)))`
          : `      continue`,
        `      ;;`,
        `    *)`,
        `      OUT=$(grep ${flags} -- "$PAT" "$f" 2>/dev/null | head -n $((LIMIT - TOTAL + 1)))`,
        `      ;;`,
        `  esac`,
        `  if [ -n "$OUT" ]; then`,
        `    echo "__GREP_FILE__:$f"`,
        `    printf '%s\\n' "$OUT"`,
        `    CNT=$(printf '%s\\n' "$OUT" | wc -l)`,
        `    TOTAL=$((TOTAL + CNT))`,
        `    if [ "$TOTAL" -ge "$LIMIT" ]; then`,
        `      echo "__GREP_LIMIT_REACHED__"`,
        `      break`,
        `    fi`,
        `  fi`,
        `done < <(${fileProducer})`,
      ].join('\n');

      const res = await runQuickAgentCommand(baseUrl, cmd, 45);
      if (res.combined.includes('__DIR_NOT_FOUND__')) {
        setGrepError(`Pasta não encontrada no servidor: ${folderPath.trim()}`);
        return;
      }
      if (!res.ok && !res.stdout) {
        setGrepError(`Falha ao executar grep (${res.status}): ${res.stderr || res.combined}`);
        return;
      }

      const groups: GrepFileGroup[] = [];
      let currentGroup: GrepFileGroup | null = null;
      let hitLimit = false;

      for (const rawLine of res.stdout.split(/\r?\n/)) {
        if (rawLine === '__GREP_LIMIT_REACHED__') {
          hitLimit = true;
          continue;
        }
        if (rawLine.startsWith('__GREP_FILE__:')) {
          const fPath = rawLine.slice('__GREP_FILE__:'.length).trim();
          currentGroup = { filePath: fPath, matches: [] };
          groups.push(currentGroup);
          continue;
        }
        if (!currentGroup || !rawLine) continue;
        if (rawLine === '--') {
          currentGroup.matches.push({ lineNumber: '—', text: '---', isContext: true });
          continue;
        }
        const matchColon = rawLine.match(/^(\d+):(.*)$/);
        if (matchColon) {
          currentGroup.matches.push({
            lineNumber: matchColon[1],
            text: matchColon[2],
            isContext: false,
          });
          continue;
        }
        const matchDash = rawLine.match(/^(\d+)-(.*)$/);
        if (matchDash) {
          currentGroup.matches.push({
            lineNumber: matchDash[1],
            text: matchDash[2],
            isContext: true,
          });
          continue;
        }
        currentGroup.matches.push({
          lineNumber: '',
          text: rawLine,
          isContext: false,
        });
      }

      setGrepResults(groups);
      setGrepTruncated(hitLimit);
      setGrepHasRun(true);
    } catch (err) {
      setGrepError(err instanceof Error ? err.message : 'Erro ao executar grep no agente.');
    } finally {
      setGrepLoading(false);
    }
  };

  const formatGrepResultsAsText = () => {
    const out: string[] = [];
    for (const grp of grepResults) {
      out.push(`=== ${grp.filePath} ===`);
      for (const m of grp.matches) {
        out.push(m.lineNumber ? `L.${m.lineNumber}: ${m.text}` : m.text);
      }
      out.push('');
    }
    return out.join('\n');
  };

  const handleCopyGrepResults = async () => {
    if (grepResults.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatGrepResultsAsText());
      setGrepCopied(true);
      window.setTimeout(() => setGrepCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadGrepResults = () => {
    if (grepResults.length === 0) return;
    const dateStr = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    triggerTextDownload(`grep-result-${dateStr}.txt`, formatGrepResultsAsText());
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

      {/* Lista Ampla de Arquivos de Log (100% da largura) */}
      <section className="sei-card" style={{ margin: 0 }}>
        <div
          className="sei-card-header"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 className="sei-card-title" style={{ margin: 0 }}>
              Arquivos de Log ({filteredFiles.length})
              {checkedCount > 0 ? ` • ${checkedCount} marcado(s)` : ''}
            </h2>
            {hasListed && (
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                onClick={() => handleListFolder()}
                disabled={listingLoading}
                title="Atualizar lista de arquivos"
              >
                <RefreshCw size={13} />
                Atualizar
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', minWidth: 210 }}>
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

            <button
              type="button"
              className="sei-btn sei-btn-primary sei-btn-sm"
              disabled={!selectedAgentId}
              onClick={() => {
                setLiveTail(false);
                if (checkedCount > 0) setGrepScope('checked');
                else if (folderPath.trim()) setGrepScope('folder');
                setRightTab('grep');
                setModalOpen(true);
              }}
            >
              <Search size={13} />
              Busca Avançada (Grep){checkedCount > 0 ? ` (${checkedCount})` : ''}
            </button>
          </div>
        </div>

        {/* Atalho abrir arquivo direto */}
        <form
          onSubmit={handleOpenDirectFile}
          style={{
            display: 'flex',
            gap: 8,
            marginBottom: 12,
            alignItems: 'center',
          }}
        >
          <input
            className="sei-input"
            style={{ fontFamily: 'monospace', fontSize: 12, flex: 1 }}
            type="text"
            value={directFilePath}
            onChange={(e) => setDirectFilePath(e.target.value)}
            placeholder="Ou informe o caminho direto de um arquivo de log (ex.: /apps/logs/sp-engine.log) e clique em Abrir..."
          />
          <button
            type="submit"
            className="sei-btn sei-btn-secondary sei-btn-sm"
            disabled={!selectedAgentId || !directFilePath.trim()}
          >
            <ScrollText size={13} />
            Abrir Arquivo
          </button>
        </form>

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th style={{ width: 34, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={filteredFiles.length > 0 && filteredFiles.every((f) => checkedPaths[f.path])}
                    onChange={() => {
                      const allChecked =
                        filteredFiles.length > 0 && filteredFiles.every((f) => checkedPaths[f.path]);
                      if (allChecked) {
                        setCheckedPaths({});
                      } else {
                        const next: Record<string, boolean> = { ...checkedPaths };
                        for (const f of filteredFiles) next[f.path] = true;
                        setCheckedPaths(next);
                      }
                    }}
                    aria-label="Marcar todos os arquivos para busca Grep"
                  />
                </th>
                <th>Arquivo</th>
                <th>Caminho Completo</th>
                <th style={{ width: 110 }}>Tamanho</th>
                <th style={{ width: 155 }}>Modificado em</th>
                <th style={{ width: 195, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {listingLoading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
                    Buscando arquivos de log no servidor...
                  </td>
                </tr>
              ) : !hasListed ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>
                    Informe a pasta de logs acima e clique em <strong>Listar Logs</strong> para ver os arquivos disponíveis.
                  </td>
                </tr>
              ) : filteredFiles.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
                    Nenhum arquivo de log encontrado.
                  </td>
                </tr>
              ) : (
                filteredFiles.map((file) => {
                  const isChecked = Boolean(checkedPaths[file.path]);
                  return (
                    <tr
                      key={file.path}
                      style={{
                        cursor: 'pointer',
                        background: isChecked ? '#eff6ff' : undefined,
                      }}
                      onClick={() => {
                        setLiveTail(false);
                        setRightTab('viewer');
                        setModalOpen(true);
                        loadLogInitial(file);
                      }}
                    >
                      <td
                        style={{ textAlign: 'center' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setCheckedPaths((prev) => ({ ...prev, [file.path]: e.target.checked }))
                          }
                          aria-label={`Marcar ${file.name} para busca Grep`}
                        />
                      </td>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--navy)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <FileText size={14} color="#2563eb" style={{ flexShrink: 0 }} />
                          {file.name}
                        </span>
                      </td>
                      <td
                        style={{
                          fontFamily: 'monospace',
                          fontSize: 12,
                          color: '#475569',
                          maxWidth: 420,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={file.path}
                      >
                        {file.path}
                      </td>
                      <td style={{ fontSize: 12.5, color: '#334155', fontWeight: 600 }}>
                        {formatBytes(file.size)}
                      </td>
                      <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {file.mtime
                          ? new Date(file.mtime * 1000).toLocaleString('pt-BR')
                          : '—'}
                      </td>
                      <td
                        style={{ textAlign: 'right' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="sei-btn sei-btn-primary sei-btn-sm"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                            onClick={() => {
                              setLiveTail(false);
                              setRightTab('viewer');
                              setModalOpen(true);
                              loadLogInitial(file);
                            }}
                          >
                            <ScrollText size={13} />
                            Abrir
                          </button>
                          <button
                            type="button"
                            className="sei-btn sei-btn-secondary sei-btn-sm"
                            style={{ padding: '4px 8px', fontSize: 12 }}
                            title="Buscar (Grep) neste arquivo"
                            onClick={() => {
                              setLiveTail(false);
                              setSelectedFile(file);
                              setGrepScope('current');
                              setRightTab('grep');
                              setModalOpen(true);
                            }}
                          >
                            <Search size={13} />
                          </button>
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

      {/* Janela Ampla (Quase Tela Cheia) de Visualização de Log / Busca Grep */}
      {modalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1400,
            padding: 14,
          }}
          onClick={() => {
            setLiveTail(false);
            setModalOpen(false);
          }}
        >
          <section
            style={{
              width: '96vw',
              maxWidth: 1680,
              height: '92vh',
              margin: 0,
              padding: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              background: '#0f172a',
              borderRadius: 10,
              border: '1px solid #334155',
              boxShadow: '0 25px 70px rgba(0,0,0,0.55)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Abas da Janela + Botão Fechar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 14px',
                background: '#00264d',
                borderBottom: '1px solid #1e3a5f',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => setRightTab('viewer')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: rightTab === 'viewer' ? '#ffffff' : 'rgba(255,255,255,0.1)',
                    color: rightTab === 'viewer' ? '#003366' : '#e2e8f0',
                  }}
                >
                  <ScrollText size={14} />
                  Visualizar / Tail
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('grep')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 12px',
                    borderRadius: 6,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: rightTab === 'grep' ? '#ffffff' : 'rgba(255,255,255,0.1)',
                    color: rightTab === 'grep' ? '#003366' : '#e2e8f0',
                  }}
                >
                  <Search size={14} />
                  Busca (Grep)
                  {grepHasRun && (
                    <span
                      style={{
                        fontSize: 10.5,
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: rightTab === 'grep' ? '#dbeafe' : 'rgba(56, 189, 248, 0.25)',
                        color: rightTab === 'grep' ? '#1e40af' : '#bae6fd',
                      }}
                    >
                      {totalGrepMatches}
                    </span>
                  )}
                </button>
              </div>

              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={() => {
                  setLiveTail(false);
                  setModalOpen(false);
                }}
                title="Fechar janela (Esc)"
              >
                <X size={15} />
                Fechar
              </button>
            </div>

          {rightTab === 'grep' ? (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              {/* Formulário de Grep */}
              <form
                onSubmit={handleRunServerGrep}
                style={{
                  padding: '12px 14px',
                  background: '#1e293b',
                  borderBottom: '1px solid #334155',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <div style={{ flex: '1 1 280px', position: 'relative' }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: '#94a3b8',
                        pointerEvents: 'none',
                      }}
                    />
                    <input
                      className="sei-input"
                      style={{
                        paddingLeft: 30,
                        fontFamily: 'monospace',
                        fontSize: 12.5,
                        background: '#0f172a',
                        color: '#f8fafc',
                        borderColor: '#475569',
                      }}
                      type="text"
                      value={grepPattern}
                      onChange={(e) => setGrepPattern(e.target.value)}
                      placeholder={
                        grepMode === 'wildcard'
                          ? 'Ex.: Esse é o log [*]  (use * como curinga)'
                          : 'Ex.: Esse é o log \\[[0-9]+\\]'
                      }
                    />
                  </div>

                  <div
                    style={{
                      display: 'inline-flex',
                      background: '#0f172a',
                      border: '1px solid #475569',
                      borderRadius: 6,
                      padding: 2,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setGrepMode('wildcard')}
                      style={{
                        border: 'none',
                        borderRadius: 4,
                        padding: '4px 9px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: grepMode === 'wildcard' ? '#2563eb' : 'transparent',
                        color: grepMode === 'wildcard' ? '#ffffff' : '#94a3b8',
                      }}
                    >
                      Curinga (*)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGrepMode('regex')}
                      style={{
                        border: 'none',
                        borderRadius: 4,
                        padding: '4px 9px',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        background: grepMode === 'regex' ? '#2563eb' : 'transparent',
                        color: grepMode === 'regex' ? '#ffffff' : '#94a3b8',
                      }}
                    >
                      Regex
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="sei-btn sei-btn-primary sei-btn-sm"
                    disabled={grepLoading || !selectedAgentId || !grepPattern.trim()}
                    style={{ height: 34 }}
                  >
                    {grepLoading ? (
                      <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                    ) : (
                      <Search size={14} />
                    )}
                    {grepLoading ? 'Buscando...' : 'Executar Grep'}
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 11.5,
                    color: '#cbd5e1',
                  }}
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ color: '#94a3b8', fontWeight: 600 }}>Escopo:</span>
                    {(
                      [
                        { key: 'folder', label: 'Toda a pasta' },
                        { key: 'checked', label: `Marcados (${checkedCount})` },
                        { key: 'current', label: 'Arquivo atual' },
                      ] as const
                    ).map((sc) => (
                      <button
                        key={sc.key}
                        type="button"
                        onClick={() => setGrepScope(sc.key)}
                        style={{
                          border: `1px solid ${grepScope === sc.key ? '#38bdf8' : '#475569'}`,
                          background: grepScope === sc.key ? 'rgba(56, 189, 248, 0.2)' : '#0f172a',
                          color: grepScope === sc.key ? '#bae6fd' : '#cbd5e1',
                          borderRadius: 5,
                          padding: '3px 8px',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  {grepScope === 'folder' && (
                    <input
                      className="sei-input"
                      style={{
                        width: 155,
                        padding: '3px 7px',
                        fontSize: 11.5,
                        fontFamily: 'monospace',
                        background: '#0f172a',
                        color: '#f8fafc',
                        borderColor: '#475569',
                      }}
                      type="text"
                      value={grepFileGlob}
                      onChange={(e) => setGrepFileGlob(e.target.value)}
                      placeholder="Filtro nome: gps*.log*"
                      title="Opcional: filtrar nomes de arquivo na pasta (ex.: gps*.log*)"
                    />
                  )}

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={grepIgnoreCase}
                      onChange={(e) => setGrepIgnoreCase(e.target.checked)}
                    />
                    Ignorar maiúsc. (-i)
                  </label>

                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={grepIncludeGz}
                      onChange={(e) => setGrepIncludeGz(e.target.checked)}
                    />
                    Incluir .gz
                  </label>

                  <select
                    className="sei-select"
                    style={{
                      width: 'auto',
                      padding: '3px 6px',
                      fontSize: 11,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      borderColor: '#475569',
                    }}
                    value={grepContextLines}
                    onChange={(e) => setGrepContextLines(Number(e.target.value) || 0)}
                    title="Linhas de contexto antes e depois (-C)"
                  >
                    <option value={0}>Contexto: 0 linhas</option>
                    <option value={2}>Contexto: ±2 linhas</option>
                    <option value={5}>Contexto: ±5 linhas</option>
                  </select>

                  <select
                    className="sei-select"
                    style={{
                      width: 'auto',
                      padding: '3px 6px',
                      fontSize: 11,
                      background: '#0f172a',
                      color: '#e2e8f0',
                      borderColor: '#475569',
                    }}
                    value={grepMaxResults}
                    onChange={(e) => setGrepMaxResults(Number(e.target.value) || 500)}
                    title="Limite máximo de linhas retornadas"
                  >
                    <option value={200}>Máx. 200 linhas</option>
                    <option value={500}>Máx. 500 linhas</option>
                    <option value={1000}>Máx. 1.000 linhas</option>
                  </select>
                </div>
              </form>

              {grepError && (
                <div
                  style={{
                    padding: '8px 14px',
                    background: 'rgba(220, 38, 38, 0.2)',
                    borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
                    color: '#fca5a5',
                    fontSize: 12,
                  }}
                >
                  {grepError}
                </div>
              )}

              {grepHasRun && (
                <div
                  style={{
                    padding: '7px 14px',
                    background: '#0b1120',
                    borderBottom: '1px solid #1e293b',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    fontSize: 12,
                    color: '#cbd5e1',
                  }}
                >
                  <span>
                    <strong>{totalGrepMatches}</strong> ocorrência(s) em{' '}
                    <strong>{grepResults.length}</strong> arquivo(s)
                    {grepTruncated && (
                      <span style={{ color: '#fde68a', marginLeft: 8 }}>
                        (limite de {grepMaxResults} linhas atingido — refine o padrão se precisar)
                      </span>
                    )}
                  </span>
                  {grepResults.length > 0 && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="sei-btn sei-btn-secondary sei-btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={handleCopyGrepResults}
                      >
                        {grepCopied ? <Check size={12} /> : <Copy size={12} />}
                        {grepCopied ? 'Copiado!' : 'Copiar'}
                      </button>
                      <button
                        type="button"
                        className="sei-btn sei-btn-secondary sei-btn-sm"
                        style={{ padding: '2px 8px', fontSize: 11 }}
                        onClick={handleDownloadGrepResults}
                      >
                        <Download size={12} />
                        Baixar .txt
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Lista de Resultados do Grep */}
              <div
                style={{
                  flex: 1,
                  overflow: 'auto',
                  padding: '12px 14px',
                  fontFamily: 'Consolas, "Fira Code", ui-monospace, monospace',
                  fontSize: 12,
                  lineHeight: 1.55,
                  color: '#e2e8f0',
                }}
              >
                {grepLoading ? (
                  <div style={{ color: '#94a3b8', padding: 20 }}>
                    Executando grep no servidor...
                  </div>
                ) : !grepHasRun ? (
                  <div style={{ color: '#64748b', padding: 24, textAlign: 'center', lineHeight: 1.6 }}>
                    Digite um padrão acima (ex.: <code style={{ color: '#7dd3fc' }}>Esse é o log [*]</code>), escolha o escopo (<strong>Toda a pasta</strong>, <strong>Marcados</strong> ou <strong>Arquivo atual</strong>) e clique em <strong>Executar Grep</strong>.
                  </div>
                ) : grepResults.length === 0 ? (
                  <div style={{ color: '#94a3b8', padding: 24, textAlign: 'center' }}>
                    Nenhuma ocorrência encontrada para <code style={{ color: '#fde68a' }}>{grepPattern}</code>.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {grepResults.map((grp) => {
                      const matchCount = grp.matches.filter((m) => !m.isContext).length;
                      return (
                        <div
                          key={grp.filePath}
                          style={{
                            border: '1px solid #334155',
                            borderRadius: 8,
                            overflow: 'hidden',
                            background: '#0b1120',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              padding: '7px 10px',
                              background: '#1e293b',
                              borderBottom: '1px solid #334155',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              <FileText size={13} color="#38bdf8" style={{ flexShrink: 0 }} />
                              <span
                                style={{
                                  fontWeight: 700,
                                  color: '#7dd3fc',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                                title={grp.filePath}
                              >
                                {grp.filePath}
                              </span>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background: 'rgba(56, 189, 248, 0.18)',
                                  color: '#bae6fd',
                                  flexShrink: 0,
                                }}
                              >
                                {matchCount} ocorrência(s)
                              </span>
                            </div>
                            <button
                              type="button"
                              className="sei-btn sei-btn-secondary sei-btn-sm"
                              style={{ padding: '2px 8px', fontSize: 11, flexShrink: 0 }}
                              onClick={() => {
                                const name = grp.filePath.split('/').pop() || grp.filePath;
                                const existing = files.find((f) => f.path === grp.filePath);
                                setLiveTail(false);
                                setRightTab('viewer');
                                loadLogInitial(
                                  existing ?? { path: grp.filePath, name, size: 0, mtime: 0 }
                                );
                              }}
                            >
                              Abrir no Viewer
                            </button>
                          </div>

                          <div style={{ padding: '6px 10px', overflowX: 'auto' }}>
                            {grp.matches.map((m, idx) => (
                              <div
                                key={idx}
                                style={{
                                  display: 'flex',
                                  gap: 10,
                                  opacity: m.isContext ? 0.65 : 1,
                                  whiteSpace: 'pre',
                                }}
                              >
                                <span
                                  style={{
                                    color: '#64748b',
                                    minWidth: 52,
                                    textAlign: 'right',
                                    userSelect: 'none',
                                    flexShrink: 0,
                                  }}
                                >
                                  {m.lineNumber ? `L.${m.lineNumber}` : ''}
                                </span>
                                <span style={{ color: m.isContext ? '#94a3b8' : '#e2e8f0' }}>
                                  {m.isContext
                                    ? m.text
                                    : renderGrepHighlightedText(
                                        m.text,
                                        grepLastRegex,
                                        grepIgnoreCase
                                      )}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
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
            </>
          )}
          </section>
        </div>
      )}
    </>
  );
}
