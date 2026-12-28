import { ChangeEvent, DragEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Code2,
  Copy,
  Database,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  GitBranch,
  Globe,
  GripVertical,
  Layers,
  List,
  LogOut,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Square,
  Terminal,
  Trash2,
  Upload,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import { useI18n } from '../i18n/I18nContext';
import {
  AgentApiDto,
  AgentScriptStatusDto,
  cancelAgentScript,
  closeDbSession,
  createWorkflow,
  DbConnectionDto,
  deleteWorkflow,
  executeAgentFileAction,
  executeAgentScript,
  executeAgentTibcoSend,
  executeDbQuery,
  executeWorkflowHttpRequest,
  FileActionType,
  finishWorkflowExecution,
  getAgentApis,
  getAgentScriptStatus,
  getDbConnections,
  getTibcoTemplates,
  getWorkflows,
  resolveAgentBaseUrl,
  startWorkflowExecution,
  TibcoTemplateDto,
  updateWorkflow,
  WorkflowDto,
  WorkflowExecutionStatus,
} from '../api/client';

type NodeKind = 'log' | 'script' | 'http' | 'file' | 'if' | 'tibco' | 'db' | 'assert' | 'try_catch' | 'subflow' | 'step' | 'loop' | 'break' | 'delay';
type LogMode = 'append' | 'overwrite';
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type ScriptShell = 'auto' | 'bash' | 'powershell' | 'cmd';
type IfConditionType =
  | 'STRING_EQUALS'
  | 'STRING_NOT_EQUALS'
  | 'STRING_CONTAINS'
  | 'STRING_NOT_CONTAINS'
  | 'STRING_STARTS_WITH'
  | 'STRING_ENDS_WITH'
  | 'IS_EMPTY'
  | 'IS_NOT_EMPTY'
  | 'INT_EQUALS'
  | 'INT_NOT_EQUALS'
  | 'INT_GREATER_THAN'
  | 'INT_GREATER_OR_EQUAL'
  | 'INT_LESS_THAN'
  | 'INT_LESS_OR_EQUAL'
  | 'LIST_LEN_EQUALS'
  | 'LIST_LEN_GREATER_THAN'
  | 'LIST_LEN_LESS_THAN'
  | 'LIST_IS_EMPTY'
  | 'LIST_IS_NOT_EMPTY'
  | 'FILE_EXISTS'
  | 'FILE_NOT_EXISTS';
type EdgeSourceHandle = 'default' | 'true' | 'false' | 'loop_body';
type LoopMode = 'table' | 'list' | 'dictionary' | 'times';
type IfCombinator = 'AND' | 'OR';
type NodeRunState = 'idle' | 'running' | 'succeeded' | 'failed';

interface BaseNodeData {
  id: string;
  label: string;
  x: number;
  y: number;
  disabled?: boolean;
}

interface LogNodeData extends BaseNodeData {
  kind: 'log';
  logPath: string;
  logMode: LogMode;
  message?: string;
  selectedAgentId?: string;
}

interface ScriptNodeData extends BaseNodeData {
  kind: 'script';
  selectedAgentId: string;
  shell?: ScriptShell;
  script: string;
  workingDirectory: string;
  timeoutSeconds: number;
  outputVariableName?: string;
}

interface HttpNodeData extends BaseNodeData {
  kind: 'http';
  method: HttpMethod;
  url: string;
  headersJson: string;
  body: string;
  timeoutSeconds: number;
  responseVariableName?: string;
  statusVariableName?: string;
}

interface FileNodeData extends BaseNodeData {
  kind: 'file';
  selectedAgentId: string;
  action: FileActionType;
  path: string;
  destinationPath?: string;
  content?: string;
  overwrite?: boolean;
  outputVariableName?: string;
}

interface IfConditionRule {
  id: string;
  conditionType: IfConditionType;
  leftValue: string;
  rightValue: string;
  selectedAgentId?: string;
}

interface IfNodeData extends BaseNodeData {
  kind: 'if';
  combinator?: IfCombinator;
  conditions?: IfConditionRule[];
  // Legacy single-condition fields kept optional for backward compatibility
  conditionType?: IfConditionType;
  leftValue?: string;
  rightValue?: string;
  selectedAgentId?: string;
}

interface TibcoNodeData extends BaseNodeData {
  kind: 'tibco';
  selectedAgentId: string;
  templateId: string;
  csvSource: 'path' | 'content';
  csvPath: string;
  csvContent: string;
  daemon?: string;
  network?: string;
  service?: string;
  tibrvLibPath?: string;
  baseDate?: string;
  delayMs?: number;
  fixPipeToSoh?: boolean;
  dryRun?: boolean;
  outputVariableName?: string;
}

interface DbNodeData extends BaseNodeData {
  kind: 'db';
  connectionId: string;
  query: string;
  timeoutSeconds: number;
  maxRows: number;
  outputVariableName?: string;
  rowCountVariableName?: string;
}

interface AssertNodeData extends BaseNodeData {
  kind: 'assert';
  combinator?: IfCombinator;
  conditions: IfConditionRule[];
  stopOnFail?: boolean;
  failureMessage?: string;
  outputVariableName?: string;
}

interface TryCatchNodeData extends BaseNodeData {
  kind: 'try_catch';
  errorVariableName?: string;
  failedNodeVariableName?: string;
  failExecutionOnCatch?: boolean;
}

interface SubflowNodeData extends BaseNodeData {
  kind: 'subflow';
  targetWorkflowId: string;
  inputValues: Record<string, string>;
  outputMappings?: Record<string, string>;
}

interface StepNodeData extends BaseNodeData {
  kind: 'step';
  description?: string;
}

interface LoopNodeData extends BaseNodeData {
  kind: 'loop';
  loopName: string;
  loopMode: LoopMode;
  sourceVariableName: string;
  itemVariableName: string;
  timesCount?: number;
}

interface BreakNodeData extends BaseNodeData {
  kind: 'break';
  targetLoopId: string;
}

interface DelayNodeData extends BaseNodeData {
  kind: 'delay';
  duration: number;
  unit: 'seconds' | 'milliseconds';
}

type FlowNodeData =
  | LogNodeData
  | ScriptNodeData
  | HttpNodeData
  | FileNodeData
  | IfNodeData
  | TibcoNodeData
  | DbNodeData
  | AssertNodeData
  | TryCatchNodeData
  | SubflowNodeData
  | StepNodeData
  | LoopNodeData
  | BreakNodeData
  | DelayNodeData;

interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: EdgeSourceHandle;
}

type VariableScope = 'internal' | 'input' | 'output';
type VariableValueType = 'string' | 'int' | 'list' | 'table' | 'dictionary';

interface FlowVariable {
  id: string;
  name: string;
  scope: VariableScope;
  valueType: VariableValueType;
  defaultValue: string;
  description: string;
}

interface StoredFlowGraph {
  nodes: FlowNodeData[];
  edges: FlowEdge[];
  variables: FlowVariable[];
}

const DND_MIME = 'application/x-runqa-node-kind';
const NODE_CLIPBOARD_KEY = 'run_qa_node_clipboard_v1';

function createId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseWorkflowGraph(rawJson: string): StoredFlowGraph {
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      const nodes = (parsed as Partial<FlowNodeData>[]).map((n, idx) => ({
        ...n,
        x: typeof n.x === 'number' ? n.x : 80 + idx * 320,
        y: typeof n.y === 'number' ? n.y : 140,
      })) as FlowNodeData[];
      const edges: FlowEdge[] = [];
      for (let i = 0; i < nodes.length - 1; i++) {
        edges.push({ id: `edge-${i}`, source: nodes[i].id, target: nodes[i + 1].id });
      }
      return { nodes, edges, variables: [] };
    }
    if (parsed && Array.isArray(parsed.nodes)) {
      const rawVars = Array.isArray(parsed.variables) ? parsed.variables : [];
      const variables: FlowVariable[] = rawVars.map((v: Record<string, unknown>) => ({
        id: typeof v.id === 'string' ? v.id : createId(),
        name: typeof v.name === 'string' ? v.name : '',
        scope:
          v.scope === 'internal' || v.scope === 'input' || v.scope === 'output'
            ? v.scope
            : v.direction === 'input' || v.direction === 'output'
              ? v.direction
              : 'internal',
        valueType:
          v.valueType === 'string' ||
          v.valueType === 'int' ||
          v.valueType === 'list' ||
          v.valueType === 'table' ||
          v.valueType === 'dictionary'
            ? v.valueType
            : 'string',
        defaultValue: typeof v.defaultValue === 'string' ? v.defaultValue : '',
        description: typeof v.description === 'string' ? v.description : '',
      }));
      return {
        nodes: parsed.nodes as FlowNodeData[],
        edges: Array.isArray(parsed.edges) ? (parsed.edges as FlowEdge[]) : [],
        variables,
      };
    }
  } catch {
    // ignore malformed json
  }
  return { nodes: [], edges: [], variables: [] };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseTableData(raw: string): { columns: string[]; rows: Record<string, string>[] } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { columns: [], rows: [] };
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const colSet = new Set<string>();
        const rows: Record<string, string>[] = [];
        for (const item of parsed) {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const rowObj: Record<string, string> = {};
            for (const [k, v] of Object.entries(item as Record<string, unknown>)) {
              colSet.add(k);
              rowObj[k] = v == null ? '' : String(v);
            }
            rows.push(rowObj);
          }
        }
        return { columns: Array.from(colSet), rows };
      }
    } catch {
      // fall through to CSV parser
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { columns: [], rows: [] };

  const headerLine = lines[0];
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';
  const columns = parseCsvLine(headerLine, delimiter).filter(Boolean);
  if (columns.length === 0) return { columns: [], rows: [] };

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i], delimiter);
    const rowObj: Record<string, string> = {};
    for (let c = 0; c < columns.length; c++) {
      rowObj[columns[c]] = cells[c] ?? '';
    }
    rows.push(rowObj);
  }
  return { columns, rows };
}

function parseDictionaryData(raw: string): Record<string, string> {
  const trimmed = (raw || '').trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          out[k] = v == null ? '' : String(v);
        }
        return out;
      }
    } catch {
      // fall through to key=value lines
    }
  }
  const out: Record<string, string> = {};
  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim();
    if (!clean || clean.startsWith('#')) continue;
    const eqIdx = clean.indexOf('=');
    const colIdx = clean.indexOf(':');
    const sepIdx = eqIdx > 0 ? eqIdx : colIdx;
    if (sepIdx > 0) {
      const k = clean.slice(0, sepIdx).trim();
      const v = clean.slice(sepIdx + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

function parseListItems(raw: string): string[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => (v == null ? '' : String(v)));
      }
    } catch {
      // fallback
    }
  }
  return trimmed
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function resolveVariableExpression(expr: string, values: Record<string, string>): string | undefined {
  const clean = expr.trim();
  if (!clean) return undefined;
  if (Object.prototype.hasOwnProperty.call(values, clean)) {
    return values[clean];
  }

  // Table/List indexed access: varName[0].Coluna or varName[0]
  const idxMatch = clean.match(/^([A-Za-z_][A-Za-z0-9_]*)\[(\d+)\](?:\.([A-Za-z0-9_]+))?$/);
  if (idxMatch) {
    const [, baseName, idxStr, colName] = idxMatch;
    if (!Object.prototype.hasOwnProperty.call(values, baseName)) return undefined;
    const idx = Number.parseInt(idxStr, 10);
    const tbl = parseTableData(values[baseName]);
    if (tbl.rows.length > 0) {
      const row = tbl.rows[idx];
      if (!row) return '';
      if (!colName) return JSON.stringify(row);
      if (Object.prototype.hasOwnProperty.call(row, colName)) return row[colName];
      const ciKey = Object.keys(row).find((k) => k.toLowerCase() === colName.toLowerCase());
      return ciKey ? row[ciKey] : '';
    }
    const items = parseListItems(values[baseName]);
    return items[idx] ?? '';
  }

  // Dot access: varName.prop or varName.length
  const dotIdx = clean.indexOf('.');
  if (dotIdx > 0) {
    const baseName = clean.slice(0, dotIdx);
    const prop = clean.slice(dotIdx + 1);
    if (!Object.prototype.hasOwnProperty.call(values, baseName)) return undefined;
    const rawVal = values[baseName];
    if (prop === 'length') {
      const tbl = parseTableData(rawVal);
      if (tbl.rows.length > 0) return String(tbl.rows.length);
      const dict = parseDictionaryData(rawVal);
      if (Object.keys(dict).length > 0 && rawVal.trim().startsWith('{')) {
        return String(Object.keys(dict).length);
      }
      return String(parseListItems(rawVal).length);
    }
    const dict = parseDictionaryData(rawVal);
    if (Object.prototype.hasOwnProperty.call(dict, prop)) return dict[prop];
    const ciKey = Object.keys(dict).find((k) => k.toLowerCase() === prop.toLowerCase());
    if (ciKey) return dict[ciKey];
  }

  return undefined;
}

function substituteVariables(text: string, values: Record<string, string>): string {
  return text.replace(
    /\{\{\s*([A-Za-z_][A-Za-z0-9_]*(?:\[\d+\])?(?:\.[A-Za-z0-9_]+)*)\s*\}\}/g,
    (match, expr: string) => {
      const resolved = resolveVariableExpression(expr, values);
      return resolved !== undefined ? resolved : match;
    }
  );
}

function extractOutputsFromLog(output: string, declaredOutputNames: Set<string>): Record<string, string> {
  const found: Record<string, string> = {};
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const ghaMatch = line.match(/^::set-output\s+name=([A-Za-z_][A-Za-z0-9_]*)::(.*)$/);
    if (ghaMatch) {
      const [, name, val] = ghaMatch;
      if (declaredOutputNames.size === 0 || declaredOutputNames.has(name)) {
        found[name] = val;
      }
      continue;
    }
    const prefixMatch = line.match(/^RUN_QA_OUTPUT_([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (prefixMatch) {
      const [, name, val] = prefixMatch;
      if (declaredOutputNames.size === 0 || declaredOutputNames.has(name)) {
        found[name] = val;
      }
    }
  }
  return found;
}

const FILE_ACTION_LABELS: Record<FileActionType, string> = {
  READ: 'Ler Arquivo',
  WRITE: 'Criar / Sobrescrever Arquivo',
  APPEND: 'Acrescentar ao Arquivo',
  COPY: 'Copiar Arquivo',
  MOVE: 'Mover / Renomear',
  DELETE: 'Excluir Arquivo / Pasta',
  EXISTS: 'Verificar se Existe',
  LIST_DIR: 'Listar Pasta',
  MKDIR: 'Criar Pasta',
};

const IF_CONDITION_LABELS: Record<IfConditionType, string> = {
  STRING_EQUALS: 'Texto igual a (==)',
  STRING_NOT_EQUALS: 'Texto diferente de (!=)',
  STRING_CONTAINS: 'Texto contém',
  STRING_NOT_CONTAINS: 'Texto não contém',
  STRING_STARTS_WITH: 'Começa com',
  STRING_ENDS_WITH: 'Termina com',
  IS_EMPTY: 'Está vazio',
  IS_NOT_EMPTY: 'Não está vazio',
  INT_EQUALS: 'Número igual a (==)',
  INT_NOT_EQUALS: 'Número diferente de (!=)',
  INT_GREATER_THAN: 'Maior que (>)',
  INT_GREATER_OR_EQUAL: 'Maior ou igual (>=)',
  INT_LESS_THAN: 'Menor que (<)',
  INT_LESS_OR_EQUAL: 'Menor ou igual (<=)',
  LIST_LEN_EQUALS: 'Tamanho da lista igual a (==)',
  LIST_LEN_GREATER_THAN: 'Tamanho da lista maior que (>)',
  LIST_LEN_LESS_THAN: 'Tamanho da lista menor que (<)',
  LIST_IS_EMPTY: 'Lista está vazia',
  LIST_IS_NOT_EMPTY: 'Lista não está vazia',
  FILE_EXISTS: 'Arquivo / Pasta existe',
  FILE_NOT_EXISTS: 'Arquivo / Pasta NÃO existe',
};

function isFileCondition(cond: IfConditionType): boolean {
  return cond === 'FILE_EXISTS' || cond === 'FILE_NOT_EXISTS';
}

function isUnaryCondition(cond: IfConditionType): boolean {
  return (
    cond === 'IS_EMPTY' ||
    cond === 'IS_NOT_EMPTY' ||
    cond === 'LIST_IS_EMPTY' ||
    cond === 'LIST_IS_NOT_EMPTY' ||
    isFileCondition(cond)
  );
}

function parseListLength(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.length;
  } catch {
    // fallback to comma/newline split
  }
  return trimmed
    .split(/[\r\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

function resolveIfValue(expr: string, vars: Record<string, string>): string {
  const trimmed = expr.trim();
  const direct = resolveVariableExpression(trimmed, vars);
  if (direct !== undefined) {
    return direct;
  }
  return substituteVariables(expr, vars);
}

function getEnclosingLoops(
  nodeId: string,
  allNodes: FlowNodeData[],
  allEdges: FlowEdge[]
): LoopNodeData[] {
  const byId = new Map(allNodes.map((n) => [n.id, n]));
  const result: LoopNodeData[] = [];
  const seenLoopIds = new Set<string>();
  const visited = new Set<string>();
  const queue: string[] = [nodeId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const e of allEdges) {
      if (e.target !== cur) continue;
      const parent = byId.get(e.source);
      if (!parent) continue;
      if (parent.kind === 'loop' && (e.sourceHandle ?? 'default') === 'loop_body') {
        if (!seenLoopIds.has(parent.id)) {
          seenLoopIds.add(parent.id);
          result.push(parent);
        }
      }
      if (!visited.has(parent.id)) {
        queue.push(parent.id);
      }
    }
  }
  return result;
}

function getEnclosingLoopsForTarget(
  sourceId: string,
  handle: EdgeSourceHandle,
  allNodes: FlowNodeData[],
  allEdges: FlowEdge[]
): LoopNodeData[] {
  const src = allNodes.find((n) => n.id === sourceId);
  const outer = getEnclosingLoops(sourceId, allNodes, allEdges);
  if (src && src.kind === 'loop' && handle === 'loop_body') {
    return [src, ...outer.filter((l) => l.id !== src.id)];
  }
  return outer;
}

function getIfConditions(node: IfNodeData): IfConditionRule[] {
  if (Array.isArray(node.conditions) && node.conditions.length > 0) {
    return node.conditions;
  }
  return [
    {
      id: `${node.id}-c1`,
      conditionType: node.conditionType ?? 'INT_EQUALS',
      leftValue: node.leftValue ?? '',
      rightValue: node.rightValue ?? '',
      selectedAgentId: node.selectedAgentId,
    },
  ];
}

function topologicalOrder(nodes: FlowNodeData[], edges: FlowEdge[]): FlowNodeData[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const e of edges) {
    if (inDegree.has(e.source) && inDegree.has(e.target)) {
      adj.get(e.source)!.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
    }
  }

  const orderedIds: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    orderedIds.push(id);
    for (const next of adj.get(id) ?? []) {
      const deg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }

  // Append any remaining nodes (e.g. if cycle) so nothing is silently dropped
  for (const n of nodes) {
    if (!orderedIds.includes(n.id)) orderedIds.push(n.id);
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

export function FlowSection() {
  const { t, localizeNodeLabel } = useI18n();
  // List view state
  const [savedWorkflows, setSavedWorkflows] = useState<WorkflowDto[]>([]);
  const [loadingWorkflows, setLoadingWorkflows] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Editor modal/fullscreen state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorViewMode, setEditorViewMode] = useState<'flowchart' | 'list'>('list');
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({});
  const [branchInsertPicker, setBranchInsertPicker] = useState<{
    sourceId: string;
    handle: EdgeSourceHandle;
  } | null>(null);
  const [actionSearch, setActionSearch] = useState('');
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    step: true,
    control: true,
    database: true,
    messaging: true,
    system: true,
    file: true,
  });
  const [draggingListNodeId, setDraggingListNodeId] = useState<string | null>(null);
  const [listDropTarget, setListDropTarget] = useState<{
    nodeId: string;
    pos: 'before' | 'after';
  } | null>(null);
  const [currentWorkflowId, setCurrentWorkflowId] = useState<string | null>(null);
  const [workflowName, setWorkflowName] = useState('');
  const [nodes, setNodes] = useState<FlowNodeData[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [variables, setVariables] = useState<FlowVariable[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'node' | 'variables'>('node');
  const [capturedOutputs, setCapturedOutputs] = useState<Record<string, string>>({});
  const [expandedVarIds, setExpandedVarIds] = useState<Record<string, boolean>>({});
  const [collapsedVarScopes, setCollapsedVarScopes] = useState<Record<VariableScope, boolean>>({
    input: false,
    internal: false,
    output: false,
  });
  const [runInputModalOpen, setRunInputModalOpen] = useState(false);
  const [runInputValues, setRunInputValues] = useState<Record<string, string>>({});
  const [addingVariable, setAddingVariable] = useState(false);
  const [newVarName, setNewVarName] = useState('');
  const [newVarScope, setNewVarScope] = useState<VariableScope>('internal');
  const [newVarType, setNewVarType] = useState<VariableValueType>('string');
  const [newVarDefault, setNewVarDefault] = useState('');
  const [newVarDesc, setNewVarDesc] = useState('');
  const [contextMenu, setContextMenu] = useState<{
    nodeId: string;
    x: number;
    y: number;
  } | null>(null);
  const [sqlEditorNodeId, setSqlEditorNodeId] = useState<string | null>(null);
  const [sqlTestLoading, setSqlTestLoading] = useState(false);
  const [sqlTestOutput, setSqlTestOutput] = useState<{ ok: boolean; text: string } | null>(null);
  const sqlTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const sqlGutterRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Agents & execution state
  const [agents, setAgents] = useState<AgentApiDto[]>([]);
  const [tibcoTemplates, setTibcoTemplates] = useState<TibcoTemplateDto[]>([]);
  const [dbConnections, setDbConnections] = useState<DbConnectionDto[]>([]);
  const [savingWorkflow, setSavingWorkflow] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [nodeStates, setNodeStates] = useState<Record<string, NodeRunState>>({});
  const [consoleLog, setConsoleLog] = useState('');
  const [consoleExpanded, setConsoleExpanded] = useState(false);
  const [lastExecution, setLastExecution] = useState<AgentScriptStatusDto | null>(null);

  const activeRunRef = useRef<{ agentUrl: string; executionId: string } | null>(null);
  const activeDbSessionKeyRef = useRef<string | null>(null);
  const cancelRequestedRef = useRef(false);

  const loadWorkflows = async () => {
    setLoadingWorkflows(true);
    setListError(null);
    try {
      const list = await getWorkflows();
      setSavedWorkflows(list);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Erro ao carregar workflows.');
    } finally {
      setLoadingWorkflows(false);
    }
  };

  const loadAgents = async () => {
    try {
      const list = await getAgentApis();
      setAgents(list.filter((a) => a.active));
    } catch {
      // handled when executing
    }
  };

  const loadTibcoTemplates = async () => {
    try {
      const list = await getTibcoTemplates();
      setTibcoTemplates(list);
    } catch {
      // handled when executing
    }
  };

  const loadDbConnections = async () => {
    try {
      const list = await getDbConnections();
      setDbConnections(list.filter((c) => c.active));
    } catch {
      // handled when executing
    }
  };

  useEffect(() => {
    loadWorkflows();
    loadAgents();
    loadTibcoTemplates();
    loadDbConnections();
  }, []);

  const openNewWorkflowEditor = () => {
    setCurrentWorkflowId(null);
    setWorkflowName('');
    setNodes([]);
    setEdges([]);
    setVariables([]);
    setSelectedNodeId(null);
    setInspectorTab('node');
    setCapturedOutputs({});
    setExpandedVarIds({});
    setAddingVariable(false);
    setNodeStates({});
    setConsoleLog('');
    setLastExecution(null);
    setEditorError(null);
    setSaveSuccess(null);
    setConsoleExpanded(false);
    setEditorOpen(true);
  };

  const openExistingWorkflowEditor = (wf: WorkflowDto) => {
    const graph = parseWorkflowGraph(wf.nodesJson);
    setCurrentWorkflowId(wf.id);
    setWorkflowName(wf.name);
    setNodes(graph.nodes);
    setEdges(graph.edges);
    setVariables(graph.variables);
    setSelectedNodeId(graph.nodes[0]?.id ?? null);
    setInspectorTab('node');
    setCapturedOutputs({});
    setExpandedVarIds({});
    setAddingVariable(false);
    setNodeStates({});
    setConsoleLog('');
    setLastExecution(null);
    setEditorError(null);
    setSaveSuccess(null);
    setConsoleExpanded(false);
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (running) return;
    setEditorOpen(false);
    loadWorkflows();
  };

  const handleDeleteFromList = async (wf: WorkflowDto) => {
    if (!window.confirm(`Deseja realmente excluir o workflow "${wf.name}"?`)) return;
    try {
      await deleteWorkflow(wf.id);
      await loadWorkflows();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Erro ao excluir workflow.');
    }
  };

  const downloadWorkflowJson = (name: string, graph: StoredFlowGraph) => {
    const safeName = (name.trim() || 'workflow')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const payload = {
      format: 'run-qa-workflow',
      version: 1,
      name: name.trim() || 'Workflow',
      exportedAt: new Date().toISOString(),
      nodes: graph.nodes,
      edges: graph.edges,
      variables: graph.variables,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName || 'workflow'}.runqa.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setListError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const graphSource =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.graph
          ? JSON.stringify(parsed.graph)
          : text;
      const graph = parseWorkflowGraph(graphSource);

      if (graph.nodes.length === 0) {
        setListError('O arquivo selecionado não contém nós de workflow válidos.');
        return;
      }

      const importedName =
        typeof parsed?.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : file.name.replace(/\.runqa\.json$/i, '').replace(/\.json$/i, '');

      setCurrentWorkflowId(null);
      setWorkflowName(importedName);
      setNodes(graph.nodes);
      setEdges(graph.edges);
      setVariables(graph.variables);
      setSelectedNodeId(graph.nodes[0]?.id ?? null);
      setInspectorTab('node');
      setCapturedOutputs({});
      setExpandedVarIds({});
      setAddingVariable(false);
      setNodeStates({});
      setConsoleLog('');
      setLastExecution(null);
      setEditorError(null);
      setSaveSuccess(
        `Workflow "${importedName}" importado (${graph.nodes.length} nó(s)). Revise e clique em Salvar.`
      );
      setConsoleExpanded(false);
      setEditorOpen(true);
    } catch {
      setListError('Arquivo JSON inválido. Selecione um arquivo exportado do Run-QA.');
    }
  };

  const addNodeAt = (
    kind: NodeKind,
    x: number,
    y: number,
    connectFrom?: { sourceId: string; handle: EdgeSourceHandle; pos?: 'before' | 'after' }
  ) => {
    let effectiveConnectFrom = connectFrom;
    let resolvedTargetLoopId = '';

    if (kind === 'break') {
      if (effectiveConnectFrom) {
        const enclosing = getEnclosingLoopsForTarget(
          effectiveConnectFrom.sourceId,
          effectiveConnectFrom.handle,
          nodes,
          edges
        );
        if (enclosing.length === 0) {
          setEditorError('O nó Break só pode ser adicionado dentro de um bloco Loop.');
          return;
        }
        resolvedTargetLoopId = enclosing[0].id;
      } else {
        const selected = nodes.find((n) => n.id === selectedNodeId);
        if (selected && selected.kind === 'loop') {
          effectiveConnectFrom = { sourceId: selected.id, handle: 'loop_body' };
          resolvedTargetLoopId = selected.id;
        } else if (selected) {
          const enclosing = getEnclosingLoops(selected.id, nodes, edges);
          if (enclosing.length === 0) {
            setEditorError(
              'O nó Break só pode ser adicionado dentro de um bloco Loop. Selecione um Loop ou um passo dentro de um Loop.'
            );
            return;
          }
          effectiveConnectFrom = { sourceId: selected.id, handle: 'default' };
          resolvedTargetLoopId = enclosing[0].id;
        } else {
          setEditorError(
            'O nó Break só pode ser adicionado dentro de um bloco Loop. Selecione um Loop ou um passo dentro de um Loop.'
          );
          return;
        }
      }
    }

    const id = createId();
    const existingLoopCount = nodes.filter((n) => n.kind === 'loop').length;
    const firstTableVar = variables.find((v) => v.valueType === 'table' && v.name.trim())?.name.trim() ?? '';
    const newNode: FlowNodeData =
      kind === 'loop'
        ? {
            id,
            kind: 'loop',
            label: t('node.loop.title'),
            x,
            y,
            loopName: `Loop_${existingLoopCount + 1}`,
            loopMode: 'table',
            sourceVariableName: firstTableVar,
            itemVariableName: 'row',
            timesCount: 3,
          }
        : kind === 'break'
          ? {
              id,
              kind: 'break',
              label: t('node.break.title'),
              x,
              y,
              targetLoopId: resolvedTargetLoopId,
            }
          : kind === 'delay'
            ? {
                id,
                kind: 'delay',
                label: t('node.delay.title'),
                x,
                y,
                duration: 5,
                unit: 'seconds',
              }
            : kind === 'log'
        ? {
            id,
            kind: 'log',
            label: 'Log',
            x,
            y,
            logPath: '/tmp/run-qa-flow.log',
            logMode: 'append',
            message: '',
            selectedAgentId: agents[0]?.id ?? '',
          }
        : kind === 'http'
          ? {
              id,
              kind: 'http',
              label: 'Chamar API',
              x,
              y,
              method: 'GET',
              url: 'https://run-qa-agent.72-60-158-216.sslip.io/api/v1/public/health',
              headersJson: '{}',
              body: '',
              timeoutSeconds: 30,
              responseVariableName: '',
              statusVariableName: '',
            }
          : kind === 'file'
            ? {
                id,
                kind: 'file',
                label: 'Arquivo',
                x,
                y,
                selectedAgentId: agents[0]?.id ?? '',
                action: 'READ',
                path: '/tmp/exemplo.txt',
                destinationPath: '',
                content: '',
                overwrite: true,
                outputVariableName: '',
              }
            : kind === 'step'
              ? {
                  id,
                  kind: 'step',
                  label: t('node.step.title'),
                  x,
                  y,
                  description: '',
                }
            : kind === 'subflow'
              ? {
                  id,
                  kind: 'subflow',
                  label: t('node.subflow.title'),
                  x,
                  y,
                  targetWorkflowId: '',
                  inputValues: {},
                  outputMappings: {},
                }
            : kind === 'try_catch'
              ? {
                  id,
                  kind: 'try_catch',
                  label: t('node.try_catch.title'),
                  x,
                  y,
                  errorVariableName: '',
                  failedNodeVariableName: '',
                  failExecutionOnCatch: false,
                }
            : kind === 'assert'
              ? {
                  id,
                  kind: 'assert',
                  label: t('node.assert.title'),
                  x,
                  y,
                  combinator: 'AND',
                  stopOnFail: true,
                  failureMessage: '',
                  outputVariableName: '',
                  conditions: [
                    {
                      id: createId(),
                      conditionType: 'STRING_EQUALS',
                      leftValue: '{{VARIAVEL}}',
                      rightValue: 'OK',
                      selectedAgentId: agents[0]?.id ?? '',
                    },
                  ],
                }
            : kind === 'db'
              ? {
                  id,
                  kind: 'db',
                  label: t('node.db.title'),
                  x,
                  y,
                  connectionId: dbConnections[0]?.id ?? '',
                  query: 'SELECT 1 FROM DUAL',
                  timeoutSeconds: 30,
                  maxRows: 500,
                  outputVariableName: '',
                  rowCountVariableName: '',
                }
            : kind === 'tibco'
              ? {
                  id,
                  kind: 'tibco',
                  label: 'TIBCO Rendezvous',
                  x,
                  y,
                  selectedAgentId: agents[0]?.id ?? '',
                  templateId: tibcoTemplates[0]?.id ?? '',
                  csvSource: 'path',
                  csvPath: '',
                  csvContent: 'subject;mensagem\n',
                  daemon: '',
                  network: '',
                  service: '',
                  tibrvLibPath: '',
                  baseDate: '',
                  delayMs: 0,
                  fixPipeToSoh: true,
                  dryRun: false,
                  outputVariableName: '',
                }
            : kind === 'if'
              ? {
                  id,
                  kind: 'if',
                  label: 'IF (Condição)',
                  x,
                  y,
                  combinator: 'AND',
                  conditions: [
                    {
                      id: createId(),
                      conditionType: 'INT_EQUALS',
                      leftValue: '{{HTTP_STATUS}}',
                      rightValue: '200',
                      selectedAgentId: agents[0]?.id ?? '',
                    },
                  ],
                }
              : {
                  id,
                  kind: 'script',
                  label: 'Executar Script',
                  x,
                  y,
                  selectedAgentId: agents[0]?.id ?? '',
                  shell: 'auto',
                  script: 'echo "Executando via Run-QA Agent..."',
                  workingDirectory: '',
                  timeoutSeconds: 60,
                  outputVariableName: '',
                };

    setNodes((prev) => [...prev, newNode]);
    if (effectiveConnectFrom) {
      const cf = effectiveConnectFrom;
      setEdges((prev) => {
        if (cf.pos === 'before') {
          const redirected = prev.map((e) => (e.target === cf.sourceId ? { ...e, target: id } : e));
          return [...redirected, { id: createId(), source: id, target: cf.sourceId, sourceHandle: 'default' }];
        }

        if (cf.pos === 'after') {
          const handle = cf.handle ?? 'default';
          const rewired = prev.map((e) =>
            e.source === cf.sourceId && (e.sourceHandle ?? 'default') === handle
              ? { ...e, source: id, sourceHandle: 'default' as EdgeSourceHandle }
              : e
          );
          return [...rewired, { id: createId(), source: cf.sourceId, target: id, sourceHandle: handle }];
        }

        // Appending into a branch (e.g., + Passo em Sim / Loop / Step): follow existing chain to its tail
        const firstBranchEdge = prev.find(
          (e) => e.source === cf.sourceId && (e.sourceHandle ?? 'default') === cf.handle
        );
        if (!firstBranchEdge) {
          return [...prev, { id: createId(), source: cf.sourceId, target: id, sourceHandle: cf.handle }];
        }
        let tailId = firstBranchEdge.target;
        const visited = new Set<string>([cf.sourceId, tailId]);
        while (true) {
          const nextEdge = prev.find(
            (e) => e.source === tailId && (e.sourceHandle ?? 'default') === 'default' && !visited.has(e.target)
          );
          if (!nextEdge) break;
          tailId = nextEdge.target;
          visited.add(tailId);
        }
        return [...prev, { id: createId(), source: tailId, target: id, sourceHandle: 'default' }];
      });
    } else if (editorViewMode === 'list' && nodes.length > 0) {
      // In List mode, auto-connect to the currently selected non-branching node (or last non-branching leaf)
      const selected = nodes.find((n) => n.id === selectedNodeId);
      const hasOutgoing = (nid: string) => edges.some((e) => e.source === nid);
      const fallbackLeaf =
        selected && selected.kind !== 'if' && selected.kind !== 'try_catch' && !hasOutgoing(selected.id)
          ? selected
          : [...nodes]
              .reverse()
              .find((n) => n.kind !== 'if' && n.kind !== 'try_catch' && !hasOutgoing(n.id));
      if (fallbackLeaf) {
        setEdges((prev) => [
          ...prev,
          { id: createId(), source: fallbackLeaf.id, target: id, sourceHandle: 'default' },
        ]);
      }
    } else if (editorViewMode === 'flowchart' && nodes.length > 0) {
      const selected = nodes.find((n) => n.id === selectedNodeId);
      const hasOutgoing = (nid: string) => edges.some((e) => e.source === nid);
      const fallbackLeaf =
        selected && selected.kind !== 'if' && selected.kind !== 'try_catch' && !hasOutgoing(selected.id)
          ? selected
          : [...nodes]
              .reverse()
              .find((n) => n.kind !== 'if' && n.kind !== 'try_catch' && !hasOutgoing(n.id));
      if (fallbackLeaf) {
        setEdges((prev) => [
          ...prev,
          { id: createId(), source: fallbackLeaf.id, target: id, sourceHandle: 'default' },
        ]);
      }
    }
    setSelectedNodeId(id);
    setInspectorTab('node');
    setEditorError(null);
  };

  const moveListNodeTo = (draggedId: string, targetId: string, pos: 'before' | 'after') => {
    if (draggedId === targetId) return;
    const draggedNode = nodes.find((n) => n.id === draggedId);
    const targetNode = nodes.find((n) => n.id === targetId);
    if (!draggedNode || !targetNode) return;
    const isDescendant = (ancestorId: string, candidateId: string): boolean => {
      const seen = new Set<string>();
      const q = [ancestorId];
      while (q.length > 0) {
        const c = q.shift()!;
        if (seen.has(c)) continue;
        seen.add(c);
        for (const e of edges) {
          if (e.source === c) {
            if (e.target === candidateId) return true;
            if (!seen.has(e.target)) q.push(e.target);
          }
        }
      }
      return false;
    };
    if (isDescendant(draggedId, targetId)) return;

    // Break node can only live inside a Loop
    if (draggedNode.kind === 'break') {
      const targetLoops = getEnclosingLoops(targetId, nodes, edges);
      if (targetLoops.length === 0) {
        setEditorError('O nó Break não pode ser movido para fora de um bloco Loop.');
        return;
      }
    }

    setEdges((prev) => {
      const oldIncoming = prev.filter((e) => e.target === draggedId);
      const oldDefaultOutgoing = prev.filter(
        (e) => e.source === draggedId && (e.sourceHandle ?? 'default') === 'default'
      );
      let next = prev.filter(
        (e) =>
          e.target !== draggedId &&
          !(e.source === draggedId && (e.sourceHandle ?? 'default') === 'default')
      );

      if (oldIncoming.length === 1 && oldDefaultOutgoing.length === 1) {
        const inc = oldIncoming[0];
        const out = oldDefaultOutgoing[0];
        if (inc.source !== out.target) {
          next.push({
            id: createId(),
            source: inc.source,
            target: out.target,
            sourceHandle: inc.sourceHandle ?? 'default',
          });
        }
      }

      if (pos === 'before') {
        next = next.map((e) => (e.target === targetId ? { ...e, target: draggedId } : e));
        next.push({
          id: createId(),
          source: draggedId,
          target: targetId,
          sourceHandle: 'default',
        });
      } else {
        const handle: EdgeSourceHandle = 'default';
        next = next.map((e) =>
          e.source === targetId && (e.sourceHandle ?? 'default') === handle
            ? { ...e, source: draggedId, sourceHandle: 'default' }
            : e
        );
        next.push({
          id: createId(),
          source: targetId,
          target: draggedId,
          sourceHandle: handle,
        });
      }

      return next;
    });
  };

  const moveSequentialNode = (nodeId: string, direction: 'up' | 'down') => {
    const incoming = edges.filter((e) => e.target === nodeId);
    const outgoing = edges.filter((e) => e.source === nodeId);

    if (direction === 'up') {
      // Swap nodeId with its single linear predecessor
      if (incoming.length !== 1) return;
      const prevEdge = incoming[0];
      if ((prevEdge.sourceHandle ?? 'default') !== 'default') return;
      const prevId = prevEdge.source;
      const prevNode = nodes.find((n) => n.id === prevId);
      if (!prevNode || prevNode.kind === 'if' || prevNode.kind === 'try_catch') return;
      const prevOut = edges.filter((e) => e.source === prevId);
      if (prevOut.length !== 1) return;

      const curNode = nodes.find((n) => n.id === nodeId);
      if (!curNode || curNode.kind === 'if' || curNode.kind === 'try_catch') return;

      setEdges((prev) =>
        prev.map((e) => {
          if (e.id === prevEdge.id) {
            return { ...e, source: nodeId, target: prevId };
          }
          if (e.target === prevId) {
            return { ...e, target: nodeId };
          }
          if (e.source === nodeId) {
            return { ...e, source: prevId };
          }
          return e;
        })
      );
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id === nodeId) return { ...n, x: prevNode.x, y: prevNode.y };
          if (n.id === prevId) return { ...n, x: curNode.x, y: curNode.y };
          return n;
        })
      );
    } else {
      // Swap nodeId with its single linear successor
      if (outgoing.length !== 1) return;
      const nextEdge = outgoing[0];
      if ((nextEdge.sourceHandle ?? 'default') !== 'default') return;
      const nextId = nextEdge.target;
      const curNode = nodes.find((n) => n.id === nodeId);
      const nextNode = nodes.find((n) => n.id === nextId);
      if (
        !curNode ||
        !nextNode ||
        curNode.kind === 'if' ||
        curNode.kind === 'try_catch' ||
        nextNode.kind === 'if' ||
        nextNode.kind === 'try_catch'
      ) {
        return;
      }
      const nextIn = edges.filter((e) => e.target === nextId);
      if (nextIn.length !== 1) return;

      setEdges((prev) =>
        prev.map((e) => {
          if (e.id === nextEdge.id) {
            return { ...e, source: nextId, target: nodeId };
          }
          if (e.target === nodeId) {
            return { ...e, target: nextId };
          }
          if (e.source === nextId) {
            return { ...e, source: nodeId };
          }
          return e;
        })
      );
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id === nodeId) return { ...n, x: nextNode.x, y: nextNode.y };
          if (n.id === nextId) return { ...n, x: curNode.x, y: curNode.y };
          return n;
        })
      );
    }
  };

  const removeNode = (id: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setEdges((prev) => prev.filter((e) => e.source !== id && e.target !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);
  };

  const hasClipboardNode = (): boolean => {
    try {
      const raw = localStorage.getItem(NODE_CLIPBOARD_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return parsed?.format === 'run-qa-node-clipboard' && Array.isArray(parsed?.nodes) && parsed.nodes.length > 0;
    } catch {
      return false;
    }
  };

  const copyNodeToClipboard = (nodeId: string) => {
    const rootNode = nodes.find((n) => n.id === nodeId);
    if (!rootNode) return;

    const collectedIds = new Set<string>([rootNode.id]);
    const collectSubtree = (startIds: string[], excludeIds?: Set<string>) => {
      const q = [...startIds];
      while (q.length > 0) {
        const cur = q.shift()!;
        if (collectedIds.has(cur) || (excludeIds && excludeIds.has(cur))) continue;
        collectedIds.add(cur);
        for (const e of edges) {
          if (e.source === cur && !collectedIds.has(e.target) && !(excludeIds && excludeIds.has(e.target))) {
            q.push(e.target);
          }
        }
      }
    };

    if (rootNode.kind === 'if' || rootNode.kind === 'try_catch') {
      const branchStarts = edges
        .filter((e) => e.source === rootNode.id && (e.sourceHandle === 'true' || e.sourceHandle === 'false'))
        .map((e) => e.target);
      collectSubtree(branchStarts);
    } else if (rootNode.kind === 'loop') {
      const afterStarts = edges
        .filter((e) => e.source === rootNode.id && (e.sourceHandle ?? 'default') === 'default')
        .map((e) => e.target);
      const afterSet = new Set<string>();
      const aq = [...afterStarts];
      while (aq.length > 0) {
        const c = aq.shift()!;
        if (afterSet.has(c)) continue;
        afterSet.add(c);
        for (const e of edges) {
          if (e.source === c && !afterSet.has(e.target)) aq.push(e.target);
        }
      }
      const bodyStarts = edges
        .filter((e) => e.source === rootNode.id && (e.sourceHandle ?? 'default') === 'loop_body')
        .map((e) => e.target);
      collectSubtree(bodyStarts, afterSet);
    } else if (rootNode.kind === 'step') {
      const stepStarts = edges
        .filter((e) => e.source === rootNode.id && (e.sourceHandle ?? 'default') === 'default')
        .map((e) => e.target);
      collectSubtree(stepStarts);
    }

    const subNodes = nodes.filter((n) => collectedIds.has(n.id));
    const subEdges = edges.filter((e) => collectedIds.has(e.source) && collectedIds.has(e.target));
    const payload = {
      format: 'run-qa-node-clipboard',
      version: 1,
      rootId: rootNode.id,
      nodes: subNodes,
      edges: subEdges,
    };

    try {
      const serialized = JSON.stringify(payload);
      localStorage.setItem(NODE_CLIPBOARD_KEY, serialized);
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(serialized).catch(() => {});
      }
      setEditorError(null);
      setSaveSuccess(
        subNodes.length > 1
          ? `Bloco "${rootNode.label}" (${subNodes.length} nós) copiado! Use Ctrl+V neste ou em outro fluxo.`
          : `Nó "${rootNode.label}" copiado! Use Ctrl+V neste ou em outro fluxo.`
      );
    } catch {
      setEditorError('Não foi possível copiar o nó para a área de transferência.');
    }
  };

  const pasteNodeFromClipboard = (afterNodeId?: string) => {
    if (running) return;
    let parsed: {
      format?: string;
      rootId?: string;
      nodes?: FlowNodeData[];
      edges?: FlowEdge[];
    } | null = null;
    try {
      const raw = localStorage.getItem(NODE_CLIPBOARD_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (!parsed || parsed.format !== 'run-qa-node-clipboard' || !Array.isArray(parsed.nodes) || parsed.nodes.length === 0) {
      return;
    }

    const origNodes = parsed.nodes;
    const origEdges = Array.isArray(parsed.edges) ? parsed.edges : [];
    const origRoot = origNodes.find((n) => n.id === parsed!.rootId) ?? origNodes[0];

    const anchorId = afterNodeId ?? selectedNodeId ?? null;
    const anchorNode = anchorId ? nodes.find((n) => n.id === anchorId) ?? null : null;

    let attachSourceId: string | null = null;
    let attachHandle: EdgeSourceHandle = 'default';
    let breakTargetLoopId = '';

    if (origRoot.kind === 'break') {
      if (anchorNode && anchorNode.kind === 'loop') {
        attachSourceId = anchorNode.id;
        attachHandle = 'loop_body';
        breakTargetLoopId = anchorNode.id;
      } else if (anchorNode) {
        const enclosing = getEnclosingLoops(anchorNode.id, nodes, edges);
        if (enclosing.length === 0) {
          setEditorError('O nó Break só pode ser colado dentro de um bloco Loop. Selecione um Loop ou um passo dentro de um Loop.');
          return;
        }
        attachSourceId = anchorNode.id;
        attachHandle = 'default';
        breakTargetLoopId = enclosing[0].id;
      } else {
        setEditorError('O nó Break só pode ser colado dentro de um bloco Loop. Selecione um Loop ou um passo dentro de um Loop.');
        return;
      }
    } else if (anchorNode) {
      attachSourceId = anchorNode.id;
      attachHandle = anchorNode.kind === 'loop' ? 'default' : 'default';
    } else if (nodes.length > 0) {
      const hasOutgoing = (nid: string) => edges.some((e) => e.source === nid);
      const fallbackLeaf = [...nodes]
        .reverse()
        .find((n) => n.kind !== 'if' && n.kind !== 'try_catch' && !hasOutgoing(n.id));
      if (fallbackLeaf) {
        attachSourceId = fallbackLeaf.id;
        attachHandle = 'default';
      }
    }

    const idMap = new Map<string, string>();
    for (const n of origNodes) {
      idMap.set(n.id, createId());
    }

    const clonedNodes: FlowNodeData[] = origNodes.map((n) => {
      const newId = idMap.get(n.id)!;
      const cloned = JSON.parse(JSON.stringify(n)) as FlowNodeData;
      cloned.id = newId;
      cloned.x = (cloned.x || 120) + 40;
      cloned.y = (cloned.y || 140) + 40;
      if (cloned.kind === 'if' && Array.isArray(cloned.conditions)) {
        cloned.conditions = cloned.conditions.map((c) => ({ ...c, id: createId() }));
      }
      if (cloned.kind === 'assert' && Array.isArray(cloned.conditions)) {
        cloned.conditions = cloned.conditions.map((c) => ({ ...c, id: createId() }));
      }
      if (cloned.kind === 'break') {
        if (cloned.targetLoopId && idMap.has(cloned.targetLoopId)) {
          cloned.targetLoopId = idMap.get(cloned.targetLoopId)!;
        } else if (breakTargetLoopId) {
          cloned.targetLoopId = breakTargetLoopId;
        }
      }
      return cloned;
    });

    const clonedEdges: FlowEdge[] = origEdges
      .filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({
        id: createId(),
        source: idMap.get(e.source)!,
        target: idMap.get(e.target)!,
        sourceHandle: e.sourceHandle ?? 'default',
      }));

    const newRootId = idMap.get(origRoot.id)!;

    setNodes((prev) => [...prev, ...clonedNodes]);
    setEdges((prev) => {
      let next = [...prev];
      if (attachSourceId) {
        const canRewireDefault =
          attachHandle === 'default' &&
          anchorNode &&
          anchorNode.kind !== 'if' &&
          anchorNode.kind !== 'try_catch' &&
          anchorNode.kind !== 'step';
        if (canRewireDefault) {
          next = next.map((e) =>
            e.source === attachSourceId && (e.sourceHandle ?? 'default') === 'default'
              ? { ...e, source: newRootId, sourceHandle: 'default' as EdgeSourceHandle }
              : e
          );
        }
        next.push({
          id: createId(),
          source: attachSourceId,
          target: newRootId,
          sourceHandle: attachHandle,
        });
      }
      return [...next, ...clonedEdges];
    });

    setSelectedNodeId(newRootId);
    setInspectorTab('node');
    setEditorError(null);
    setSaveSuccess(
      clonedNodes.length > 1
        ? `Bloco "${origRoot.label}" (${clonedNodes.length} nós) colado com sucesso.`
        : `Nó "${origRoot.label}" colado com sucesso.`
    );
  };

  useEffect(() => {
    if (!editorOpen || sqlEditorNodeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'c' && selectedNodeId) {
        e.preventDefault();
        copyNodeToClipboard(selectedNodeId);
      } else if (key === 'v' && !running && hasClipboardNode()) {
        e.preventDefault();
        pasteNodeFromClipboard(selectedNodeId ?? undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const updateNode = (
    id: string,
    patch:
      | Partial<LogNodeData>
      | Partial<ScriptNodeData>
      | Partial<HttpNodeData>
      | Partial<FileNodeData>
      | Partial<IfNodeData>
      | Partial<TibcoNodeData>
      | Partial<DbNodeData>
      | Partial<AssertNodeData>
      | Partial<TryCatchNodeData>
      | Partial<SubflowNodeData>
      | Partial<StepNodeData>
      | Partial<LoopNodeData>
      | Partial<BreakNodeData>
      | Partial<DelayNodeData>
  ) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === id ? ({ ...n, ...patch } as FlowNodeData) : n))
    );
  };

  const openAddVariableForm = (defaultScope: VariableScope = 'internal') => {
    const nextNum = variables.length + 1;
    setNewVarName(`VAR_${nextNum}`);
    setNewVarScope(defaultScope);
    setNewVarType('string');
    setNewVarDefault('');
    setNewVarDesc('');
    setAddingVariable(true);
    setInspectorTab('variables');
    setCollapsedVarScopes((prev) => ({ ...prev, [defaultScope]: false }));
  };

  const confirmAddVariable = () => {
    const cleanName = newVarName.replace(/[^A-Za-z0-9_]/g, '').trim();
    if (!cleanName) {
      setEditorError('Informe um nome válido para a variável (apenas letras, números e _).');
      return;
    }
    if (variables.some((v) => v.name.toLowerCase() === cleanName.toLowerCase())) {
      setEditorError(`Já existe uma variável com o nome "${cleanName}".`);
      return;
    }
    setEditorError(null);
    const id = createId();
    setVariables((prev) => [
      ...prev,
      {
        id,
        name: cleanName,
        scope: newVarScope,
        valueType: newVarType,
        defaultValue: newVarDefault,
        description: newVarDesc,
      },
    ]);
    // Starts collapsed (retrátil) showing only the name
    setExpandedVarIds((prev) => ({ ...prev, [id]: false }));
    setAddingVariable(false);
  };

  const toggleVariableExpanded = (id: string) => {
    setExpandedVarIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateVariable = (id: string, patch: Partial<FlowVariable>) => {
    setVariables((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  };

  const removeVariable = (id: string) => {
    setVariables((prev) => prev.filter((v) => v.id !== id));
    setExpandedVarIds((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  // Palette Drag & Drop onto List/Flow
  const handlePaletteDragStart = (e: DragEvent<HTMLDivElement>, kind: NodeKind) => {
    e.dataTransfer.setData(DND_MIME, kind);
    e.dataTransfer.setData('text/plain', kind);
    e.dataTransfer.effectAllowed = 'copy';
  };

  // Save workflow to backend
  const handleSaveWorkflow = async () => {
    setEditorError(null);
    setSaveSuccess(null);
    const trimmedName = workflowName.trim();
    if (!trimmedName) {
      setEditorError('Informe o nome do workflow na barra superior antes de salvar.');
      return;
    }
    if (nodes.length === 0) {
      setEditorError('Arraste pelo menos um nó para o canvas antes de salvar.');
      return;
    }

    setSavingWorkflow(true);
    try {
      const nodesJson = JSON.stringify({ nodes, edges, variables });
      const saved = currentWorkflowId
        ? await updateWorkflow({ id: currentWorkflowId, name: trimmedName, nodesJson })
        : await createWorkflow({ name: trimmedName, nodesJson, active: true });

      setCurrentWorkflowId(saved.id);
      setWorkflowName(saved.name);
      setSaveSuccess(
        currentWorkflowId
          ? `Workflow "${saved.name}" atualizado com sucesso.`
          : `Workflow "${saved.name}" salvo com sucesso.`
      );
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Erro ao salvar workflow.');
    } finally {
      setSavingWorkflow(false);
    }
  };

  // Execute workflow following manual edges
  const pollUntilTerminal = async (
    baseUrl: string,
    executionId: string,
    prefixOutput: string
  ): Promise<AgentScriptStatusDto> => {
    while (true) {
      const status = await getAgentScriptStatus(baseUrl, executionId);
      setLastExecution(status);
      setConsoleLog(
        prefixOutput + (status.combinedOutput || 'Aguardando saída do processo Linux...')
      );

      if (
        status.status === 'SUCCEEDED' ||
        status.status === 'FAILED' ||
        status.status === 'TIMED_OUT' ||
        status.status === 'CANCELLED'
      ) {
        return status;
      }

      await new Promise((resolve) => window.setTimeout(resolve, 750));
    }
  };

  const validateFlowBeforeRun = (): boolean => {
    setEditorError(null);
    setSaveSuccess(null);

    if (nodes.length === 0) {
      setEditorError('Arraste nós para o workflow antes de executar.');
      return false;
    }

    const hasRunnableWork = nodes.some(
      (n) =>
        !n.disabled &&
        (n.kind === 'script' ||
          n.kind === 'http' ||
          n.kind === 'file' ||
          n.kind === 'if' ||
          n.kind === 'tibco' ||
          n.kind === 'db' ||
          n.kind === 'assert' ||
          n.kind === 'try_catch' ||
          n.kind === 'subflow' ||
          n.kind === 'step' ||
          (n.kind === 'log' && Boolean(n.message?.trim())))
    );
    if (!hasRunnableWork) {
      setEditorError(
        'Adicione um nó executável ("Executar Script", "Chamar API", "Arquivo", "IF" ou "Log" com mensagem).'
      );
      return false;
    }

    for (const node of nodes) {
      if (node.disabled) continue;
      if (node.kind === 'log' && !node.logPath.trim()) {
        setSelectedNodeId(node.id);
        setEditorError('Informe o caminho do arquivo de log no nó "Log".');
        return false;
      }
      if (node.kind === 'http' && !node.url.trim()) {
        setSelectedNodeId(node.id);
        setEditorError('Informe a URL da API no nó "Chamar API".');
        return false;
      }
      if (node.kind === 'if') {
        const rules = getIfConditions(node);
        for (const rule of rules) {
          if (isFileCondition(rule.conditionType) && !rule.leftValue.trim()) {
            setSelectedNodeId(node.id);
            setEditorError('Informe o caminho do arquivo/pasta na condição de arquivo do nó "IF".');
            return false;
          }
        }
      }
      if (node.kind === 'subflow') {
        const target = savedWorkflows.find((w) => w.id === node.targetWorkflowId);
        if (!target) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione um fluxo salvo no nó "Chamar Fluxo".');
          return false;
        }
      }
      if (node.kind === 'assert') {
        const rules = node.conditions && node.conditions.length > 0 ? node.conditions : [];
        if (rules.length === 0) {
          setSelectedNodeId(node.id);
          setEditorError('Adicione pelo menos uma asserção no nó "Assert".');
          return false;
        }
        for (const rule of rules) {
          if (isFileCondition(rule.conditionType) && !rule.leftValue.trim()) {
            setSelectedNodeId(node.id);
            setEditorError('Informe o caminho do arquivo/pasta na validação de arquivo do nó "Assert".');
            return false;
          }
        }
      }
      if (node.kind === 'db') {
        const conn = dbConnections.find((c) => c.id === node.connectionId);
        if (!conn) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione uma conexão ativa no nó "Banco de Dados (SQL)" (cadastre no menu Bancos de Dados).');
          return false;
        }
        if (!node.query.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe a query SQL no nó "Banco de Dados (SQL)".');
          return false;
        }
      }
      if (node.kind === 'tibco') {
        const agent = agents.find((a) => a.id === node.selectedAgentId);
        if (!agent) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione uma API Agente ativa no nó "TIBCO Rendezvous".');
          return false;
        }
        const tpl = tibcoTemplates.find((t) => t.id === node.templateId);
        if (!tpl) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione um Template TIBCO salvo no nó "TIBCO Rendezvous" (cadastre no menu Templates TIBCO).');
          return false;
        }
        if (node.csvSource === 'path' && !node.csvPath.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe o caminho do arquivo CSV de massa no nó "TIBCO Rendezvous".');
          return false;
        }
        if (node.csvSource === 'content' && !node.csvContent.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe ou carregue o conteúdo CSV de massa no nó "TIBCO Rendezvous".');
          return false;
        }
      }
      if (node.kind === 'file') {
        const agent = agents.find((a) => a.id === node.selectedAgentId);
        if (!agent) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione uma API Agente ativa no nó "Arquivo".');
          return false;
        }
        if (!node.path.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe o caminho do arquivo/pasta no nó "Arquivo".');
          return false;
        }
        if ((node.action === 'COPY' || node.action === 'MOVE') && !node.destinationPath?.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe o caminho de destino para copiar/mover no nó "Arquivo".');
          return false;
        }
      }
      if (node.kind === 'script') {
        const agent = agents.find((a) => a.id === node.selectedAgentId);
        if (!agent) {
          setSelectedNodeId(node.id);
          setEditorError('Selecione uma API Agente ativa no nó "Executar Script".');
          return false;
        }
        if (!node.script.trim()) {
          setSelectedNodeId(node.id);
          setEditorError('Informe o script no nó "Executar Script".');
          return false;
        }
      }
    }

    return true;
  };

  const handleRunFlow = async () => {
    if (!validateFlowBeforeRun()) return;

    const inputVars = variables.filter((v) => v.scope === 'input' && v.name.trim());
    if (inputVars.length > 0) {
      const defaults: Record<string, string> = {};
      for (const v of inputVars) {
        defaults[v.name.trim()] = v.defaultValue;
      }
      setRunInputValues(defaults);
      setRunInputModalOpen(true);
      return;
    }

    await executeFlowWithInputs({});
  };

  const handleConfirmRunInputs = async (e: FormEvent) => {
    e.preventDefault();
    const overrides = { ...runInputValues };
    setRunInputModalOpen(false);
    await executeFlowWithInputs(overrides);
  };

  const executeFlowWithInputs = async (rootInputOverrides: Record<string, string>) => {
    setEditorError(null);
    setSaveSuccess(null);

    cancelRequestedRef.current = false;
    activeRunRef.current = null;
    const dbSessionKey = createId();
    activeDbSessionKeyRef.current = dbSessionKey;
    let usedDbSession = false;
    setRunning(true);
    setConsoleExpanded(true);
    setNodeStates({});
    setLastExecution(null);

    let accumulatedOutput = '';
    const runStartedAt = Date.now();
    let auditExecutionId: string | null = null;
    let finalAuditStatus: WorkflowExecutionStatus = 'SUCCEEDED';
    let finalAuditError: string | null = null;

    try {
      const startedRecord = await startWorkflowExecution({
        workflowId: currentWorkflowId,
        workflowName: workflowName.trim() || 'Workflow sem nome',
      });
      auditExecutionId = startedRecord.id;
    } catch {
      // Non-blocking if audit endpoint is unreachable
    }

    const _setNodeStatesOuter = setNodeStates;
    const _setCapturedOutputsOuter = setCapturedOutputs;

    const executeGraph = async (
      graphNodes: FlowNodeData[],
      graphEdges: FlowEdge[],
      graphVars: FlowVariable[],
      inputOverrides: Record<string, string>,
      depth: number,
      isRoot: boolean,
      sharedRuntimeVars?: Record<string, string>
    ): Promise<{ ok: boolean; error?: string; outputs: Record<string, string>; breakLoopId?: string }> => {
      const nodes = graphNodes;
      const edges = graphEdges;
      const variables = graphVars;
      const setNodeStates: typeof _setNodeStatesOuter = isRoot ? _setNodeStatesOuter : () => {};
      const setCapturedOutputs: typeof _setCapturedOutputsOuter = isRoot ? _setCapturedOutputsOuter : () => {};

      const ordered = topologicalOrder(nodes, edges);
      const incomingLogByNode = new Map<string, { logPath: string; logMode: LogMode }>();
      const hasBranchingNode = nodes.some(
        (n) => n.kind === 'if' || n.kind === 'try_catch' || n.kind === 'loop'
      );
      const incomingCount = new Map<string, number>();
      for (const n of nodes) incomingCount.set(n.id, 0);
      for (const e of edges) {
        if (incomingCount.has(e.target)) {
          incomingCount.set(e.target, (incomingCount.get(e.target) ?? 0) + 1);
        }
      }
      const activeNodeIds = new Set<string>(
        hasBranchingNode
          ? nodes.filter((n) => (incomingCount.get(n.id) ?? 0) === 0).map((n) => n.id)
          : nodes.map((n) => n.id)
      );
      const activateOutgoing = (sourceId: string, handleFilter?: EdgeSourceHandle) => {
        for (const e of edges) {
          if (e.source !== sourceId) continue;
          if (handleFilter && (e.sourceHandle ?? 'default') !== handleFilter) continue;
          activeNodeIds.add(e.target);
        }
      };

      const collectReachable = (startIds: string[]): Set<string> => {
        const seen = new Set<string>();
        const queue = [...startIds];
        while (queue.length > 0) {
          const cur = queue.shift()!;
          if (seen.has(cur)) continue;
          seen.add(cur);
          for (const e of edges) {
            if (e.source === cur && !seen.has(e.target)) {
              queue.push(e.target);
            }
          }
        }
        return seen;
      };

      const tryOwnerByNode = new Map<string, TryCatchNodeData>();

      // Prepare runtime variables (Internal + Input defaults/overrides + Output fallbacks)
      const runtimeVars: Record<string, string> = sharedRuntimeVars ?? {};
      const writableVarNames = new Set<string>();
      const initialCaptured: Record<string, string> = {};
      for (const v of variables) {
        const cleanName = v.name.trim();
        if (!cleanName) continue;
        if (!sharedRuntimeVars) {
          if (v.scope === 'input') {
            runtimeVars[cleanName] = Object.prototype.hasOwnProperty.call(inputOverrides, cleanName)
              ? inputOverrides[cleanName]
              : v.defaultValue;
          } else if (v.scope === 'internal') {
            runtimeVars[cleanName] = v.defaultValue;
          }
        }
        if (v.scope === 'internal' || v.scope === 'output') {
          writableVarNames.add(cleanName);
          if (!sharedRuntimeVars && v.defaultValue) {
            initialCaptured[cleanName] = v.defaultValue;
          }
        }
      }
      if (isRoot && !sharedRuntimeVars) {
        setCapturedOutputs(initialCaptured);
      }

      if (!sharedRuntimeVars && Object.keys(runtimeVars).length > 0) {
        const prefix = isRoot ? '[Variáveis Iniciais]' : `[Subfluxo Nível ${depth} • Variáveis]`;
        accumulatedOutput += `${prefix} ${Object.entries(runtimeVars)
          .map(([k, val]) => `${k}=${val.length > 80 ? `${val.slice(0, 80)}...` : val}`)
          .join(', ')}\n`;
        setConsoleLog(accumulatedOutput);
      }

      let graphFailedError: string | null = null;

      const handleNodeFailure = (failedNode: FlowNodeData, errMsg: string): boolean => {
        setNodeStates((prev) => ({ ...prev, [failedNode.id]: 'failed' }));
        const ownerTry = tryOwnerByNode.get(failedNode.id);
        if (ownerTry) {
          accumulatedOutput += `\n[Try / Catch • ${ownerTry.label}] Erro capturado em "${failedNode.label}": ${errMsg}\n→ Desviando execução para o ramo Catch...\n`;
          const updatedErrVars: Record<string, string> = {};
          const errVar = ownerTry.errorVariableName?.trim();
          if (errVar) {
            updatedErrVars[errVar] = errMsg;
          }
          const nodeVar = ownerTry.failedNodeVariableName?.trim();
          if (nodeVar) {
            updatedErrVars[nodeVar] = failedNode.label;
          }
          if (Object.keys(updatedErrVars).length > 0) {
            Object.assign(runtimeVars, updatedErrVars);
            setCapturedOutputs((prev) => ({ ...prev, ...updatedErrVars }));
            accumulatedOutput += `[Variáveis de Erro] ${Object.entries(updatedErrVars)
              .map(([k, val]) => `${k}=${val.length > 100 ? `${val.slice(0, 100)}...` : val}`)
              .join(', ')}\n`;
          }
          for (const [nid, owner] of tryOwnerByNode.entries()) {
            if (owner.id === ownerTry.id) {
              activeNodeIds.delete(nid);
            }
          }
          if (ownerTry.failExecutionOnCatch) {
            graphFailedError = errMsg;
            if (isRoot) {
              finalAuditStatus = 'FAILED';
              finalAuditError = errMsg;
            }
          }
          activateOutgoing(ownerTry.id, 'false');
          setConsoleLog(accumulatedOutput);
          return true;
        }

        graphFailedError = errMsg;
        if (isRoot) {
          finalAuditStatus = 'FAILED';
          finalAuditError = errMsg;
          setEditorError(errMsg);
        }
        accumulatedOutput += `\n[ERRO • ${failedNode.label}] ${errMsg}\n`;
        setConsoleLog(accumulatedOutput);
        return false;
      };

      const visitedNodes = new Set<string>();
      while (true) {
        if (cancelRequestedRef.current) {
          if (isRoot) finalAuditStatus = 'CANCELLED';
          return { ok: false, error: 'Execução cancelada.', outputs: runtimeVars };
        }

        const node = ordered.find((n) => activeNodeIds.has(n.id) && !visitedNodes.has(n.id));
        if (!node) {
          break;
        }
        visitedNodes.add(node.id);

        if (node.disabled) {
          accumulatedOutput += `\n[Comentado • ${node.label}] Nó desativado — pulando e seguindo para o próximo nó.\n`;
          setConsoleLog(accumulatedOutput);
          activateOutgoing(node.id);
          continue;
        }

        setNodeStates((prev) => ({ ...prev, [node.id]: 'running' }));

        try {
        if (node.kind === 'step') {
          accumulatedOutput += `\n--- [Step] ${node.label} ---\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'delay') {
          const unit = node.unit === 'milliseconds' ? 'milliseconds' : 'seconds';
          const dur = Math.max(0, Number(node.duration) || 0);
          const totalMs = unit === 'seconds' ? Math.round(dur * 1000) : Math.round(dur);
          accumulatedOutput += `\n[Delay • ${node.label}] Aguardando ${dur} ${
            unit === 'seconds' ? 'segundo(s)' : 'ms'
          }...\n`;
          setConsoleLog(accumulatedOutput);

          const started = Date.now();
          while (Date.now() - started < totalMs) {
            if (cancelRequestedRef.current) {
              if (isRoot) finalAuditStatus = 'CANCELLED';
              return { ok: false, error: 'Execução cancelada durante Delay.', outputs: runtimeVars };
            }
            const remaining = totalMs - (Date.now() - started);
            await new Promise((r) => setTimeout(r, Math.min(200, Math.max(10, remaining))));
          }

          accumulatedOutput += `→ Espera concluída (${totalMs}ms).\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'break') {
          const targetLoop = nodes.find((n) => n.id === node.targetLoopId && n.kind === 'loop') as
            | LoopNodeData
            | undefined;
          accumulatedOutput += `\n[Break • ${node.label}] Interrompendo loop${
            targetLoop ? ` "${targetLoop.loopName || targetLoop.label}"` : ' atual'
          }...\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          return {
            ok: true,
            outputs: runtimeVars,
            breakLoopId: node.targetLoopId || '__INNERMOST__',
          };
        }

        if (node.kind === 'loop') {
          const loopLabel = node.loopName?.trim() || node.label;
          const bodyStarts = edges
            .filter((e) => e.source === node.id && (e.sourceHandle ?? 'default') === 'loop_body')
            .map((e) => e.target);
          const afterStarts = edges
            .filter((e) => e.source === node.id && (e.sourceHandle ?? 'default') === 'default')
            .map((e) => e.target);
          const afterScope = collectReachable(afterStarts);
          const rawBodyScope = collectReachable(bodyStarts);
          const bodyNodeIds = new Set<string>();
          for (const nid of rawBodyScope) {
            if (!afterScope.has(nid) && nid !== node.id) {
              bodyNodeIds.add(nid);
              visitedNodes.add(nid);
            }
          }

          const bodyNodes = nodes.filter((n) => bodyNodeIds.has(n.id));
          const bodyEdges = edges.filter((e) => bodyNodeIds.has(e.source) && bodyNodeIds.has(e.target));
          const itemVar = (node.itemVariableName || 'row').trim() || 'row';

          let iterations: Array<Record<string, string>> = [];
          if (node.loopMode === 'table') {
            const raw = runtimeVars[node.sourceVariableName?.trim() || ''] ?? '';
            const tbl = parseTableData(raw);
            iterations = tbl.rows.map((rowObj, idx) => {
              const map: Record<string, string> = {
                [itemVar]: JSON.stringify(rowObj),
                [`${itemVar}_index`]: String(idx),
                [`${itemVar}_number`]: String(idx + 1),
              };
              for (const [col, val] of Object.entries(rowObj)) {
                map[`${itemVar}.${col}`] = val;
              }
              return map;
            });
          } else if (node.loopMode === 'list') {
            const raw = runtimeVars[node.sourceVariableName?.trim() || ''] ?? '';
            const listItems = parseListItems(raw);
            iterations = listItems.map((val, idx) => ({
              [itemVar]: val,
              [`${itemVar}_index`]: String(idx),
              [`${itemVar}_number`]: String(idx + 1),
            }));
          } else if (node.loopMode === 'dictionary') {
            const raw = runtimeVars[node.sourceVariableName?.trim() || ''] ?? '';
            const dict = parseDictionaryData(raw);
            iterations = Object.entries(dict).map(([k, v], idx) => ({
              [itemVar]: JSON.stringify({ key: k, value: v }),
              [`${itemVar}.key`]: k,
              [`${itemVar}.value`]: v,
              [`${itemVar}_index`]: String(idx),
              [`${itemVar}_number`]: String(idx + 1),
            }));
          } else {
            const total = Math.max(0, Math.min(10000, Number(node.timesCount) || 0));
            iterations = Array.from({ length: total }, (_, idx) => ({
              [itemVar]: String(idx + 1),
              [`${itemVar}_index`]: String(idx),
              [`${itemVar}_number`]: String(idx + 1),
            }));
          }

          accumulatedOutput += `\n=== [Loop • ${loopLabel}] Iniciando (${iterations.length} iteração(ões), modo=${node.loopMode}) ===\n`;
          setConsoleLog(accumulatedOutput);

          let outerBreakId: string | undefined;
          for (let idx = 0; idx < iterations.length; idx++) {
            if (cancelRequestedRef.current) {
              if (isRoot) finalAuditStatus = 'CANCELLED';
              return { ok: false, error: 'Execução cancelada.', outputs: runtimeVars };
            }
            Object.assign(runtimeVars, iterations[idx]);
            accumulatedOutput += `→ [Loop • ${loopLabel}] Iteração ${idx + 1}/${iterations.length}\n`;
            setConsoleLog(accumulatedOutput);

            if (bodyNodes.length > 0) {
              const bodyRes = await executeGraph(
                bodyNodes,
                bodyEdges,
                variables,
                {},
                depth,
                isRoot,
                runtimeVars
              );
              if (!bodyRes.ok) {
                throw new Error(bodyRes.error || `Erro na iteração ${idx + 1} do Loop "${loopLabel}".`);
              }
              if (bodyRes.breakLoopId) {
                if (bodyRes.breakLoopId === '__INNERMOST__' || bodyRes.breakLoopId === node.id) {
                  accumulatedOutput += `=== [Loop • ${loopLabel}] Interrompido via Break na iteração ${idx + 1} ===\n`;
                  setConsoleLog(accumulatedOutput);
                  break;
                } else {
                  outerBreakId = bodyRes.breakLoopId;
                  break;
                }
              }
            }
          }

          if (outerBreakId) {
            setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
            return { ok: true, outputs: runtimeVars, breakLoopId: outerBreakId };
          }

          accumulatedOutput += `=== [Loop • ${loopLabel}] Concluído ===\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id, 'default');
          continue;
        }

        if (node.kind === 'subflow') {
          if (depth >= 10) {
            throw new Error('Limite máximo de aninhamento de subfluxos (10) atingido.');
          }
          const targetWf = savedWorkflows.find((w) => w.id === node.targetWorkflowId);
          if (!targetWf) {
            throw new Error(`Fluxo alvo não encontrado (id=${node.targetWorkflowId}).`);
          }
          const subGraph = parseWorkflowGraph(targetWf.nodesJson);
          const resolvedInputs: Record<string, string> = {};
          const subInputVars = subGraph.variables.filter((v) => v.scope === 'input' && v.name.trim());
          for (const iv of subInputVars) {
            const vName = iv.name.trim();
            const rawPassed = node.inputValues?.[vName];
            resolvedInputs[vName] =
              rawPassed !== undefined && rawPassed !== ''
                ? substituteVariables(rawPassed, runtimeVars)
                : iv.defaultValue;
          }

          accumulatedOutput += `\n===== [Subfluxo • ${node.label}] Iniciando "${targetWf.name}" =====\n`;
          setConsoleLog(accumulatedOutput);

          const subRes = await executeGraph(
            subGraph.nodes,
            subGraph.edges,
            subGraph.variables,
            resolvedInputs,
            depth + 1,
            false
          );

          accumulatedOutput += `===== [Subfluxo • ${node.label}] Fim de "${targetWf.name}" (${subRes.ok ? 'OK' : 'FALHOU'}) =====\n`;

          if (!subRes.ok) {
            throw new Error(subRes.error || `Subfluxo "${targetWf.name}" falhou.`);
          }

          const mappedOut: Record<string, string> = {};
          if (node.outputMappings) {
            for (const [childOutName, parentVarName] of Object.entries(node.outputMappings)) {
              const cleanParent = parentVarName?.trim();
              if (cleanParent && Object.prototype.hasOwnProperty.call(subRes.outputs, childOutName)) {
                mappedOut[cleanParent] = subRes.outputs[childOutName];
              }
            }
          }
          if (Object.keys(mappedOut).length > 0) {
            Object.assign(runtimeVars, mappedOut);
            setCapturedOutputs((prev) => ({ ...prev, ...mappedOut }));
            accumulatedOutput += `[Outputs do Subfluxo] ${Object.entries(mappedOut)
              .map(([k, val]) => `${k}=${val.length > 80 ? `${val.slice(0, 80)}...` : val}`)
              .join(', ')}\n`;
          }

          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'try_catch') {
          const tryStarts = edges
            .filter((e) => e.source === node.id && (e.sourceHandle ?? 'default') === 'true')
            .map((e) => e.target);
          const catchStarts = edges
            .filter((e) => e.source === node.id && (e.sourceHandle ?? 'default') === 'false')
            .map((e) => e.target);
          const catchScope = collectReachable(catchStarts);
          const tryScope = collectReachable(tryStarts);
          for (const nid of tryScope) {
            if (!catchScope.has(nid)) {
              tryOwnerByNode.set(nid, node);
            }
          }
          accumulatedOutput += `\n[Try / Catch • ${node.label}] Iniciando bloco Try (${tryStarts.length} saída(s) Try, ${catchStarts.length} saída(s) Catch)...\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id, 'true');
          continue;
        }

        if (node.kind === 'assert') {
          const rules = node.conditions && node.conditions.length > 0 ? node.conditions : [];
          const combinator: IfCombinator = node.combinator ?? 'AND';
          const results: boolean[] = [];
          let failedAgentLookup = false;

          accumulatedOutput += `\n[Assert • ${node.label}] Validando ${rules.length} asserção(ões) (${combinator}):\n`;

          for (let rIdx = 0; rIdx < rules.length; rIdx++) {
            const rule = rules[rIdx];
            const cond = rule.conditionType;
            let ruleResult = false;

            if (isFileCondition(cond)) {
              const assertAgent =
                agents.find((a) => a.id === rule.selectedAgentId) ??
                agents.find((a) =>
                  nodes.some(
                    (other) =>
                      (other.kind === 'script' || other.kind === 'file' || other.kind === 'tibco') &&
                      other.selectedAgentId === a.id
                  )
                ) ??
                agents[0];

              if (!assertAgent) {
                setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
                finalAuditStatus = 'FAILED';
                finalAuditError = 'Nenhuma API Agente ativa disponível para validar existência do arquivo no nó Assert.';
                setEditorError(finalAuditError);
                failedAgentLookup = true;
                break;
              }

              const targetPath = resolveIfValue(rule.leftValue, runtimeVars).trim();
              const fileRes = await executeAgentFileAction(resolveAgentBaseUrl(assertAgent), {
                action: 'EXISTS',
                path: targetPath,
              });
              const exists = Boolean(fileRes.exists);
              ruleResult = cond === 'FILE_EXISTS' ? exists : !exists;
              accumulatedOutput += `  #${rIdx + 1} ${IF_CONDITION_LABELS[cond]} ("${targetPath}") → ${
                ruleResult ? 'PASS' : 'FAIL'
              }\n`;
            } else {
              const left = resolveIfValue(rule.leftValue, runtimeVars);
              const right = resolveIfValue(rule.rightValue, runtimeVars);
              const leftNum = Number(left.trim());
              const rightNum = Number(right.trim());
              const listLen = parseListLength(left);

              switch (cond) {
                case 'STRING_EQUALS':
                  ruleResult = left === right;
                  break;
                case 'STRING_NOT_EQUALS':
                  ruleResult = left !== right;
                  break;
                case 'STRING_CONTAINS':
                  ruleResult = left.includes(right);
                  break;
                case 'STRING_NOT_CONTAINS':
                  ruleResult = !left.includes(right);
                  break;
                case 'STRING_STARTS_WITH':
                  ruleResult = left.startsWith(right);
                  break;
                case 'STRING_ENDS_WITH':
                  ruleResult = left.endsWith(right);
                  break;
                case 'IS_EMPTY':
                  ruleResult = left.trim().length === 0;
                  break;
                case 'IS_NOT_EMPTY':
                  ruleResult = left.trim().length > 0;
                  break;
                case 'INT_EQUALS':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum === rightNum;
                  break;
                case 'INT_NOT_EQUALS':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum !== rightNum;
                  break;
                case 'INT_GREATER_THAN':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum > rightNum;
                  break;
                case 'INT_GREATER_OR_EQUAL':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum >= rightNum;
                  break;
                case 'INT_LESS_THAN':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum < rightNum;
                  break;
                case 'INT_LESS_OR_EQUAL':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum <= rightNum;
                  break;
                case 'LIST_LEN_EQUALS':
                  ruleResult = !Number.isNaN(rightNum) && listLen === rightNum;
                  break;
                case 'LIST_LEN_GREATER_THAN':
                  ruleResult = !Number.isNaN(rightNum) && listLen > rightNum;
                  break;
                case 'LIST_LEN_LESS_THAN':
                  ruleResult = !Number.isNaN(rightNum) && listLen < rightNum;
                  break;
                case 'LIST_IS_EMPTY':
                  ruleResult = listLen === 0;
                  break;
                case 'LIST_IS_NOT_EMPTY':
                  ruleResult = listLen > 0;
                  break;
              }

              accumulatedOutput += isUnaryCondition(cond)
                ? `  #${rIdx + 1} "${left}" ${IF_CONDITION_LABELS[cond]} → ${ruleResult ? 'PASS' : 'FAIL'}\n`
                : `  #${rIdx + 1} Atual="${left}" ${IF_CONDITION_LABELS[cond]} Esperado="${right}" → ${
                    ruleResult ? 'PASS' : 'FAIL'
                  }\n`;
            }

            results.push(ruleResult);
          }

          if (failedAgentLookup) {
            break;
          }

          const passed = combinator === 'OR' ? results.some(Boolean) : results.every(Boolean);

          const outVar = node.outputVariableName?.trim();
          if (outVar) {
            const val = passed ? 'PASS' : 'FAIL';
            runtimeVars[outVar] = val;
            setCapturedOutputs((prev) => ({ ...prev, [outVar]: val }));
            accumulatedOutput += `[Variável Atualizada] ${outVar}=${val}\n`;
          }

          if (passed) {
            accumulatedOutput += `→ [ASSERT PASS] Todas as validações passaram.\n`;
            setConsoleLog(accumulatedOutput);
            setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
            activateOutgoing(node.id);
            continue;
          } else {
            const customMsg = node.failureMessage?.trim()
              ? substituteVariables(node.failureMessage.trim(), runtimeVars)
              : `Asserção falhou no nó "${node.label}".`;

            if (node.stopOnFail !== false) {
              accumulatedOutput += `→ [ASSERT FAILED] ${customMsg}\n`;
              setConsoleLog(accumulatedOutput);
              const caught = handleNodeFailure(node, customMsg);
              if (caught) continue;
              break;
            } else {
              accumulatedOutput += `→ [ASSERT SOFT FAIL] ${customMsg} (continuando fluxo)\n`;
              setConsoleLog(accumulatedOutput);
              setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
              activateOutgoing(node.id);
              continue;
            }
          }
        }

        if (node.kind === 'if') {
          const rules = getIfConditions(node);
          const combinator: IfCombinator = node.combinator ?? 'AND';
          const results: boolean[] = [];
          let failedAgentLookup = false;

          accumulatedOutput += `\n[IF • ${node.label}] Avaliando ${rules.length} condição(ões) (${combinator}):\n`;

          for (let rIdx = 0; rIdx < rules.length; rIdx++) {
            const rule = rules[rIdx];
            const cond = rule.conditionType;
            let ruleResult = false;

            if (isFileCondition(cond)) {
              const ifAgent =
                agents.find((a) => a.id === rule.selectedAgentId) ??
                agents.find((a) =>
                  nodes.some(
                    (other) =>
                      (other.kind === 'script' || other.kind === 'file') &&
                      other.selectedAgentId === a.id
                  )
                ) ??
                agents[0];

              if (!ifAgent) {
                setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
                finalAuditStatus = 'FAILED';
                finalAuditError = 'Nenhuma API Agente ativa disponível para verificar existência do arquivo.';
                setEditorError(finalAuditError);
                failedAgentLookup = true;
                break;
              }

              const targetPath = resolveIfValue(rule.leftValue, runtimeVars).trim();
              const fileRes = await executeAgentFileAction(resolveAgentBaseUrl(ifAgent), {
                action: 'EXISTS',
                path: targetPath,
              });
              const exists = Boolean(fileRes.exists);
              ruleResult = cond === 'FILE_EXISTS' ? exists : !exists;
              accumulatedOutput += `  #${rIdx + 1} ${IF_CONDITION_LABELS[cond]} ("${targetPath}") → ${
                ruleResult ? 'TRUE' : 'FALSE'
              }\n`;
            } else {
              const left = resolveIfValue(rule.leftValue, runtimeVars);
              const right = resolveIfValue(rule.rightValue, runtimeVars);
              const leftNum = Number(left.trim());
              const rightNum = Number(right.trim());
              const listLen = parseListLength(left);

              switch (cond) {
                case 'STRING_EQUALS':
                  ruleResult = left === right;
                  break;
                case 'STRING_NOT_EQUALS':
                  ruleResult = left !== right;
                  break;
                case 'STRING_CONTAINS':
                  ruleResult = left.includes(right);
                  break;
                case 'STRING_NOT_CONTAINS':
                  ruleResult = !left.includes(right);
                  break;
                case 'STRING_STARTS_WITH':
                  ruleResult = left.startsWith(right);
                  break;
                case 'STRING_ENDS_WITH':
                  ruleResult = left.endsWith(right);
                  break;
                case 'IS_EMPTY':
                  ruleResult = left.trim().length === 0;
                  break;
                case 'IS_NOT_EMPTY':
                  ruleResult = left.trim().length > 0;
                  break;
                case 'INT_EQUALS':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum === rightNum;
                  break;
                case 'INT_NOT_EQUALS':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum !== rightNum;
                  break;
                case 'INT_GREATER_THAN':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum > rightNum;
                  break;
                case 'INT_GREATER_OR_EQUAL':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum >= rightNum;
                  break;
                case 'INT_LESS_THAN':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum < rightNum;
                  break;
                case 'INT_LESS_OR_EQUAL':
                  ruleResult = !Number.isNaN(leftNum) && !Number.isNaN(rightNum) && leftNum <= rightNum;
                  break;
                case 'LIST_LEN_EQUALS':
                  ruleResult = !Number.isNaN(rightNum) && listLen === rightNum;
                  break;
                case 'LIST_LEN_GREATER_THAN':
                  ruleResult = !Number.isNaN(rightNum) && listLen > rightNum;
                  break;
                case 'LIST_LEN_LESS_THAN':
                  ruleResult = !Number.isNaN(rightNum) && listLen < rightNum;
                  break;
                case 'LIST_IS_EMPTY':
                  ruleResult = listLen === 0;
                  break;
                case 'LIST_IS_NOT_EMPTY':
                  ruleResult = listLen > 0;
                  break;
              }

              accumulatedOutput += `  #${rIdx + 1} ${IF_CONDITION_LABELS[cond]} (A="${left}"${
                isUnaryCondition(cond) ? '' : `, B="${right}"`
              }) → ${ruleResult ? 'TRUE' : 'FALSE'}\n`;
            }

            results.push(ruleResult);
          }

          if (failedAgentLookup) break;

          const finalResult =
            combinator === 'OR' ? results.some(Boolean) : results.every(Boolean);
          accumulatedOutput += `→ Resultado (${combinator}): ${
            finalResult ? 'VERDADEIRO (Sim)' : 'FALSO (Não)'
          }\n`;
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id, finalResult ? 'true' : 'false');
          continue;
        }

        if (node.kind === 'log') {
          const resolvedLogPath = substituteVariables(node.logPath.trim(), runtimeVars);
          const resolvedMessage = node.message?.trim()
            ? substituteVariables(node.message, runtimeVars)
            : '';

          // Write custom message cross-platform (Linux or Windows) via /api/v1/files/action
          if (resolvedMessage) {
            const logAgent =
              agents.find((a) => a.id === node.selectedAgentId) ??
              agents.find((a) =>
                nodes.some(
                  (other) =>
                    (other.kind === 'script' || other.kind === 'file') &&
                    other.selectedAgentId === a.id
                )
              ) ??
              agents[0];

            if (!logAgent) {
              setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
              finalAuditStatus = 'FAILED';
              finalAuditError = 'Nenhuma API Agente ativa disponível para gravar no arquivo de log.';
              setEditorError(finalAuditError);
              break;
            }

            const baseUrl = resolveAgentBaseUrl(logAgent);
            accumulatedOutput += `\n[Log • ${node.label}] Gravando em ${resolvedLogPath} (${logAgent.name})...\n`;
            setConsoleLog(accumulatedOutput);

            const fileRes = await executeAgentFileAction(baseUrl, {
              action: node.logMode === 'overwrite' ? 'WRITE' : 'APPEND',
              path: resolvedLogPath,
              content: resolvedMessage + '\n',
            });

            accumulatedOutput += `${fileRes.message}\n${resolvedMessage}\n`;
            setConsoleLog(accumulatedOutput);
          } else {
            accumulatedOutput += `[Log • ${node.label}] Arquivo configurado: ${resolvedLogPath} (${node.logMode})\n`;
            setConsoleLog(accumulatedOutput);
          }

          const logConfig = {
            logPath: resolvedLogPath,
            logMode: resolvedMessage ? ('append' as LogMode) : node.logMode,
          };
          for (const edge of edges) {
            if (edge.source === node.id) {
              incomingLogByNode.set(edge.target, logConfig);
            }
          }
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'file') {
          const agent = agents.find((a) => a.id === node.selectedAgentId)!;
          const baseUrl = resolveAgentBaseUrl(agent);
          const resolvedPath = substituteVariables(node.path.trim(), runtimeVars);
          const resolvedDest = node.destinationPath?.trim()
            ? substituteVariables(node.destinationPath.trim(), runtimeVars)
            : undefined;
          const resolvedContent =
            node.content !== undefined ? substituteVariables(node.content, runtimeVars) : undefined;

          accumulatedOutput += `\n[Arquivo • ${node.label}] ${FILE_ACTION_LABELS[node.action]} em ${resolvedPath} (${agent.name})...\n`;
          setConsoleLog(accumulatedOutput);

          const res = await executeAgentFileAction(baseUrl, {
            action: node.action,
            path: resolvedPath,
            destinationPath: resolvedDest,
            content: resolvedContent,
            overwrite: node.overwrite ?? true,
          });

          accumulatedOutput += `→ ${res.message}\n`;

          const boundVar = node.outputVariableName?.trim();
          if (boundVar) {
            const targetVarDef = variables.find((v) => v.name.trim() === boundVar);
            let valueToStore = '';
            if (node.action === 'LIST_DIR' && res.entries) {
              valueToStore =
                targetVarDef?.valueType === 'list'
                  ? JSON.stringify(res.entries)
                  : res.entries.join('\n');
            } else if (node.action === 'EXISTS') {
              valueToStore =
                targetVarDef?.valueType === 'int'
                  ? res.exists
                    ? '1'
                    : '0'
                  : String(Boolean(res.exists));
            } else {
              const raw = (res.content ?? res.message ?? '').trim();
              if (targetVarDef?.valueType === 'list') {
                valueToStore =
                  raw.startsWith('[') && raw.endsWith(']')
                    ? raw
                    : JSON.stringify(
                        raw
                          .split(/\r?\n/)
                          .map((l) => l.trim())
                          .filter(Boolean)
                      );
              } else if (targetVarDef?.valueType === 'int') {
                const parsedInt = Number.parseInt(raw, 10);
                valueToStore = Number.isNaN(parsedInt) ? raw : String(parsedInt);
              } else {
                valueToStore = raw;
              }
            }

            runtimeVars[boundVar] = valueToStore;
            setCapturedOutputs((prev) => ({ ...prev, [boundVar]: valueToStore }));
            accumulatedOutput += `[Variável Atualizada] ${boundVar}=${
              valueToStore.length > 120 ? `${valueToStore.slice(0, 120)}...` : valueToStore
            }\n`;
          }

          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'http') {
          const resolvedUrl = substituteVariables(node.url.trim(), runtimeVars);
          const resolvedBody = node.body ? substituteVariables(node.body, runtimeVars) : '';
          let parsedHeaders: Record<string, string> | undefined;

          if (node.headersJson && node.headersJson.trim() && node.headersJson.trim() !== '{}') {
            try {
              const resolvedHeadersRaw = substituteVariables(node.headersJson.trim(), runtimeVars);
              const obj = JSON.parse(resolvedHeadersRaw);
              if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                parsedHeaders = {};
                for (const [k, v] of Object.entries(obj)) {
                  parsedHeaders[k] = String(v);
                }
              }
            } catch {
              setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
              finalAuditStatus = 'FAILED';
              finalAuditError = `Headers JSON inválido no nó "${node.label}".`;
              setEditorError(finalAuditError);
              break;
            }
          }

          accumulatedOutput += `\n[Chamar API • ${node.label}] ${node.method} ${resolvedUrl}\n`;
          setConsoleLog(accumulatedOutput);

          const res = await executeWorkflowHttpRequest({
            method: node.method,
            url: resolvedUrl,
            headers: parsedHeaders,
            body: resolvedBody || undefined,
            timeoutSeconds: node.timeoutSeconds > 0 ? node.timeoutSeconds : 30,
          });

          if (!res.success || res.statusCode === null) {
            accumulatedOutput += `[Erro HTTP] ${res.error || 'Falha ao conectar na API.'} (${res.durationMs}ms)\n`;
            setConsoleLog(accumulatedOutput);
            setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
            finalAuditStatus = 'FAILED';
            finalAuditError = `Falha em "${node.label}": ${res.error || 'Erro na requisição HTTP.'}`;
            setEditorError(finalAuditError);
            break;
          }

          const updatedVars: Record<string, string> = {};
          const statusVar = node.statusVariableName?.trim();
          if (statusVar) {
            updatedVars[statusVar] = String(res.statusCode);
          }

          const respVar = node.responseVariableName?.trim();
          if (respVar) {
            const targetVarDef = variables.find((v) => v.name.trim() === respVar);
            const rawResp = (res.responseBody ?? '').trim();
            if (targetVarDef?.valueType === 'int') {
              const parsedInt = Number.parseInt(rawResp, 10);
              updatedVars[respVar] = Number.isNaN(parsedInt) ? rawResp : String(parsedInt);
            } else {
              updatedVars[respVar] = rawResp;
            }
          }

          if (Object.keys(updatedVars).length > 0) {
            Object.assign(runtimeVars, updatedVars);
            setCapturedOutputs((prev) => ({ ...prev, ...updatedVars }));
          }

          const previewBody =
            res.responseBody && res.responseBody.length > 600
              ? `${res.responseBody.slice(0, 600)}... [truncado no console]`
              : res.responseBody || '(corpo vazio)';

          accumulatedOutput += `→ HTTP ${res.statusCode} (${res.durationMs}ms)\n${previewBody}\n`;
          if (Object.keys(updatedVars).length > 0) {
            accumulatedOutput += `[Variáveis Atualizadas] ${Object.entries(updatedVars)
              .map(([k, val]) => `${k}=${val.length > 80 ? `${val.slice(0, 80)}...` : val}`)
              .join(', ')}\n`;
          }
          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'db') {
          const conn = dbConnections.find((c) => c.id === node.connectionId)!;
          const resolvedQuery = substituteVariables(node.query, runtimeVars);

          accumulatedOutput += `\n[SQL • ${node.label}] Executando em "${conn.name}" (${conn.dbType})...\n`;
          accumulatedOutput += `→ Query:\n${resolvedQuery}\n`;
          setConsoleLog(accumulatedOutput);

          usedDbSession = true;
          const res = await executeDbQuery({
            connectionId: conn.id,
            query: resolvedQuery,
            timeoutSeconds: node.timeoutSeconds || 30,
            maxRows: node.maxRows || 500,
            sessionKey: dbSessionKey,
          });

          accumulatedOutput += `→ ${res.message}\n`;
          if (res.queryType === 'SELECT' && res.rows.length > 0) {
            const previewRows = JSON.stringify(res.rows.slice(0, 10), null, 2);
            accumulatedOutput += `→ Resultado (primeiras ${Math.min(res.rows.length, 10)} de ${res.rowCount} linhas):\n${previewRows}\n`;
          }

          const updatedVars: Record<string, string> = {};
          const outVar = node.outputVariableName?.trim();
          if (outVar) {
            if (res.queryType === 'SELECT') {
              updatedVars[outVar] = JSON.stringify(res.rows);
            } else {
              updatedVars[outVar] = JSON.stringify([{ affectedRows: res.affectedRows }]);
            }
          }

          const countVar = node.rowCountVariableName?.trim();
          if (countVar) {
            updatedVars[countVar] = String(res.queryType === 'SELECT' ? res.rowCount : res.affectedRows);
          }

          if (Object.keys(updatedVars).length > 0) {
            Object.assign(runtimeVars, updatedVars);
            setCapturedOutputs((prev) => ({ ...prev, ...updatedVars }));
            accumulatedOutput += `[Variáveis Atualizadas] ${Object.entries(updatedVars)
              .map(([k, val]) => `${k}=${val.length > 80 ? `${val.slice(0, 80)}...` : val}`)
              .join(', ')}\n`;
          }

          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        if (node.kind === 'tibco') {
          const agent = agents.find((a) => a.id === node.selectedAgentId)!;
          const tpl = tibcoTemplates.find((t) => t.id === node.templateId)!;
          const baseUrl = resolveAgentBaseUrl(agent);

          const resolvedConfigJson = substituteVariables(tpl.configJson, runtimeVars);
          const resolvedCsvPath =
            node.csvSource === 'path' ? substituteVariables(node.csvPath.trim(), runtimeVars) : undefined;
          const resolvedCsvContent =
            node.csvSource === 'content' ? substituteVariables(node.csvContent, runtimeVars) : undefined;
          const resolvedDaemon = node.daemon?.trim() ? substituteVariables(node.daemon.trim(), runtimeVars) : undefined;
          const resolvedNetwork = node.network?.trim() ? substituteVariables(node.network.trim(), runtimeVars) : undefined;
          const resolvedService = node.service?.trim() ? substituteVariables(node.service.trim(), runtimeVars) : undefined;
          const resolvedLibPath = node.tibrvLibPath?.trim()
            ? substituteVariables(node.tibrvLibPath.trim(), runtimeVars)
            : undefined;
          const resolvedBaseDate = node.baseDate?.trim()
            ? substituteVariables(node.baseDate.trim(), runtimeVars)
            : undefined;

          accumulatedOutput += `\n[TIBCO RV • ${node.label}] Template "${tpl.name}" em ${agent.name}${node.dryRun ? ' (DRY-RUN)' : ''}...\n`;
          setConsoleLog(accumulatedOutput);

          const res = await executeAgentTibcoSend(baseUrl, {
            configJson: resolvedConfigJson,
            csvPath: resolvedCsvPath,
            csvContent: resolvedCsvContent,
            daemon: resolvedDaemon,
            network: resolvedNetwork,
            service: resolvedService,
            tibrvLibPath: resolvedLibPath,
            baseDate: resolvedBaseDate,
            delayMs: node.delayMs || 0,
            fixPipeToSoh: node.fixPipeToSoh !== false,
            dryRun: Boolean(node.dryRun),
          });

          accumulatedOutput += `→ ${res.message}\n`;
          if (res.libraryLoaded) {
            accumulatedOutput += `→ Biblioteca carregada: ${res.libraryLoaded}\n`;
          }
          accumulatedOutput += `→ Config resolvida: daemon=${res.resolvedConfig.daemon || '(padrão)'} | network=${res.resolvedConfig.network || '(padrão)'} | service=${res.resolvedConfig.service || '(padrão)'}\n`;
          if (res.preview && res.preview.length > 0) {
            const label = res.dryRun ? 'Preview (Dry-Run)' : 'Mensagens enviadas';
            accumulatedOutput += `→ ${label} (${res.preview.length} de ${res.sentCount}):\n`;
            for (const msg of res.preview) {
              accumulatedOutput += `  [Linha ${msg.line}] Subject: ${msg.subject}\n`;
              for (const [tagId, tagObj] of Object.entries(msg.tags)) {
                accumulatedOutput += `    tag ${tagId} (${tagObj.type}): ${tagObj.value}\n`;
              }
            }
          }

          const targetVar = node.outputVariableName?.trim();
          if (targetVar) {
            const val = JSON.stringify({
              sentCount: res.sentCount,
              dryRun: res.dryRun,
              message: res.message,
            });
            runtimeVars[targetVar] = val;
            setCapturedOutputs((prev) => ({ ...prev, [targetVar]: val }));
            accumulatedOutput += `[Variável Atualizada] ${targetVar}=${val}\n`;
          }

          setConsoleLog(accumulatedOutput);
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
          continue;
        }

        // Propagate inherited log downstream too
        const inheritedLog = incomingLogByNode.get(node.id) ?? null;
        if (inheritedLog) {
          for (const edge of edges) {
            if (edge.source === node.id && !incomingLogByNode.has(edge.target)) {
              incomingLogByNode.set(edge.target, inheritedLog);
            }
          }
        }

        const agent = agents.find((a) => a.id === node.selectedAgentId)!;
        const baseUrl = resolveAgentBaseUrl(agent);

        accumulatedOutput += `\n[Script • ${node.label}] Executando em ${agent.name} (${baseUrl})...\n`;
        if (inheritedLog) {
          accumulatedOutput += `→ Saída será gravada em: ${inheritedLog.logPath}\n`;
        }
        setConsoleLog(accumulatedOutput);

        const resolvedUserScript = substituteVariables(node.script, runtimeVars);
        const resolvedWorkdir = node.workingDirectory.trim()
          ? substituteVariables(node.workingDirectory.trim(), runtimeVars)
          : undefined;

        const accepted = await executeAgentScript(baseUrl, {
          script: resolvedUserScript,
          workingDirectory: resolvedWorkdir,
          timeoutSeconds: node.timeoutSeconds > 0 ? node.timeoutSeconds : 60,
          environment: Object.keys(runtimeVars).length > 0 ? runtimeVars : undefined,
          shell: node.shell && node.shell !== 'auto' ? node.shell : undefined,
        });

        activeRunRef.current = { agentUrl: baseUrl, executionId: accepted.executionId };
        const finished = await pollUntilTerminal(baseUrl, accepted.executionId, accumulatedOutput);
        activeRunRef.current = null;

        // Cross-platform log persistence (works identically on Linux & Windows agents!)
        if (inheritedLog) {
          const ts = new Date().toISOString();
          const logBlock = [
            `===== [RUN-QA] ${node.label} (${ts}) =====`,
            finished.combinedOutput || '(sem saída)',
            `===== [FIM exit=${finished.exitCode ?? '-'}] =====`,
            '',
          ].join('\n');
          await executeAgentFileAction(baseUrl, {
            action: inheritedLog.logMode === 'overwrite' ? 'WRITE' : 'APPEND',
            path: inheritedLog.logPath,
            content: logBlock,
          });
        }

        accumulatedOutput += (finished.combinedOutput || '(sem saída no terminal)') + '\n';
        accumulatedOutput += `[Finalizado] status=${finished.status} exitCode=${finished.exitCode ?? '-'}\n`;

        // Capture declared internal/output variables emitted by the script
        const extracted = extractOutputsFromLog(finished.combinedOutput || '', writableVarNames);

        // If the Script Linux node is mapped to a variable (Internal or Output), save the script output directly to it
        const boundVar = node.outputVariableName?.trim();
        if (boundVar) {
          const rawOut = (finished.stdout || finished.combinedOutput || '').trim();
          const targetVarDef = variables.find((v) => v.name.trim() === boundVar);
          if (targetVarDef?.valueType === 'list') {
            if (rawOut.startsWith('[') && rawOut.endsWith(']')) {
              extracted[boundVar] = rawOut;
            } else {
              const items = rawOut
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean);
              extracted[boundVar] = JSON.stringify(items);
            }
          } else if (targetVarDef?.valueType === 'int') {
            const parsedInt = Number.parseInt(rawOut, 10);
            extracted[boundVar] = Number.isNaN(parsedInt) ? rawOut : String(parsedInt);
          } else {
            extracted[boundVar] = rawOut;
          }
        }

        if (Object.keys(extracted).length > 0) {
          Object.assign(runtimeVars, extracted);
          setCapturedOutputs((prev) => ({ ...prev, ...extracted }));
          accumulatedOutput += `[Variáveis Atualizadas] ${Object.entries(extracted)
            .map(([k, val]) => `${k}=${val}`)
            .join(', ')}\n`;
        }

        setConsoleLog(accumulatedOutput);

        if (finished.status === 'SUCCEEDED') {
          setNodeStates((prev) => ({ ...prev, [node.id]: 'succeeded' }));
          activateOutgoing(node.id);
        } else if (finished.status === 'CANCELLED') {
          setNodeStates((prev) => ({ ...prev, [node.id]: 'failed' }));
          finalAuditStatus = 'CANCELLED';
          finalAuditError = `Fluxo cancelado em "${node.label}".`;
          setEditorError(finalAuditError);
          break;
        } else {
          const errMsg = `Fluxo interrompido em "${node.label}" (${finished.status}, exit=${finished.exitCode ?? '-'}).`;
          const caught = handleNodeFailure(node, errMsg);
          if (!caught) break;
        }
        } catch (nodeErr) {
          const msg = nodeErr instanceof Error ? nodeErr.message : 'Erro ao executar nó.';
          const caught = handleNodeFailure(node, msg);
          if (!caught) break;
        }
      }

      return {
        ok: graphFailedError === null,
        error: graphFailedError ?? undefined,
        outputs: runtimeVars,
      };
    };

    try {
      await executeGraph(nodes, edges, variables, rootInputOverrides, 0, true);
    } catch (err) {
      finalAuditStatus = 'FAILED';
      finalAuditError = err instanceof Error ? err.message : 'Erro ao executar fluxo.';
      setEditorError(finalAuditError);
    } finally {
      activeRunRef.current = null;
      activeDbSessionKeyRef.current = null;
      if (usedDbSession) {
        try {
          const closedRes = await closeDbSession(dbSessionKey);
          if (closedRes.closed > 0) {
            accumulatedOutput += `\n[Banco de Dados] ${closedRes.closed} sessão(ões) encerrada(s) ao finalizar execução.\n`;
            setConsoleLog(accumulatedOutput);
          }
        } catch {
          // non-blocking
        }
      }
      setRunning(false);
      if (auditExecutionId) {
        finishWorkflowExecution(auditExecutionId, {
          status: cancelRequestedRef.current ? 'CANCELLED' : finalAuditStatus,
          consoleOutput: accumulatedOutput,
          errorMessage: finalAuditError,
          durationMs: Date.now() - runStartedAt,
        }).catch(() => {});
      }
    }
  };

  const handleCancelFlow = async () => {
    cancelRequestedRef.current = true;
    const dbKey = activeDbSessionKeyRef.current;
    if (dbKey) {
      closeDbSession(dbKey).catch(() => {});
    }
    const current = activeRunRef.current;
    if (!current) return;
    try {
      const cancelled = await cancelAgentScript(current.agentUrl, current.executionId);
      setLastExecution(cancelled);
    } catch (err) {
      setEditorError(err instanceof Error ? err.message : 'Erro ao cancelar execução.');
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const renderStatusIcon = (state: NodeRunState | undefined) => {
    if (state === 'running') return <Clock size={15} color="#0284c7" />;
    if (state === 'succeeded') return <CheckCircle2 size={15} color="#15803d" />;
    if (state === 'failed') return <XCircle size={15} color="#b91c1c" />;
    return null;
  };

  return (
    <>
      {/* VIEW 1: Lista de Workflows */}
      <section className="sei-card">
        <div className="sei-card-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="sei-section-title">Fluxos (Workflows)</h1>
            <p className="sei-section-subtitle">
              Gerencie os fluxos de automação Linux salvos ou crie um novo workflow visual.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleImportFileChange}
            />
            <button type="button" className="sei-btn sei-btn-secondary" onClick={loadWorkflows}>
              <RefreshCw size={15} />
              Atualizar
            </button>
            <button
              type="button"
              className="sei-btn sei-btn-secondary"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={15} />
              Importar
            </button>
            <button type="button" className="sei-btn sei-btn-primary" onClick={openNewWorkflowEditor}>
              <Plus size={15} />
              Criar Workflow
            </button>
          </div>
        </div>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Workflows Salvos ({savedWorkflows.length})</h2>
        </div>

        {listError && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            {listError}
          </div>
        )}

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th>Nome do Workflow</th>
                <th>Nós</th>
                <th>Conexões</th>
                <th>Variáveis</th>
                <th>Criado por</th>
                <th>Atualizado em</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {loadingWorkflows ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando workflows...
                  </td>
                </tr>
              ) : savedWorkflows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhum workflow salvo ainda. Clique em <strong>Criar Workflow</strong> para montar o primeiro.
                  </td>
                </tr>
              ) : (
                savedWorkflows.map((wf) => {
                  const graph = parseWorkflowGraph(wf.nodesJson);
                  const intCount = graph.variables.filter((v) => v.scope === 'internal').length;
                  const inCount = graph.variables.filter((v) => v.scope === 'input').length;
                  const outCount = graph.variables.filter((v) => v.scope === 'output').length;
                  return (
                    <tr key={wf.id}>
                      <td style={{ fontWeight: 600 }}>{wf.name}</td>
                      <td>{graph.nodes.length}</td>
                      <td>{graph.edges.length}</td>
                      <td>
                        <span className="flow-var-badge flow-var-badge--internal" style={{ marginRight: 4 }}>
                          {intCount} int
                        </span>
                        <span className="flow-var-badge flow-var-badge--input" style={{ marginRight: 4 }}>
                          {inCount} in
                        </span>
                        <span className="flow-var-badge flow-var-badge--output">{outCount} out</span>
                      </td>
                      <td style={{ color: 'var(--muted)' }}>{wf.createdBy || '—'}</td>
                      <td style={{ color: 'var(--muted)' }}>
                        {new Date(wf.updatedAt).toLocaleString('pt-BR')}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          ariaLabel={`Opções do workflow ${wf.name}`}
                          items={[
                            {
                              label: 'Abrir Workflow',
                              icon: <Edit2 size={14} />,
                              onClick: () => openExistingWorkflowEditor(wf),
                            },
                            {
                              label: 'Exportar (.json)',
                              icon: <Download size={14} />,
                              onClick: () => downloadWorkflowJson(wf.name, graph),
                            },
                            {
                              label: 'Excluir',
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => handleDeleteFromList(wf),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* VIEW 2: Editor Fullscreen de Workflow */}
      {editorOpen && (
        <div className="flow-editor-overlay" role="dialog" aria-modal="true">
          {/* Topbar do Editor */}
          <header className="flow-editor-topbar">
            <div className="flow-editor-topbar-left">
              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={closeEditor}
                disabled={running}
              >
                <ArrowLeft size={15} />
                Voltar
              </button>
              <input
                type="text"
                className="flow-editor-name-input"
                value={workflowName}
                onChange={(e) => setWorkflowName(e.target.value)}
                placeholder="Nome do Workflow (ex.: Deploy + Log)"
                disabled={running}
              />
            </div>

            <div className="flow-editor-topbar-right">
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  background: 'rgba(255,255,255,0.14)',
                  borderRadius: 6,
                  padding: 2,
                  gap: 2,
                  marginRight: 4,
                }}
              >
                <button
                  type="button"
                  onClick={() => setEditorViewMode('flowchart')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    border: 'none',
                    borderRadius: 4,
                    padding: '4px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: editorViewMode === 'flowchart' ? '#ffffff' : 'transparent',
                    color: editorViewMode === 'flowchart' ? '#003366' : '#ffffff',
                  }}
                >
                  <Workflow size={13} />
                  {t('flow.view.flowchart')}
                </button>
                <button
                  type="button"
                  onClick={() => setEditorViewMode('list')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    border: 'none',
                    borderRadius: 4,
                    padding: '4px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: editorViewMode === 'list' ? '#ffffff' : 'transparent',
                    color: editorViewMode === 'list' ? '#003366' : '#ffffff',
                  }}
                >
                  <List size={13} />
                  {t('flow.view.list')}
                </button>
              </div>

              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={() => setInspectorTab((t) => (t === 'variables' ? 'node' : 'variables'))}
              >
                <Sliders size={15} />
                Variáveis ({variables.length})
              </button>

              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={() => downloadWorkflowJson(workflowName, { nodes, edges, variables })}
                disabled={nodes.length === 0}
                title="Exportar workflow como arquivo JSON"
              >
                <Download size={15} />
                Exportar
              </button>

              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={handleSaveWorkflow}
                disabled={running || savingWorkflow || nodes.length === 0}
              >
                <Save size={15} />
                {savingWorkflow
                  ? 'Salvando...'
                  : currentWorkflowId
                    ? 'Atualizar'
                    : 'Salvar'}
              </button>

              {running ? (
                <button
                  type="button"
                  className="sei-btn sei-btn-danger sei-btn-sm"
                  onClick={handleCancelFlow}
                >
                  <Square size={14} />
                  Cancelar
                </button>
              ) : (
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary sei-btn-sm"
                  onClick={handleRunFlow}
                  disabled={nodes.length === 0}
                >
                  <Play size={14} />
                  Executar Fluxo
                </button>
              )}
            </div>
          </header>

          {(editorError || saveSuccess) && (
            <div className="flow-editor-banner">
              {editorError && (
                <div className="sei-alert sei-alert-error" style={{ padding: '7px 12px' }}>
                  <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{editorError}</span>
                </div>
              )}
              {saveSuccess && (
                <div className="sei-alert sei-alert-success" style={{ padding: '7px 12px' }}>
                  <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{saveSuccess}</span>
                </div>
              )}
            </div>
          )}

          {/* Corpo 3 colunas: Menu Interno de Nós + Canvas Livre Grande + Inspector */}
          <div className="flow-editor-workspace">
            {/* Painel Esquerdo: Actions estilo Automation Anywhere (Busca + Categorias) */}
            <aside className="flow-palette" style={{ padding: '12px 10px' }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a', marginBottom: 8 }}>
                {t('flow.actions.title')}
              </div>

              <div style={{ position: 'relative', marginBottom: 10 }}>
                <Search
                  size={13}
                  color="#64748b"
                  style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  type="text"
                  className="aa-actions-search"
                  value={actionSearch}
                  onChange={(e) => setActionSearch(e.target.value)}
                  placeholder={t('flow.actions.search')}
                />
              </div>

              {(() => {
                const actionCategories: Array<{
                  id: string;
                  label: string;
                  items: Array<{ kind: NodeKind; title: string; icon: JSX.Element }>;
                }> = [
                  {
                    id: 'step',
                    label: 'Step',
                    items: [{ kind: 'step', title: t('node.step.title'), icon: <Layers size={13} /> }],
                  },
                  {
                    id: 'control',
                    label: 'Control / Flow',
                    items: [
                      { kind: 'if', title: t('node.if.title'), icon: <GitBranch size={13} /> },
                      { kind: 'loop', title: t('node.loop.title'), icon: <Repeat size={13} /> },
                      { kind: 'break', title: t('node.break.title'), icon: <LogOut size={13} /> },
                      { kind: 'delay', title: t('node.delay.title'), icon: <Clock size={13} /> },
                      { kind: 'try_catch', title: t('node.try_catch.title'), icon: <ShieldAlert size={13} /> },
                      { kind: 'assert', title: t('node.assert.title'), icon: <ShieldCheck size={13} /> },
                      { kind: 'subflow', title: t('node.subflow.title'), icon: <Workflow size={13} /> },
                    ],
                  },
                  {
                    id: 'database',
                    label: 'Database',
                    items: [{ kind: 'db', title: t('node.db.title'), icon: <Database size={13} /> }],
                  },
                  {
                    id: 'messaging',
                    label: 'Messaging (TIBCO)',
                    items: [{ kind: 'tibco', title: t('node.tibco.title'), icon: <Radio size={13} /> }],
                  },
                  {
                    id: 'system',
                    label: 'System / API',
                    items: [
                      { kind: 'script', title: t('node.script.title'), icon: <Terminal size={13} /> },
                      { kind: 'http', title: t('node.http.title'), icon: <Globe size={13} /> },
                      { kind: 'log', title: t('node.log.title'), icon: <FileText size={13} /> },
                    ],
                  },
                  {
                    id: 'file',
                    label: 'File',
                    items: [{ kind: 'file', title: t('node.file.title'), icon: <FolderOpen size={13} /> }],
                  },
                ];

                const q = actionSearch.trim().toLowerCase();

                return (
                  <div style={{ overflowY: 'auto', flex: 1 }}>
                    {actionCategories.map((cat) => {
                      const filtered = q
                        ? cat.items.filter(
                            (it) =>
                              it.title.toLowerCase().includes(q) ||
                              cat.label.toLowerCase().includes(q) ||
                              it.kind.toLowerCase().includes(q)
                          )
                        : cat.items;
                      if (filtered.length === 0) return null;
                      const isOpen = q ? true : Boolean(expandedCats[cat.id]);

                      return (
                        <div key={cat.id} className="aa-cat-group">
                          <button
                            type="button"
                            className="aa-cat-header"
                            onClick={() =>
                              setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                            }
                          >
                            <span>{cat.label}</span>
                            {isOpen ? (
                              <ChevronUp size={14} color="#64748b" />
                            ) : (
                              <ChevronDown size={14} color="#64748b" />
                            )}
                          </button>

                          {isOpen && (
                            <div className="aa-cat-items">
                              {filtered.map((it) => (
                                <div
                                  key={it.kind}
                                  className="aa-action-row"
                                  draggable={!running}
                                  onDragStart={(e) => {
                                    setDraggingListNodeId(null);
                                    handlePaletteDragStart(e, it.kind);
                                  }}
                                  onClick={() => {
                                    if (!running) {
                                      addNodeAt(it.kind, 120 + nodes.length * 40, 140 + nodes.length * 30);
                                    }
                                  }}
                                  title={`Adicionar ou arrastar ${it.title}`}
                                >
                                  <div
                                    className={`flow-node-icon flow-node-icon--${it.kind}`}
                                    style={{ width: 24, height: 24 }}
                                  >
                                    {it.icon}
                                  </div>
                                  <span style={{ flex: 1, fontWeight: 500 }}>{it.title}</span>
                                  <Plus size={13} color="#64748b" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </aside>

            {/* Canvas Livre Grande OU Visão em Lista (estilo Automation Anywhere) */}
            {editorViewMode === 'list' ? (
              <div
                className="flow-list-viewport"
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const kind = (e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain')) as NodeKind;
                  if (
                    kind === 'log' ||
                    kind === 'script' ||
                    kind === 'http' ||
                    kind === 'file' ||
                    kind === 'if' ||
                    kind === 'tibco' ||
                    kind === 'db' ||
                    kind === 'assert' ||
                    kind === 'try_catch' ||
                    kind === 'subflow' ||
                    kind === 'step' ||
                    kind === 'loop' ||
                    kind === 'break' ||
                    kind === 'delay'
                  ) {
                    if (kind === 'break') {
                      setEditorError(
                        'O nó Break só pode ser solto dentro de um bloco Loop (ou de um passo dentro do Loop).'
                      );
                      return;
                    }
                    addNodeAt(kind, 120 + nodes.length * 280, 140);
                  }
                }}
                onClick={() => {
                  setSelectedNodeId(null);
                  setBranchInsertPicker(null);
                }}
              >
                <div className="flow-list-container">
                  {nodes.length === 0 ? (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '48px 20px',
                        color: '#64748b',
                        border: '2px dashed #cbd5e1',
                        borderRadius: 10,
                        background: '#ffffff',
                      }}
                    >
                      <List size={34} color="#94a3b8" style={{ marginBottom: 8 }} />
                      <div style={{ fontWeight: 700, fontSize: 15, color: '#334155', marginBottom: 4 }}>
                        Nenhum passo adicionado
                      </div>
                      <div style={{ fontSize: 13 }}>
                        Clique em <strong>+</strong> ou arraste um nó do menu esquerdo para montar a lista sequencial.
                      </div>
                    </div>
                  ) : (() => {
                    const rendered = new Set<string>();
                    let stepCounter = 0;

                    const getNodeSummary = (n: FlowNodeData): string => {
                      if (n.kind === 'log') return n.logPath || '(sem caminho)';
                      if (n.kind === 'script') return n.script.split('\n')[0] || '(sem comando)';
                      if (n.kind === 'http') return `${n.method} ${n.url || '(sem URL)'}`;
                      if (n.kind === 'file') return `${FILE_ACTION_LABELS[n.action]} • ${n.path || '(sem caminho)'}`;
                      if (n.kind === 'db') {
                        const c = dbConnections.find((d) => d.id === n.connectionId);
                        return `${c ? c.name : 'Sem conexão'} • ${(n.query || '').split('\n')[0]}`;
                      }
                      if (n.kind === 'tibco') {
                        const tpl = tibcoTemplates.find((tp) => tp.id === n.templateId);
                        return tpl ? tpl.name : '(selecione template)';
                      }
                      if (n.kind === 'subflow') {
                        const wf = savedWorkflows.find((w) => w.id === n.targetWorkflowId);
                        return wf ? wf.name : '(selecione fluxo)';
                      }
                      if (n.kind === 'assert') {
                        return `${n.conditions.length} asserção(ões) (${n.combinator ?? 'AND'})`;
                      }
                      if (n.kind === 'if') {
                        const rules = getIfConditions(n);
                        return rules.length > 1
                          ? `${rules.length} condições (${n.combinator ?? 'AND'})`
                          : `${IF_CONDITION_LABELS[rules[0].conditionType]} (${rules[0].leftValue || '...'})`;
                      }
                      if (n.kind === 'step') {
                        return n.description || 'Agrupador de passos';
                      }
                      if (n.kind === 'loop') {
                        const modeTxt =
                          n.loopMode === 'table'
                            ? `Tabela "${n.sourceVariableName || '?'}" → {{${n.itemVariableName || 'row'}.Coluna}}`
                            : n.loopMode === 'list'
                              ? `Lista "${n.sourceVariableName || '?'}" → {{${n.itemVariableName || 'row'}}}`
                              : n.loopMode === 'dictionary'
                                ? `Dicionário "${n.sourceVariableName || '?'}" → {{${n.itemVariableName || 'row'}.key}}`
                                : `${n.timesCount ?? 0}x → {{${n.itemVariableName || 'row'}}}`;
                        return `[${n.loopName || 'Loop'}] ${modeTxt}`;
                      }
                      if (n.kind === 'break') {
                        const tgt = nodes.find((x) => x.id === n.targetLoopId && x.kind === 'loop') as
                          | LoopNodeData
                          | undefined;
                        return tgt
                          ? `Parar loop: ${tgt.loopName || tgt.label}`
                          : 'Parar loop atual (mais interno)';
                      }
                      if (n.kind === 'delay') {
                        return `Aguardar ${n.duration ?? 0} ${n.unit === 'milliseconds' ? 'ms' : 'segundo(s)'}`;
                      }
                      if (n.kind === 'try_catch') {
                        return n.errorVariableName ? `erro → ${n.errorVariableName}` : 'Bloco protegido Try / Catch';
                      }
                      return '';
                    };

                    const getNodeIcon = (n: FlowNodeData) => {
                      if (n.kind === 'step') return <Layers size={14} />;
                      if (n.kind === 'loop') return <Repeat size={14} />;
                      if (n.kind === 'break') return <LogOut size={14} />;
                      if (n.kind === 'delay') return <Clock size={14} />;
                      if (n.kind === 'log') return <FileText size={14} />;
                      if (n.kind === 'http') return <Globe size={14} />;
                      if (n.kind === 'file') return <FolderOpen size={14} />;
                      if (n.kind === 'subflow') return <Workflow size={14} />;
                      if (n.kind === 'try_catch') return <ShieldAlert size={14} />;
                      if (n.kind === 'assert') return <ShieldCheck size={14} />;
                      if (n.kind === 'db') return <Database size={14} />;
                      if (n.kind === 'tibco') return <Radio size={14} />;
                      if (n.kind === 'if') return <GitBranch size={14} />;
                      return <Terminal size={14} />;
                    };

                    const quickKinds: Array<{ kind: NodeKind; label: string }> = [
                      { kind: 'step', label: t('node.step.title') },
                      { kind: 'loop', label: t('node.loop.title') },
                      { kind: 'break', label: t('node.break.title') },
                      { kind: 'delay', label: t('node.delay.title') },
                      { kind: 'script', label: t('node.script.title') },
                      { kind: 'db', label: t('node.db.title') },
                      { kind: 'tibco', label: t('node.tibco.title') },
                      { kind: 'http', label: t('node.http.title') },
                      { kind: 'file', label: t('node.file.title') },
                      { kind: 'log', label: t('node.log.title') },
                      { kind: 'subflow', label: t('node.subflow.title') },
                      { kind: 'assert', label: t('node.assert.title') },
                      { kind: 'try_catch', label: t('node.try_catch.title') },
                      { kind: 'if', label: t('node.if.title') },
                    ];

                    const renderBranchSection = (
                      parentNode: FlowNodeData,
                      handle: EdgeSourceHandle,
                      label: string
                    ) => {
                      const branchKey = `${parentNode.id}:${handle}`;
                      const isCollapsed = Boolean(collapsedBlocks[branchKey]);
                      const starts = edges
                        .filter((e) => e.source === parentNode.id && (e.sourceHandle ?? 'default') === handle)
                        .map((e) => nodeMap.get(e.target))
                        .filter((x): x is FlowNodeData => Boolean(x));
                      const pickerOpen =
                        branchInsertPicker?.sourceId === parentNode.id && branchInsertPicker.handle === handle;
                      const insideLoop =
                        getEnclosingLoopsForTarget(parentNode.id, handle, nodes, edges).length > 0;
                      const branchColor =
                        handle === 'true'
                          ? '#15803d'
                          : handle === 'false'
                            ? '#b91c1c'
                            : handle === 'loop_body'
                              ? '#0369a1'
                              : '#334155';
                      const branchCls =
                        handle === 'true'
                          ? 'flow-list-branch--true'
                          : handle === 'false'
                            ? 'flow-list-branch--false'
                            : handle === 'loop_body'
                              ? 'flow-list-branch--loop'
                              : 'flow-list-branch--step';

                      return (
                        <div
                          key={branchKey}
                          className={`flow-list-branch ${branchCls}`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (draggingListNodeId && draggingListNodeId !== parentNode.id) {
                              const draggedNode = nodeMap.get(draggingListNodeId);
                              if (draggedNode?.kind === 'break' && !insideLoop) {
                                setEditorError('O nó Break não pode ser movido para fora de um bloco Loop.');
                                setDraggingListNodeId(null);
                                setListDropTarget(null);
                                return;
                              }
                              if (starts.length > 0) {
                                moveListNodeTo(draggingListNodeId, starts[starts.length - 1].id, 'after');
                              } else {
                                const dId = draggingListNodeId;
                                setEdges((prev) => {
                                  const oldIn = prev.filter((ed) => ed.target === dId);
                                  const oldOut = prev.filter(
                                    (ed) => ed.source === dId && (ed.sourceHandle ?? 'default') === 'default'
                                  );
                                  const next = prev.filter(
                                    (ed) =>
                                      ed.target !== dId &&
                                      !(ed.source === dId && (ed.sourceHandle ?? 'default') === 'default')
                                  );
                                  if (oldIn.length === 1 && oldOut.length === 1 && oldIn[0].source !== oldOut[0].target) {
                                    next.push({
                                      id: createId(),
                                      source: oldIn[0].source,
                                      target: oldOut[0].target,
                                      sourceHandle: oldIn[0].sourceHandle ?? 'default',
                                    });
                                  }
                                  next.push({
                                    id: createId(),
                                    source: parentNode.id,
                                    target: dId,
                                    sourceHandle: handle,
                                  });
                                  return next;
                                });
                              }
                              setDraggingListNodeId(null);
                              setListDropTarget(null);
                              return;
                            }
                            const kind = (e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain')) as NodeKind;
                            if (kind && !kind.startsWith('node:')) {
                              addNodeAt(kind, parentNode.x + 280, parentNode.y + 80, {
                                sourceId: parentNode.id,
                                handle,
                              });
                            }
                          }}
                        >
                          <div className="flow-list-branch-header">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCollapsedBlocks((prev) => ({ ...prev, [branchKey]: !prev[branchKey] }));
                              }}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontWeight: 700,
                                fontSize: 11,
                                color: branchColor,
                                cursor: 'pointer',
                                padding: 0,
                              }}
                            >
                              {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                              {label} ({starts.length})
                            </button>
                            {!running && (
                              <button
                                type="button"
                                className="sei-btn sei-btn-secondary sei-btn-sm"
                                style={{ padding: '1px 7px', fontSize: 11 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setBranchInsertPicker(
                                    pickerOpen ? null : { sourceId: parentNode.id, handle }
                                  );
                                }}
                              >
                                <Plus size={11} />
                                Passo em {label}
                              </button>
                            )}
                          </div>

                          {pickerOpen && (
                            <div
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 4,
                                padding: 8,
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                borderRadius: 6,
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {quickKinds
                                .filter((qk) => qk.kind !== 'break' || insideLoop)
                                .map((qk) => (
                                <button
                                  key={qk.kind}
                                  type="button"
                                  className="sei-btn sei-btn-secondary sei-btn-sm"
                                  style={{ fontSize: 11, padding: '3px 7px' }}
                                  onClick={() => {
                                    addNodeAt(
                                      qk.kind,
                                      parentNode.x + 300,
                                      parentNode.y + (handle === 'true' ? -70 : 120),
                                      { sourceId: parentNode.id, handle }
                                    );
                                    setBranchInsertPicker(null);
                                  }}
                                >
                                  + {qk.label}
                                </button>
                              ))}
                            </div>
                          )}

                          {!isCollapsed &&
                            (starts.length === 0 ? (
                              <div style={{ fontSize: 11.5, color: '#94a3b8', fontStyle: 'italic', paddingLeft: 4 }}>
                                (vazio)
                              </div>
                            ) : (
                              starts.map((child) => renderChain(child))
                            ))}
                        </div>
                      );
                    };

                    const renderChain = (startNode: FlowNodeData): JSX.Element[] => {
                      const items: JSX.Element[] = [];
                      let cur: FlowNodeData | undefined = startNode;

                      while (cur && !rendered.has(cur.id)) {
                        rendered.add(cur.id);
                        stepCounter += 1;
                        const num = stepCounter;
                        const n = cur;
                        const state = nodeStates[n.id] ?? 'idle';
                        const isBranching = n.kind === 'if' || n.kind === 'try_catch';
                        const isDropBefore = listDropTarget?.nodeId === n.id && listDropTarget.pos === 'before';
                        const isDropAfter = listDropTarget?.nodeId === n.id && listDropTarget.pos === 'after';

                        items.push(
                          <div key={n.id}>
                            <div
                              draggable={!running}
                              className={`flow-list-row ${n.kind === 'step' ? 'flow-list-row--step' : ''} ${
                                n.kind === 'loop' ? 'flow-list-row--loop' : ''
                              } ${
                                selectedNodeId === n.id ? 'selected' : ''
                              } ${state !== 'idle' ? state : ''} ${n.disabled ? 'commented' : ''} ${
                                isDropBefore ? 'drag-over-before' : isDropAfter ? 'drag-over-after' : ''
                              }`}
                              onDragStart={(e) => {
                                e.stopPropagation();
                                setDraggingListNodeId(n.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', `node:${n.id}`);
                              }}
                              onDragEnd={() => {
                                setDraggingListNodeId(null);
                                setListDropTarget(null);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const pos: 'before' | 'after' =
                                  e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                                setListDropTarget({ nodeId: n.id, pos });
                              }}
                              onDragLeave={() => {
                                if (listDropTarget?.nodeId === n.id) setListDropTarget(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const pos = listDropTarget?.nodeId === n.id ? listDropTarget.pos : 'after';
                                setListDropTarget(null);
                                if (draggingListNodeId && draggingListNodeId !== n.id) {
                                  moveListNodeTo(draggingListNodeId, n.id, pos);
                                  setDraggingListNodeId(null);
                                  return;
                                }
                                const kind = (e.dataTransfer.getData(DND_MIME) || '') as NodeKind;
                                if (kind) {
                                  addNodeAt(kind, n.x + 260, n.y + 60, {
                                    sourceId: n.id,
                                    handle: 'default',
                                    pos,
                                  });
                                }
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedNodeId(n.id);
                                setInspectorTab('node');
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setSelectedNodeId(n.id);
                                setContextMenu({ nodeId: n.id, x: e.clientX, y: e.clientY });
                              }}
                            >
                              <GripVertical size={14} color="#94a3b8" style={{ cursor: 'grab', flexShrink: 0 }} />
                              <span className="flow-list-step-num">{num}</span>
                              <div className={`flow-node-icon flow-node-icon--${n.kind}`}>
                                {getNodeIcon(n)}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontWeight: 600,
                                    fontSize: 13,
                                    color: '#0f172a',
                                  }}
                                >
                                  <span>{localizeNodeLabel(n.kind, n.label)}</span>
                                  {n.disabled && (
                                    <span
                                      style={{
                                        fontSize: 9.5,
                                        fontWeight: 700,
                                        background: '#e2e8f0',
                                        color: '#475569',
                                        padding: '1px 5px',
                                        borderRadius: 4,
                                      }}
                                    >
                                      {t('flow.badge.commented')}
                                    </span>
                                  )}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: '#64748b',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                  }}
                                >
                                  {getNodeSummary(n)}
                                </div>
                              </div>

                              {renderStatusIcon(state)}

                              {!running && !isBranching && (
                                <div
                                  style={{ display: 'inline-flex', gap: 3 }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="sei-btn sei-btn-secondary sei-btn-sm"
                                    style={{ padding: '3px 5px' }}
                                    title="Mover passo para cima"
                                    onClick={() => moveSequentialNode(n.id, 'up')}
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="sei-btn sei-btn-secondary sei-btn-sm"
                                    style={{ padding: '3px 5px' }}
                                    title="Mover passo para baixo"
                                    onClick={() => moveSequentialNode(n.id, 'down')}
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                </div>
                              )}
                            </div>

                            {n.kind === 'if' && (
                              <>
                                {renderBranchSection(n, 'true', 'Sim')}
                                {renderBranchSection(n, 'false', 'Não')}
                              </>
                            )}
                            {n.kind === 'try_catch' && (
                              <>
                                {renderBranchSection(n, 'true', 'Try')}
                                {renderBranchSection(n, 'false', 'Catch')}
                              </>
                            )}
                            {n.kind === 'step' && renderBranchSection(n, 'default', `Passos em "${n.label}"`)}
                            {n.kind === 'loop' &&
                              renderBranchSection(n, 'loop_body', `Loop "${n.loopName || n.label}"`)}
                          </div>
                        );

                        if (isBranching || n.kind === 'step') {
                          break;
                        }

                        const nextEdges = edges.filter(
                          (e) => e.source === n.id && (e.sourceHandle ?? 'default') === 'default'
                        );
                        if (nextEdges.length === 1) {
                          cur = nodeMap.get(nextEdges[0].target);
                        } else {
                          for (const ne of nextEdges) {
                            const tgt = nodeMap.get(ne.target);
                            if (tgt && !rendered.has(tgt.id)) {
                              items.push(...renderChain(tgt));
                            }
                          }
                          break;
                        }
                      }
                      return items;
                    };

                    const incomingSet = new Set(edges.map((e) => e.target));
                    const roots = nodes
                      .filter((n) => !incomingSet.has(n.id))
                      .sort((a, b) => a.y - b.y || a.x - b.x);

                    const output: JSX.Element[] = [];
                    for (const root of roots) {
                      if (!rendered.has(root.id)) {
                        output.push(...renderChain(root));
                      }
                    }
                    // Render any remaining nodes (e.g. cycles) so nothing is ever hidden
                    for (const leftover of nodes) {
                      if (!rendered.has(leftover.id)) {
                        output.push(...renderChain(leftover));
                      }
                    }
                    return output;
                  })()}
                </div>
              </div>
            ) : (
            <div
              className="aa-flow-viewport"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const kind = (e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain')) as NodeKind;
                if (kind && !kind.startsWith('node:')) {
                  addNodeAt(kind, 120 + nodes.length * 40, 140 + nodes.length * 30);
                }
              }}
              onClick={() => {
                setSelectedNodeId(null);
                setBranchInsertPicker(null);
              }}
            >
              <div className="aa-flow-column">
                <div className="aa-flow-pill aa-flow-pill--start">Start</div>
                <div className="aa-flow-connector" />

                {nodes.length === 0 ? (
                  <div
                    style={{
                      padding: '28px 32px',
                      border: '2px dashed #cbd5e1',
                      borderRadius: 12,
                      background: '#ffffff',
                      color: '#64748b',
                      textAlign: 'center',
                      fontSize: 13,
                    }}
                  >
                    Clique ou arraste uma ação do painel <strong>Actions</strong> à esquerda para montar o Flow.
                  </div>
                ) : (() => {
                  const renderedFlow = new Set<string>();

                  const getFlowIcon = (n: FlowNodeData) => {
                    if (n.kind === 'step') return <Layers size={15} />;
                    if (n.kind === 'loop') return <Repeat size={15} />;
                    if (n.kind === 'break') return <LogOut size={15} />;
                    if (n.kind === 'delay') return <Clock size={15} />;
                    if (n.kind === 'log') return <FileText size={15} />;
                    if (n.kind === 'http') return <Globe size={15} />;
                    if (n.kind === 'file') return <FolderOpen size={15} />;
                    if (n.kind === 'subflow') return <Workflow size={15} />;
                    if (n.kind === 'try_catch') return <ShieldAlert size={15} />;
                    if (n.kind === 'assert') return <ShieldCheck size={15} />;
                    if (n.kind === 'db') return <Database size={15} />;
                    if (n.kind === 'tibco') return <Radio size={15} />;
                    if (n.kind === 'if') return <GitBranch size={15} />;
                    return <Terminal size={15} />;
                  };

                  const getFlowPreview = (n: FlowNodeData): string => {
                    if (n.kind === 'step') return n.description || 'Agrupador de passos';
                    if (n.kind === 'loop') return `[${n.loopName || 'Loop'}] ${n.loopMode}: ${n.sourceVariableName || `${n.timesCount ?? 0}x`}`;
                    if (n.kind === 'break') {
                      const tgt = nodes.find((x) => x.id === n.targetLoopId && x.kind === 'loop') as
                        | LoopNodeData
                        | undefined;
                      return tgt ? `Parar: ${tgt.loopName || tgt.label}` : 'Parar loop atual';
                    }
                    if (n.kind === 'delay') {
                      return `Aguardar ${n.duration ?? 0} ${n.unit === 'milliseconds' ? 'ms' : 's'}`;
                    }
                    if (n.kind === 'log') return n.logPath || '(sem caminho)';
                    if (n.kind === 'script') return n.script.split('\n')[0] || '(sem comando)';
                    if (n.kind === 'http') return `${n.method} ${n.url || '(sem URL)'}`;
                    if (n.kind === 'file') return `${FILE_ACTION_LABELS[n.action]} • ${n.path || ''}`;
                    if (n.kind === 'db') return (n.query || '').split('\n')[0] || '(sem SQL)';
                    if (n.kind === 'tibco') return tibcoTemplates.find((tp) => tp.id === n.templateId)?.name || '(template)';
                    if (n.kind === 'subflow') return savedWorkflows.find((w) => w.id === n.targetWorkflowId)?.name || '(fluxo)';
                    if (n.kind === 'assert') return `${n.conditions.length} asserção(ões)`;
                    if (n.kind === 'if') return `${getIfConditions(n).length} condição(ões)`;
                    return 'Try / Catch';
                  };

                  const renderFlowBranch = (
                    parentNode: FlowNodeData,
                    handle: EdgeSourceHandle,
                    title: string
                  ) => {
                    const starts = edges
                      .filter((e) => e.source === parentNode.id && (e.sourceHandle ?? 'default') === handle)
                      .map((e) => nodeMap.get(e.target))
                      .filter((x): x is FlowNodeData => Boolean(x));
                    const colCls =
                      handle === 'true'
                        ? 'aa-flow-branch-col--true'
                        : handle === 'false'
                          ? 'aa-flow-branch-col--false'
                          : handle === 'loop_body'
                            ? 'aa-flow-branch-col--loop'
                            : 'aa-flow-branch-col--step';

                    const insideLoop =
                      getEnclosingLoopsForTarget(parentNode.id, handle, nodes, edges).length > 0;

                    return (
                      <div
                        key={`${parentNode.id}:${handle}`}
                        className={`aa-flow-branch-col ${colCls}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setListDropTarget(null);
                          if (draggingListNodeId && draggingListNodeId !== parentNode.id) {
                            const draggedNode = nodeMap.get(draggingListNodeId);
                            if (draggedNode?.kind === 'break' && !insideLoop) {
                              setEditorError('O nó Break não pode ser movido para fora de um bloco Loop.');
                              setDraggingListNodeId(null);
                              return;
                            }
                            if (starts.length > 0) {
                              // Find tail of branch chain
                              let tail = starts[starts.length - 1];
                              const seenTail = new Set<string>([tail.id]);
                              while (true) {
                                const nxt = edges.find(
                                  (ed) =>
                                    ed.source === tail.id &&
                                    (ed.sourceHandle ?? 'default') === 'default' &&
                                    !seenTail.has(ed.target)
                                );
                                if (!nxt) break;
                                const nxtNode = nodeMap.get(nxt.target);
                                if (!nxtNode) break;
                                tail = nxtNode;
                                seenTail.add(tail.id);
                              }
                              moveListNodeTo(draggingListNodeId, tail.id, 'after');
                            } else {
                              const dId = draggingListNodeId;
                              setEdges((prev) => {
                                const oldIn = prev.filter((ed) => ed.target === dId);
                                const oldOut = prev.filter(
                                  (ed) => ed.source === dId && (ed.sourceHandle ?? 'default') === 'default'
                                );
                                const next = prev.filter(
                                  (ed) =>
                                    ed.target !== dId &&
                                    !(ed.source === dId && (ed.sourceHandle ?? 'default') === 'default')
                                );
                                if (oldIn.length === 1 && oldOut.length === 1 && oldIn[0].source !== oldOut[0].target) {
                                  next.push({
                                    id: createId(),
                                    source: oldIn[0].source,
                                    target: oldOut[0].target,
                                    sourceHandle: oldIn[0].sourceHandle ?? 'default',
                                  });
                                }
                                next.push({
                                  id: createId(),
                                  source: parentNode.id,
                                  target: dId,
                                  sourceHandle: handle,
                                });
                                return next;
                              });
                            }
                            setDraggingListNodeId(null);
                            return;
                          }
                          const kind = (e.dataTransfer.getData(DND_MIME) || e.dataTransfer.getData('text/plain')) as NodeKind;
                          if (kind && !kind.startsWith('node:')) {
                            addNodeAt(kind, parentNode.x + 280, parentNode.y + 80, {
                              sourceId: parentNode.id,
                              handle,
                            });
                          }
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            color:
                              handle === 'true'
                                ? '#15803d'
                                : handle === 'false'
                                  ? '#b91c1c'
                                  : handle === 'loop_body'
                                    ? '#0369a1'
                                    : '#334155',
                            marginBottom: 8,
                          }}
                        >
                          {title}
                        </div>
                        {starts.length === 0 ? (
                          <div style={{ fontSize: 11.5, color: '#94a3b8', fontStyle: 'italic' }}>(vazio)</div>
                        ) : (
                          starts.map((child) => renderFlowChain(child))
                        )}
                      </div>
                    );
                  };

                  const renderFlowChain = (startNode: FlowNodeData): JSX.Element[] => {
                    const els: JSX.Element[] = [];
                    let cur: FlowNodeData | undefined = startNode;
                    while (cur && !renderedFlow.has(cur.id)) {
                      renderedFlow.add(cur.id);
                      const n = cur;
                      const state = nodeStates[n.id] ?? 'idle';
                      const isBranching = n.kind === 'if' || n.kind === 'try_catch';

                      const isDropBefore = listDropTarget?.nodeId === n.id && listDropTarget.pos === 'before';
                      const isDropAfter = listDropTarget?.nodeId === n.id && listDropTarget.pos === 'after';

                      els.push(
                        <div key={n.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                          <div
                            draggable={!running}
                            className={`aa-flow-card ${n.kind === 'step' ? 'aa-flow-card--step' : ''} ${
                              n.kind === 'loop' ? 'aa-flow-card--loop' : ''
                            } ${
                              selectedNodeId === n.id ? 'selected' : ''
                            } ${state !== 'idle' ? state : ''} ${n.disabled ? 'commented' : ''} ${
                              isDropBefore ? 'drag-over-before' : isDropAfter ? 'drag-over-after' : ''
                            }`}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              setDraggingListNodeId(n.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', `node:${n.id}`);
                            }}
                            onDragEnd={() => {
                              setDraggingListNodeId(null);
                              setListDropTarget(null);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos: 'before' | 'after' =
                                e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                              setListDropTarget({ nodeId: n.id, pos });
                            }}
                            onDragLeave={() => {
                              if (listDropTarget?.nodeId === n.id) setListDropTarget(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const pos = listDropTarget?.nodeId === n.id ? listDropTarget.pos : 'after';
                              setListDropTarget(null);
                              if (draggingListNodeId && draggingListNodeId !== n.id) {
                                moveListNodeTo(draggingListNodeId, n.id, pos);
                                setDraggingListNodeId(null);
                                return;
                              }
                              const kind = (e.dataTransfer.getData(DND_MIME) || '') as NodeKind;
                              if (kind) {
                                addNodeAt(kind, n.x + 260, n.y + 60, {
                                  sourceId: n.id,
                                  handle: 'default',
                                  pos,
                                });
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedNodeId(n.id);
                              setInspectorTab('node');
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setSelectedNodeId(n.id);
                              setContextMenu({ nodeId: n.id, x: e.clientX, y: e.clientY });
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                              <div className={`flow-node-icon flow-node-icon--${n.kind}`}>
                                {getFlowIcon(n)}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 13, color: '#0f172a' }}>
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {localizeNodeLabel(n.kind, n.label)}
                                  </span>
                                  {n.disabled && (
                                    <span style={{ fontSize: 9, background: '#e2e8f0', color: '#475569', padding: '1px 4px', borderRadius: 3 }}>
                                      {t('flow.badge.commented')}
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {getFlowPreview(n)}
                                </div>
                              </div>
                              {renderStatusIcon(state)}
                            </div>
                          </div>

                          {n.kind === 'if' && (
                            <div className="aa-flow-branches">
                              {renderFlowBranch(n, 'true', 'Sim')}
                              {renderFlowBranch(n, 'false', 'Não')}
                            </div>
                          )}
                          {n.kind === 'try_catch' && (
                            <div className="aa-flow-branches">
                              {renderFlowBranch(n, 'true', 'Try')}
                              {renderFlowBranch(n, 'false', 'Catch')}
                            </div>
                          )}
                          {n.kind === 'step' && renderFlowBranch(n, 'default', `Step: ${n.label}`)}
                          {n.kind === 'loop' &&
                            renderFlowBranch(n, 'loop_body', `Loop: ${n.loopName || n.label}`)}

                          <div className="aa-flow-connector" />
                        </div>
                      );

                      if (isBranching || n.kind === 'step') break;

                      const nextEdges = edges.filter(
                        (e) => e.source === n.id && (e.sourceHandle ?? 'default') === 'default'
                      );
                      if (nextEdges.length === 1) {
                        cur = nodeMap.get(nextEdges[0].target);
                      } else {
                        for (const ne of nextEdges) {
                          const tgt = nodeMap.get(ne.target);
                          if (tgt && !renderedFlow.has(tgt.id)) {
                            els.push(...renderFlowChain(tgt));
                          }
                        }
                        break;
                      }
                    }
                    return els;
                  };

                  const incomingSet = new Set(edges.map((e) => e.target));
                  const roots = nodes
                    .filter((n) => !incomingSet.has(n.id))
                    .sort((a, b) => a.y - b.y || a.x - b.x);
                  const out: JSX.Element[] = [];
                  for (const r of roots) {
                    if (!renderedFlow.has(r.id)) out.push(...renderFlowChain(r));
                  }
                  for (const leftover of nodes) {
                    if (!renderedFlow.has(leftover.id)) out.push(...renderFlowChain(leftover));
                  }
                  return out;
                })()}

                <div className="aa-flow-pill aa-flow-pill--end">End</div>
              </div>
            </div>
            )}

            {/* Inspector Lateral Direito (Abas: Nó | Variáveis) */}
            <aside className="flow-inspector">
              <div className="flow-inspector-tabs">
                <button
                  type="button"
                  className={`flow-inspector-tab ${inspectorTab === 'node' ? 'active' : ''}`}
                  onClick={() => setInspectorTab('node')}
                >
                  Propriedades
                </button>
                <button
                  type="button"
                  className={`flow-inspector-tab ${inspectorTab === 'variables' ? 'active' : ''}`}
                  onClick={() => setInspectorTab('variables')}
                >
                  <Sliders size={13} />
                  Variáveis ({variables.length})
                </button>
              </div>

              {inspectorTab === 'variables' ? (
                <>
                  <button
                    type="button"
                    className="sei-btn sei-btn-primary sei-btn-sm"
                    style={{ width: '100%' }}
                    onClick={() => openAddVariableForm('internal')}
                    disabled={running || addingVariable}
                  >
                    <Plus size={14} />
                    Adicionar Variável
                  </button>

                  {addingVariable && (
                    <div className="flow-var-new-box">
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--navy)', textTransform: 'uppercase' }}>
                        Nova Variável
                      </div>

                      <div className="sei-field">
                        <label htmlFor="new-var-name">Nome</label>
                        <input
                          id="new-var-name"
                          className="sei-input"
                          style={{ fontFamily: 'monospace', fontSize: 12 }}
                          value={newVarName}
                          onChange={(e) =>
                            setNewVarName(e.target.value.replace(/[^A-Za-z0-9_]/g, ''))
                          }
                          placeholder="EXEMPLO_VAR"
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        <div className="sei-field">
                          <label htmlFor="new-var-scope">Escopo</label>
                          <select
                            id="new-var-scope"
                            className="sei-select"
                            style={{ fontSize: 12, padding: '6px 8px' }}
                            value={newVarScope}
                            onChange={(e) => setNewVarScope(e.target.value as VariableScope)}
                          >
                            <option value="internal">Interna</option>
                            <option value="input">Input</option>
                            <option value="output">Output</option>
                          </select>
                        </div>
                        <div className="sei-field">
                          <label htmlFor="new-var-type">Tipo</label>
                          <select
                            id="new-var-type"
                            className="sei-select"
                            style={{ fontSize: 12, padding: '6px 8px' }}
                            value={newVarType}
                            onChange={(e) => setNewVarType(e.target.value as VariableValueType)}
                          >
                            <option value="string">string</option>
                            <option value="int">int</option>
                            <option value="list">list</option>
                            <option value="table">table (CSV / Tabela)</option>
                            <option value="dictionary">dictionary (Chave/Valor)</option>
                          </select>
                        </div>
                      </div>

                      <div className="sei-field">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                          <label htmlFor="new-var-default" style={{ margin: 0 }}>
                            {newVarType === 'table'
                              ? 'Dados da Tabela (CSV ou JSON)'
                              : newVarType === 'dictionary'
                                ? 'Pares Chave=Valor ou JSON'
                                : 'Valor Padrão (Opcional)'}
                          </label>
                          {newVarType === 'table' && (
                            <label
                              className="sei-btn sei-btn-secondary sei-btn-sm"
                              style={{ cursor: 'pointer', margin: 0, padding: '2px 7px', fontSize: 11 }}
                            >
                              <Upload size={11} />
                              Importar .csv
                              <input
                                type="file"
                                accept=".csv,.txt,.json"
                                style={{ display: 'none' }}
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const r = new FileReader();
                                  r.onload = () => setNewVarDefault(String(r.result || ''));
                                  r.readAsText(f, 'utf-8');
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                        </div>
                        {newVarType === 'table' || newVarType === 'dictionary' ? (
                          <>
                            <textarea
                              id="new-var-default"
                              className="sei-textarea"
                              rows={5}
                              style={{ fontFamily: 'monospace', fontSize: 11 }}
                              value={newVarDefault}
                              onChange={(e) => setNewVarDefault(e.target.value)}
                              placeholder={
                                newVarType === 'table'
                                  ? 'Simbolo,Valor,Regra\nBGIA1,320.20,BGI.F.1.VL.R5.LI\nBGIB2,208.40,BGI.F.2.VE.R4.ND'
                                  : '{"daemon":"tcp:10.0.0.1:7500","env":"QAA"}'
                              }
                            />
                            {newVarType === 'table' && (() => {
                              const tbl = parseTableData(newVarDefault);
                              if (tbl.columns.length === 0) return null;
                              return (
                                <div className="flow-var-table-preview">
                                  <table>
                                    <thead>
                                      <tr>
                                        {tbl.columns.map((c) => (
                                          <th key={c}>{c}</th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {tbl.rows.slice(0, 6).map((r, ri) => (
                                        <tr key={ri}>
                                          {tbl.columns.map((c) => (
                                            <td key={c}>{r[c]}</td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  <div style={{ fontSize: 10, color: '#64748b', padding: '2px 6px' }}>
                                    {tbl.rows.length} linha(s) • {tbl.columns.length} coluna(s)
                                  </div>
                                </div>
                              );
                            })()}
                          </>
                        ) : (
                          <input
                            id="new-var-default"
                            className="sei-input"
                            style={{ fontSize: 12 }}
                            type={newVarType === 'int' ? 'number' : 'text'}
                            value={newVarDefault}
                            onChange={(e) => setNewVarDefault(e.target.value)}
                            placeholder={
                              newVarType === 'int'
                                ? 'Ex.: 10'
                                : newVarType === 'list'
                                  ? 'Ex.: ["a","b"]'
                                  : 'Ex.: homolog'
                            }
                          />
                        )}
                      </div>

                      <div className="sei-field">
                        <label htmlFor="new-var-desc">Descrição (Opcional)</label>
                        <input
                          id="new-var-desc"
                          className="sei-input"
                          style={{ fontSize: 11.5 }}
                          value={newVarDesc}
                          onChange={(e) => setNewVarDesc(e.target.value)}
                          placeholder="Para que serve esta variável"
                        />
                      </div>

                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="sei-btn sei-btn-secondary sei-btn-sm"
                          onClick={() => setAddingVariable(false)}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="sei-btn sei-btn-primary sei-btn-sm"
                          onClick={confirmAddVariable}
                        >
                          Salvar Variável
                        </button>
                      </div>
                    </div>
                  )}

                  {variables.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                      Nenhuma variável cadastrada. Clique em <strong>Adicionar Variável</strong> para
                      criar variáveis <strong>Internas</strong>, de <strong>Input</strong> ou de{' '}
                      <strong>Output</strong>.
                    </div>
                  ) : (
                    <div className="flow-var-sections">
                      {(
                        [
                          {
                            scope: 'input' as VariableScope,
                            title: 'Input',
                            badge: 'IN',
                            emptyText: 'Nenhuma variável de Input.',
                          },
                          {
                            scope: 'internal' as VariableScope,
                            title: 'Internas',
                            badge: 'INT',
                            emptyText: 'Nenhuma variável Interna.',
                          },
                          {
                            scope: 'output' as VariableScope,
                            title: 'Output',
                            badge: 'OUT',
                            emptyText: 'Nenhuma variável de Output.',
                          },
                        ] as const
                      ).map((group) => {
                        const groupVars = variables.filter((v) => v.scope === group.scope);
                        const isCollapsed = Boolean(collapsedVarScopes[group.scope]);

                        return (
                          <div
                            key={group.scope}
                            className={`flow-var-section flow-var-section--${group.scope}`}
                          >
                            <div
                              className={`flow-var-section-header ${!isCollapsed ? 'is-open' : ''}`}
                              onClick={() =>
                                setCollapsedVarScopes((prev) => ({
                                  ...prev,
                                  [group.scope]: !prev[group.scope],
                                }))
                              }
                              title={`Expandir ou recolher variáveis de ${group.title}`}
                            >
                              <div className="flow-var-section-title">
                                {isCollapsed ? (
                                  <ChevronRight size={14} style={{ flexShrink: 0 }} />
                                ) : (
                                  <ChevronDown size={14} style={{ flexShrink: 0 }} />
                                )}
                                <span>{group.title}</span>
                                <span className="flow-var-section-count">{groupVars.length}</span>
                              </div>
                              <button
                                type="button"
                                className="flow-var-section-add"
                                title={`Adicionar variável de ${group.title}`}
                                disabled={running || addingVariable}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openAddVariableForm(group.scope);
                                }}
                              >
                                <Plus size={12} />
                              </button>
                            </div>

                            {!isCollapsed && (
                              <div className="flow-var-section-body">
                                {groupVars.length === 0 ? (
                                  <div className="flow-var-section-empty">{group.emptyText}</div>
                                ) : (
                                  groupVars.map((v) => {
                                    const isOpen = Boolean(expandedVarIds[v.id]);
                                    const scopeClass =
                                      v.scope === 'internal'
                                        ? 'flow-var-badge--internal'
                                        : v.scope === 'input'
                                          ? 'flow-var-badge--input'
                                          : 'flow-var-badge--output';
                                    const scopeShort =
                                      v.scope === 'internal' ? 'INT' : v.scope === 'input' ? 'IN' : 'OUT';

                                    return (
                                      <div key={v.id} className="flow-var-card">
                                        <div
                                          className="flow-var-card-header"
                                          onClick={() => toggleVariableExpanded(v.id)}
                                          title="Clique para expandir ou recolher"
                                        >
                                          <div className="flow-var-card-title">
                                            {isOpen ? (
                                              <ChevronDown size={14} color="#64748b" style={{ flexShrink: 0 }} />
                                            ) : (
                                              <ChevronRight size={14} color="#64748b" style={{ flexShrink: 0 }} />
                                            )}
                                            <span className="flow-var-name">{v.name || '(sem nome)'}</span>
                                          </div>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                                            <span className={`flow-var-badge ${scopeClass}`}>{scopeShort}</span>
                                            <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--muted)' }}>
                                              {v.valueType}
                                            </span>
                                            <button
                                              type="button"
                                              className="sei-btn sei-btn-danger sei-btn-sm"
                                              style={{ padding: '2px 5px' }}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                removeVariable(v.id);
                                              }}
                                              disabled={running}
                                              title="Remover variável"
                                            >
                                              <X size={11} />
                                            </button>
                                          </div>
                                        </div>

                                        {isOpen && (
                                          <div className="flow-var-card-body">
                                            <div className="sei-field">
                                              <label>Nome</label>
                                              <input
                                                className="sei-input"
                                                style={{ fontFamily: 'monospace', fontSize: 12 }}
                                                value={v.name}
                                                onChange={(e) =>
                                                  updateVariable(v.id, {
                                                    name: e.target.value.replace(/[^A-Za-z0-9_]/g, ''),
                                                  })
                                                }
                                                disabled={running}
                                              />
                                            </div>

                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                                              <div className="sei-field">
                                                <label>Escopo</label>
                                                <select
                                                  className="sei-select"
                                                  style={{ fontSize: 12, padding: '6px 8px' }}
                                                  value={v.scope}
                                                  onChange={(e) =>
                                                    updateVariable(v.id, { scope: e.target.value as VariableScope })
                                                  }
                                                  disabled={running}
                                                >
                                                  <option value="internal">Interna</option>
                                                  <option value="input">Input</option>
                                                  <option value="output">Output</option>
                                                </select>
                                              </div>
                                              <div className="sei-field">
                                                <label>Tipo</label>
                                                <select
                                                  className="sei-select"
                                                  style={{ fontSize: 12, padding: '6px 8px' }}
                                                  value={v.valueType}
                                                  onChange={(e) =>
                                                    updateVariable(v.id, {
                                                      valueType: e.target.value as VariableValueType,
                                                    })
                                                  }
                                                  disabled={running}
                                                >
                                                  <option value="string">string</option>
                                                  <option value="int">int</option>
                                                  <option value="list">list</option>
                                                  <option value="table">table (CSV / Tabela)</option>
                                                  <option value="dictionary">dictionary (Chave/Valor)</option>
                                                </select>
                                              </div>
                                            </div>

                                            <div className="sei-field">
                                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                                <label style={{ margin: 0 }}>
                                                  {v.valueType === 'table'
                                                    ? 'Dados da Tabela (CSV / JSON)'
                                                    : v.valueType === 'dictionary'
                                                      ? 'Dicionário (JSON ou chave=valor)'
                                                      : 'Valor Padrão'}
                                                </label>
                                                {v.valueType === 'table' && !running && (
                                                  <label
                                                    className="sei-btn sei-btn-secondary sei-btn-sm"
                                                    style={{ cursor: 'pointer', margin: 0, padding: '2px 7px', fontSize: 11 }}
                                                  >
                                                    <Upload size={11} />
                                                    Importar .csv
                                                    <input
                                                      type="file"
                                                      accept=".csv,.txt,.json"
                                                      style={{ display: 'none' }}
                                                      onChange={(e) => {
                                                        const f = e.target.files?.[0];
                                                        if (!f) return;
                                                        const r = new FileReader();
                                                        r.onload = () =>
                                                          updateVariable(v.id, { defaultValue: String(r.result || '') });
                                                        r.readAsText(f, 'utf-8');
                                                        e.target.value = '';
                                                      }}
                                                    />
                                                  </label>
                                                )}
                                              </div>
                                              {v.valueType === 'table' || v.valueType === 'dictionary' ? (
                                                <>
                                                  <textarea
                                                    className="sei-textarea"
                                                    rows={5}
                                                    style={{ fontFamily: 'monospace', fontSize: 11 }}
                                                    value={v.defaultValue}
                                                    onChange={(e) =>
                                                      updateVariable(v.id, { defaultValue: e.target.value })
                                                    }
                                                    placeholder={
                                                      v.valueType === 'table'
                                                        ? 'Simbolo,Valor,Regra\nBGIA1,320.20,BGI.F.1.VL.R5.LI'
                                                        : '{"chave":"valor"}'
                                                    }
                                                    disabled={running}
                                                  />
                                                  {v.valueType === 'table' && (() => {
                                                    const tbl = parseTableData(v.defaultValue);
                                                    if (tbl.columns.length === 0) return null;
                                                    return (
                                                      <div className="flow-var-table-preview">
                                                        <table>
                                                          <thead>
                                                            <tr>
                                                              {tbl.columns.map((c) => (
                                                                <th key={c}>{c}</th>
                                                              ))}
                                                            </tr>
                                                          </thead>
                                                          <tbody>
                                                            {tbl.rows.slice(0, 8).map((r, ri) => (
                                                              <tr key={ri}>
                                                                {tbl.columns.map((c) => (
                                                                  <td key={c}>{r[c]}</td>
                                                                ))}
                                                              </tr>
                                                            ))}
                                                          </tbody>
                                                        </table>
                                                        <div style={{ fontSize: 10, color: '#64748b', padding: '2px 6px' }}>
                                                          {tbl.rows.length} linha(s) • {tbl.columns.length} coluna(s) • Ex:{' '}
                                                          <code>{`{{${v.name}[0].${tbl.columns[0]}}}`}</code>
                                                        </div>
                                                      </div>
                                                    );
                                                  })()}
                                                  {v.valueType === 'dictionary' && (() => {
                                                    const dict = parseDictionaryData(v.defaultValue);
                                                    const keys = Object.keys(dict);
                                                    if (keys.length === 0) return null;
                                                    return (
                                                      <div style={{ fontSize: 10.5, color: '#475569', marginTop: 4 }}>
                                                        {keys.length} chave(s):{' '}
                                                        <code>{`{{${v.name}.${keys[0]}}}`}</code>
                                                      </div>
                                                    );
                                                  })()}
                                                </>
                                              ) : (
                                                <input
                                                  className="sei-input"
                                                  style={{ fontSize: 12 }}
                                                  type={v.valueType === 'int' ? 'number' : 'text'}
                                                  value={v.defaultValue}
                                                  onChange={(e) =>
                                                    updateVariable(v.id, { defaultValue: e.target.value })
                                                  }
                                                  placeholder={
                                                    v.valueType === 'int'
                                                      ? 'Ex.: 10'
                                                      : v.valueType === 'list'
                                                        ? 'Ex.: ["a","b"]'
                                                        : 'Opcional'
                                                  }
                                                  disabled={running}
                                                />
                                              )}
                                            </div>

                                            <div className="sei-field">
                                              <label>Descrição</label>
                                              <input
                                                className="sei-input"
                                                style={{ fontSize: 11.5 }}
                                                value={v.description}
                                                onChange={(e) =>
                                                  updateVariable(v.id, { description: e.target.value })
                                                }
                                                placeholder="Descrição (opcional)"
                                                disabled={running}
                                              />
                                            </div>

                                            {capturedOutputs[v.name] !== undefined && (
                                              <div className="flow-var-captured">
                                                Valor: {v.name}={capturedOutputs[v.name]}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="sei-card-header" style={{ marginBottom: 0 }}>
                    <h2 className="sei-card-title">
                      {selectedNode
                        ? `${t('inspector.prefix')} ${t(`node.${selectedNode.kind}.title`)}`
                        : t('inspector.none')}
                    </h2>
                  </div>

                  {!selectedNode ? (
                    <div className="sei-alert sei-alert-info" style={{ fontSize: 12.5 }}>
                      Clique em um nó no canvas para editar seus parâmetros. Para ligar dois nós, arraste a
                      bolinha direita de um nó até o outro.
                    </div>
                  ) : (
                    <>
                      <div className="sei-field">
                        <label htmlFor="node-label">Título do Nó</label>
                        <input
                          id="node-label"
                          className="sei-input"
                          type="text"
                          value={selectedNode.label}
                          onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })}
                        />
                      </div>

                      {selectedNode.kind === 'loop' ? (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-loop-name">Nome do Loop (usado pelo Break)</label>
                            <input
                              id="node-loop-name"
                              className="sei-input"
                              type="text"
                              value={selectedNode.loopName}
                              onChange={(e) => updateNode(selectedNode.id, { loopName: e.target.value })}
                              placeholder="Ex.: Loop_Validacao_BGI"
                            />
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-loop-mode">Tipo de Repetição</label>
                            <select
                              id="node-loop-mode"
                              className="sei-select"
                              value={selectedNode.loopMode}
                              onChange={(e) =>
                                updateNode(selectedNode.id, {
                                  loopMode: e.target.value as LoopMode,
                                  sourceVariableName: '',
                                })
                              }
                            >
                              <option value="table">Para cada linha na Tabela (table)</option>
                              <option value="list">Para cada item na Lista (list)</option>
                              <option value="dictionary">Para cada chave no Dicionário (dictionary)</option>
                              <option value="times">Repetir N vezes</option>
                            </select>
                          </div>

                          {selectedNode.loopMode === 'times' ? (
                            <div className="sei-field">
                              <label htmlFor="node-loop-times">Quantidade de Repetições</label>
                              <input
                                id="node-loop-times"
                                className="sei-input"
                                type="number"
                                min={1}
                                max={10000}
                                value={selectedNode.timesCount ?? 3}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { timesCount: Number(e.target.value) || 1 })
                                }
                              />
                            </div>
                          ) : (
                            <div className="sei-field">
                              <label htmlFor="node-loop-source">
                                Variável de Origem ({selectedNode.loopMode})
                              </label>
                              <select
                                id="node-loop-source"
                                className="sei-select"
                                value={selectedNode.sourceVariableName}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { sourceVariableName: e.target.value })
                                }
                              >
                                <option value="">Selecione uma variável {selectedNode.loopMode}...</option>
                                {variables
                                  .filter((v) => v.name.trim() && v.valueType === selectedNode.loopMode)
                                  .map((v) => (
                                    <option key={v.id} value={v.name.trim()}>
                                      {v.name.trim()} ({v.scope} • {v.valueType})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}

                          <div className="sei-field">
                            <label htmlFor="node-loop-item">Nome da variável da linha/item atual</label>
                            <input
                              id="node-loop-item"
                              className="sei-input"
                              style={{ fontFamily: 'monospace', fontSize: 12 }}
                              value={selectedNode.itemVariableName}
                              onChange={(e) =>
                                updateNode(selectedNode.id, {
                                  itemVariableName: e.target.value.replace(/[^A-Za-z0-9_]/g, ''),
                                })
                              }
                              placeholder="row"
                            />
                            <div style={{ fontSize: 11, color: '#475569', marginTop: 5, lineHeight: 1.5 }}>
                              {selectedNode.loopMode === 'table' ? (
                                <>
                                  Dentro do Loop, acesse colunas com{' '}
                                  <code>{`{{${selectedNode.itemVariableName || 'row'}.Simbolo}}`}</code>,{' '}
                                  <code>{`{{${selectedNode.itemVariableName || 'row'}.Valor}}`}</code>, índice com{' '}
                                  <code>{`{{${selectedNode.itemVariableName || 'row'}_index}}`}</code>.
                                </>
                              ) : selectedNode.loopMode === 'dictionary' ? (
                                <>
                                  Use <code>{`{{${selectedNode.itemVariableName || 'row'}.key}}`}</code> e{' '}
                                  <code>{`{{${selectedNode.itemVariableName || 'row'}.value}}`}</code>.
                                </>
                              ) : (
                                <>
                                  Use <code>{`{{${selectedNode.itemVariableName || 'row'}}}`}</code> e{' '}
                                  <code>{`{{${selectedNode.itemVariableName || 'row'}_index}}`}</code>.
                                </>
                              )}
                            </div>
                          </div>
                        </>
                      ) : selectedNode.kind === 'break' ? (() => {
                        const enclosing = getEnclosingLoops(selectedNode.id, nodes, edges);
                        return (
                          <>
                            {enclosing.length === 0 ? (
                              <div className="sei-alert sei-alert-error" style={{ fontSize: 12 }}>
                                Este nó Break não está dentro de nenhum Loop. Remova-o ou mova-o para dentro de um Loop.
                              </div>
                            ) : (
                              <div className="sei-field">
                                <label htmlFor="node-break-target">Qual Loop interromper?</label>
                                <select
                                  id="node-break-target"
                                  className="sei-select"
                                  value={selectedNode.targetLoopId}
                                  onChange={(e) =>
                                    updateNode(selectedNode.id, { targetLoopId: e.target.value })
                                  }
                                >
                                  {enclosing.map((lp, idx) => (
                                    <option key={lp.id} value={lp.id}>
                                      {lp.loopName || lp.label}
                                      {idx === 0 ? ' (mais interno)' : ''}
                                    </option>
                                  ))}
                                </select>
                                <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                                  Ao executar este nó, o Loop selecionado é encerrado imediatamente e o fluxo segue para o próximo passo após ele.
                                </div>
                              </div>
                            )}
                          </>
                        );
                      })() : selectedNode.kind === 'delay' ? (
                        <>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div className="sei-field">
                              <label htmlFor="node-delay-duration">Tempo de Espera</label>
                              <input
                                id="node-delay-duration"
                                className="sei-input"
                                type="number"
                                min={0}
                                step="any"
                                value={selectedNode.duration}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { duration: Math.max(0, Number(e.target.value) || 0) })
                                }
                              />
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-delay-unit">Unidade</label>
                              <select
                                id="node-delay-unit"
                                className="sei-select"
                                value={selectedNode.unit}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, {
                                    unit: e.target.value as 'seconds' | 'milliseconds',
                                  })
                                }
                              >
                                <option value="seconds">Segundos (s)</option>
                                <option value="milliseconds">Milissegundos (ms)</option>
                              </select>
                            </div>
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>
                            Pausa a execução pelo tempo configurado antes de seguir para o próximo nó. Pode ser interrompido a qualquer momento clicando em <strong>Stop</strong>.
                          </div>
                        </>
                      ) : selectedNode.kind === 'log' ? (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-log-agent">API Agente (Opcional)</label>
                            <select
                              id="node-log-agent"
                              className="sei-select"
                              value={selectedNode.selectedAgentId ?? ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { selectedAgentId: e.target.value })
                              }
                            >
                              <option value="">Automático (mesmo agente do fluxo)</option>
                              {agents.map((agent) => (
                                <option key={agent.id} value={agent.id}>
                                  {agent.name} ({agent.url}
                                  {agent.port ? `:${agent.port}` : ''})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-log-path">Caminho do Log (Linux ou Windows)</label>
                            <input
                              id="node-log-path"
                              className="sei-input"
                              type="text"
                              value={selectedNode.logPath}
                              onChange={(e) => updateNode(selectedNode.id, { logPath: e.target.value })}
                              placeholder="/tmp/app.log ou C:\temp\app.log"
                            />
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-log-mode">Modo de Escrita</label>
                            <select
                              id="node-log-mode"
                              className="sei-select"
                              value={selectedNode.logMode}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { logMode: e.target.value as LogMode })
                              }
                            >
                              <option value="append">Acrescentar ao final (&gt;&gt;)</option>
                              <option value="overwrite">Sobrescrever arquivo (&gt;)</option>
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-log-message">Conteúdo a Escrever no Log</label>
                            <textarea
                              id="node-log-message"
                              className="sei-textarea"
                              style={{
                                minHeight: 96,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                fontSize: 12,
                              }}
                              value={selectedNode.message ?? ''}
                              onChange={(e) => updateNode(selectedNode.id, { message: e.target.value })}
                              placeholder="Ex.: Resultado: {{VAR_1}}&#10;Use {{NOME_VARIAVEL}} para inserir variáveis do fluxo"
                            />
                            {variables.filter((v) => v.name.trim()).length > 0 && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                {variables
                                  .filter((v) => v.name.trim())
                                  .map((v) => (
                                    <button
                                      key={v.id}
                                      type="button"
                                      className="sei-btn sei-btn-secondary sei-btn-sm"
                                      style={{
                                        padding: '2px 6px',
                                        fontSize: 11,
                                        fontFamily: 'monospace',
                                      }}
                                      onClick={() =>
                                        updateNode(selectedNode.id, {
                                          message: `${selectedNode.message ?? ''}{{${v.name.trim()}}}`,
                                        })
                                      }
                                      title="Clique para inserir no texto do log"
                                    >
                                      + {`{{${v.name.trim()}}}`}
                                    </button>
                                  ))}
                              </div>
                            )}
                          </div>
                        </>
                      ) : selectedNode.kind === 'step' ? (
                        <>
                          <div className="sei-alert sei-alert-info" style={{ fontSize: 12 }}>
                            O nó <strong>Step</strong> agrupa e organiza etapas do fluxo (igual ao Automation Anywhere), sem alterar os dados.
                          </div>
                          <div className="sei-field">
                            <label htmlFor="node-step-desc">Descrição da Etapa (opcional)</label>
                            <textarea
                              id="node-step-desc"
                              className="sei-textarea"
                              rows={3}
                              value={selectedNode.description || ''}
                              onChange={(e) => updateNode(selectedNode.id, { description: e.target.value })}
                              placeholder="Ex.: Limpeza das tabelas Oracle antes do envio de massa"
                            />
                          </div>
                        </>
                      ) : selectedNode.kind === 'subflow' ? (() => {
                        const availableTargets = savedWorkflows.filter((w) => w.id !== currentWorkflowId);
                        const chosenWf = savedWorkflows.find((w) => w.id === selectedNode.targetWorkflowId);
                        const subGraph = chosenWf ? parseWorkflowGraph(chosenWf.nodesJson) : null;
                        const subInputs = subGraph
                          ? subGraph.variables.filter((v) => v.scope === 'input' && v.name.trim())
                          : [];
                        const subOutputs = subGraph
                          ? subGraph.variables.filter((v) => v.scope === 'output' && v.name.trim())
                          : [];

                        return (
                          <>
                            <div className="sei-field">
                              <label htmlFor="node-subflow-target">Fluxo a ser chamado</label>
                              <select
                                id="node-subflow-target"
                                className="sei-select"
                                value={selectedNode.targetWorkflowId}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  const nextWf = savedWorkflows.find((w) => w.id === nextId);
                                  const nextInputs: Record<string, string> = {};
                                  if (nextWf) {
                                    const g = parseWorkflowGraph(nextWf.nodesJson);
                                    for (const iv of g.variables) {
                                      if (iv.scope === 'input' && iv.name.trim()) {
                                        nextInputs[iv.name.trim()] =
                                          selectedNode.inputValues?.[iv.name.trim()] ?? iv.defaultValue ?? '';
                                      }
                                    }
                                  }
                                  updateNode(selectedNode.id, {
                                    targetWorkflowId: nextId,
                                    label: nextWf ? nextWf.name : t('node.subflow.title'),
                                    inputValues: nextInputs,
                                    outputMappings: {},
                                  });
                                }}
                              >
                                <option value="">Selecione um workflow salvo...</option>
                                {availableTargets.map((w) => (
                                  <option key={w.id} value={w.id}>
                                    {w.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {chosenWf && (
                              <>
                                <div
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 8,
                                    padding: 10,
                                    background: '#f8fafc',
                                    display: 'grid',
                                    gap: 8,
                                  }}
                                >
                                  <strong style={{ fontSize: 12, color: '#003366' }}>
                                    Variáveis de Input ({subInputs.length})
                                  </strong>
                                  {subInputs.length === 0 ? (
                                    <div style={{ fontSize: 12, color: '#64748b' }}>
                                      Este fluxo não possui variáveis de <code>Input</code> declaradas.
                                    </div>
                                  ) : (
                                    subInputs.map((iv) => {
                                      const vName = iv.name.trim();
                                      return (
                                        <div key={iv.id} className="sei-field">
                                          <label>
                                            {vName}{' '}
                                            <span style={{ fontWeight: 400, color: '#64748b' }}>
                                              ({iv.valueType} • aceita {'{{VAR}}'})
                                            </span>
                                          </label>
                                          <input
                                            className="sei-input"
                                            type="text"
                                            value={selectedNode.inputValues?.[vName] ?? ''}
                                            onChange={(e) =>
                                              updateNode(selectedNode.id, {
                                                inputValues: {
                                                  ...(selectedNode.inputValues || {}),
                                                  [vName]: e.target.value,
                                                },
                                              })
                                            }
                                            placeholder={iv.defaultValue || `Valor ou {{VARIAVEL}}`}
                                          />
                                        </div>
                                      );
                                    })
                                  )}
                                </div>

                                <div
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 8,
                                    padding: 10,
                                    background: '#f8fafc',
                                    display: 'grid',
                                    gap: 8,
                                  }}
                                >
                                  <strong style={{ fontSize: 12, color: '#15803d' }}>
                                    Mapeamento de Outputs ({subOutputs.length})
                                  </strong>
                                  {subOutputs.length === 0 ? (
                                    <div style={{ fontSize: 12, color: '#64748b' }}>
                                      Este fluxo não expõe variáveis de <code>Output</code>.
                                    </div>
                                  ) : (
                                    subOutputs.map((ov) => {
                                      const oName = ov.name.trim();
                                      return (
                                        <div key={ov.id} className="sei-field">
                                          <label>
                                            Output <code>{oName}</code> → salvar na variável do fluxo atual
                                          </label>
                                          <select
                                            className="sei-select"
                                            value={selectedNode.outputMappings?.[oName] || ''}
                                            onChange={(e) =>
                                              updateNode(selectedNode.id, {
                                                outputMappings: {
                                                  ...(selectedNode.outputMappings || {}),
                                                  [oName]: e.target.value,
                                                },
                                              })
                                            }
                                          >
                                            <option value="">Ignorar este output</option>
                                            {variables
                                              .filter((v) => v.name.trim())
                                              .map((v) => (
                                                <option key={v.id} value={v.name.trim()}>
                                                  {v.name.trim()} ({v.scope} • {v.valueType})
                                                </option>
                                              ))}
                                          </select>
                                        </div>
                                      );
                                    })
                                  )}
                                </div>
                              </>
                            )}
                          </>
                        );
                      })() : selectedNode.kind === 'try_catch' ? (
                        <>
                          <div className="sei-alert sei-alert-info" style={{ fontSize: 12 }}>
                            Ligue a saída verde <strong>Try</strong> nos nós que deseja proteger e a saída vermelha{' '}
                            <strong>Catch</strong> nos nós que devem rodar caso algum nó do Try falhe.
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tc-errvar">Variável para Mensagem de Erro (opcional)</label>
                            <select
                              id="node-tc-errvar"
                              className="sei-select"
                              value={selectedNode.errorVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { errorVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar mensagem de erro</option>
                              {variables
                                .filter((v) => v.name.trim())
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • {v.valueType})
                                  </option>
                                ))}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tc-nodevar">Variável para Nome do Nó que Falhou (opcional)</label>
                            <select
                              id="node-tc-nodevar"
                              className="sei-select"
                              value={selectedNode.failedNodeVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { failedNodeVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar nome do nó</option>
                              {variables
                                .filter((v) => v.name.trim())
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • {v.valueType})
                                  </option>
                                ))}
                            </select>
                          </div>

                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(selectedNode.failExecutionOnCatch)}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { failExecutionOnCatch: e.target.checked })
                              }
                            />
                            Marcar execução como FAILED no histórico mesmo após executar o Catch
                          </label>
                        </>
                      ) : selectedNode.kind === 'assert' ? (
                        <>
                          {selectedNode.conditions.length > 1 && (
                            <div className="sei-field">
                              <label htmlFor="node-assert-combinator">Combinador das Asserções</label>
                              <select
                                id="node-assert-combinator"
                                className="sei-select"
                                value={selectedNode.combinator ?? 'AND'}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { combinator: e.target.value as IfCombinator })
                                }
                              >
                                <option value="AND">AND (todas devem passar)</option>
                                <option value="OR">OR (pelo menos uma deve passar)</option>
                              </select>
                            </div>
                          )}

                          {selectedNode.conditions.map((rule, rIdx) => {
                            const updateRule = (patch: Partial<IfConditionRule>) => {
                              const next = selectedNode.conditions.map((r) =>
                                r.id === rule.id ? { ...r, ...patch } : r
                              );
                              updateNode(selectedNode.id, { conditions: next });
                            };
                            const removeRule = () => {
                              if (selectedNode.conditions.length <= 1) return;
                              updateNode(selectedNode.id, {
                                conditions: selectedNode.conditions.filter((r) => r.id !== rule.id),
                              });
                            };

                            return (
                              <div
                                key={rule.id}
                                style={{
                                  border: '1px solid #cbd5e1',
                                  borderRadius: 8,
                                  padding: 10,
                                  background: '#f8fafc',
                                  display: 'grid',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <strong style={{ fontSize: 12, color: '#003366' }}>Asserção #{rIdx + 1}</strong>
                                  {selectedNode.conditions.length > 1 && (
                                    <button
                                      type="button"
                                      className="sei-btn sei-btn-secondary sei-btn-sm"
                                      style={{ padding: '2px 6px', color: '#dc2626' }}
                                      onClick={removeRule}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  )}
                                </div>

                                <div className="sei-field">
                                  <label>Tipo de Validação</label>
                                  <select
                                    className="sei-select"
                                    value={rule.conditionType}
                                    onChange={(e) =>
                                      updateRule({ conditionType: e.target.value as IfConditionType })
                                    }
                                  >
                                    <optgroup label="Texto / String">
                                      <option value="STRING_EQUALS">Texto igual a (==)</option>
                                      <option value="STRING_NOT_EQUALS">Texto diferente de (!=)</option>
                                      <option value="STRING_CONTAINS">Texto contém</option>
                                      <option value="STRING_NOT_CONTAINS">Texto não contém</option>
                                      <option value="STRING_STARTS_WITH">Começa com</option>
                                      <option value="STRING_ENDS_WITH">Termina com</option>
                                      <option value="IS_EMPTY">Está vazio</option>
                                      <option value="IS_NOT_EMPTY">Não está vazio</option>
                                    </optgroup>
                                    <optgroup label="Números (Int / Decimal)">
                                      <option value="INT_EQUALS">Número igual a (==)</option>
                                      <option value="INT_NOT_EQUALS">Número diferente de (!=)</option>
                                      <option value="INT_GREATER_THAN">Maior que (&gt;)</option>
                                      <option value="INT_GREATER_OR_EQUAL">Maior ou igual (&gt;=)</option>
                                      <option value="INT_LESS_THAN">Menor que (&lt;)</option>
                                      <option value="INT_LESS_OR_EQUAL">Menor ou igual (&lt;=)</option>
                                    </optgroup>
                                    <optgroup label="Listas">
                                      <option value="LIST_LEN_EQUALS">Tamanho da lista igual a (==)</option>
                                      <option value="LIST_LEN_GREATER_THAN">Tamanho da lista maior que (&gt;)</option>
                                      <option value="LIST_LEN_LESS_THAN">Tamanho da lista menor que (&lt;)</option>
                                      <option value="LIST_IS_EMPTY">Lista está vazia</option>
                                      <option value="LIST_IS_NOT_EMPTY">Lista não está vazia</option>
                                    </optgroup>
                                    <optgroup label="Ações de Arquivo">
                                      <option value="FILE_EXISTS">Arquivo / Pasta existe</option>
                                      <option value="FILE_NOT_EXISTS">Arquivo / Pasta NÃO existe</option>
                                    </optgroup>
                                  </select>
                                </div>

                                <div className="sei-field">
                                  <label>
                                    {isFileCondition(rule.conditionType)
                                      ? 'Caminho do Arquivo / Pasta (aceita {{VAR}})'
                                      : 'Valor Atual / Variável (aceita {{VAR}})'}
                                  </label>
                                  <input
                                    className="sei-input"
                                    type="text"
                                    value={rule.leftValue}
                                    onChange={(e) => updateRule({ leftValue: e.target.value })}
                                    placeholder="{{MINHA_VAR}}"
                                  />
                                </div>

                                {!isUnaryCondition(rule.conditionType) && (
                                  <div className="sei-field">
                                    <label>Valor Esperado (aceita {'{{VAR}}'})</label>
                                    <input
                                      className="sei-input"
                                      type="text"
                                      value={rule.rightValue}
                                      onChange={(e) => updateRule({ rightValue: e.target.value })}
                                      placeholder="Ex.: 200 ou {{ESPERADO}}"
                                    />
                                  </div>
                                )}

                                {isFileCondition(rule.conditionType) && (
                                  <div className="sei-field">
                                    <label>Agente para checar arquivo</label>
                                    <select
                                      className="sei-select"
                                      value={rule.selectedAgentId || ''}
                                      onChange={(e) => updateRule({ selectedAgentId: e.target.value })}
                                    >
                                      <option value="">Automático (primeiro agente ativo)</option>
                                      {agents.map((a) => (
                                        <option key={a.id} value={a.id}>
                                          {a.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            className="sei-btn sei-btn-secondary sei-btn-sm"
                            onClick={() =>
                              updateNode(selectedNode.id, {
                                conditions: [
                                  ...selectedNode.conditions,
                                  {
                                    id: createId(),
                                    conditionType: 'STRING_EQUALS',
                                    leftValue: '',
                                    rightValue: '',
                                    selectedAgentId: agents[0]?.id ?? '',
                                  },
                                ],
                              })
                            }
                          >
                            <Plus size={13} />
                            Adicionar Asserção
                          </button>

                          {variables.filter((v) => v.name.trim()).length > 0 && (
                            <div style={{ fontSize: 11.5, color: '#475569' }}>
                              Variáveis disponíveis:{' '}
                              {variables
                                .filter((v) => v.name.trim())
                                .map((v) => `{{${v.name.trim()}}}`)
                                .join(', ')}
                            </div>
                          )}

                          <div className="sei-field">
                            <label htmlFor="node-assert-msg">Mensagem de falha personalizada (opcional, aceita {'{{VAR}}'})</label>
                            <input
                              id="node-assert-msg"
                              className="sei-input"
                              type="text"
                              value={selectedNode.failureMessage || ''}
                              onChange={(e) => updateNode(selectedNode.id, { failureMessage: e.target.value })}
                              placeholder="Ex.: Esperava status 200, mas retornou {{HTTP_STATUS}}"
                            />
                          </div>

                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={selectedNode.stopOnFail !== false}
                              onChange={(e) => updateNode(selectedNode.id, { stopOnFail: e.target.checked })}
                            />
                            Parar fluxo e marcar execução como FAILED se falhar
                          </label>

                          <div className="sei-field">
                            <label htmlFor="node-assert-outvar">Salvar resultado (PASS/FAIL) na variável (opcional)</label>
                            <select
                              id="node-assert-outvar"
                              className="sei-select"
                              value={selectedNode.outputVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { outputVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar</option>
                              {variables
                                .filter((v) => v.name.trim())
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • {v.valueType})
                                  </option>
                                ))}
                            </select>
                          </div>
                        </>
                      ) : selectedNode.kind === 'db' ? (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-db-conn">Conexão de Banco</label>
                            <select
                              id="node-db-conn"
                              className="sei-select"
                              value={selectedNode.connectionId}
                              onChange={(e) => updateNode(selectedNode.id, { connectionId: e.target.value })}
                            >
                              <option value="">Selecione uma conexão salva...</option>
                              {dbConnections.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name} ({c.dbType})
                                </option>
                              ))}
                            </select>
                            {dbConnections.length === 0 && (
                              <div style={{ fontSize: 11.5, color: '#b45309', marginTop: 4 }}>
                                Cadastre conexões no menu "Bancos de Dados".
                              </div>
                            )}
                          </div>

                          <div className="sei-field">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <label htmlFor="node-db-query" style={{ margin: 0 }}>
                                Query SQL (aceita {'{{VARIAVEL}}'})
                              </label>
                              <button
                                type="button"
                                className="sei-btn sei-btn-primary sei-btn-sm"
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                                onClick={() => {
                                  setSqlTestOutput(null);
                                  setSqlEditorNodeId(selectedNode.id);
                                }}
                              >
                                <Code2 size={13} />
                                Abrir Editor SQL
                              </button>
                            </div>
                            <textarea
                              id="node-db-query"
                              className="sei-textarea"
                              rows={5}
                              style={{ fontFamily: 'monospace', fontSize: 12 }}
                              value={selectedNode.query}
                              onChange={(e) => updateNode(selectedNode.id, { query: e.target.value })}
                              placeholder="Ex.: DELETE FROM tabela WHERE id IN ({{seq_ids}});"
                            />
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                              Suporta múltiplos comandos separados por <code>;</code> (executados em sequência na mesma transação).
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div className="sei-field">
                              <label htmlFor="node-db-timeout">Timeout (s)</label>
                              <input
                                id="node-db-timeout"
                                className="sei-input"
                                type="number"
                                min={1}
                                max={300}
                                value={selectedNode.timeoutSeconds}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { timeoutSeconds: Number(e.target.value) || 30 })
                                }
                              />
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-db-maxrows">Máx. linhas (SELECT)</label>
                              <input
                                id="node-db-maxrows"
                                className="sei-input"
                                type="number"
                                min={1}
                                max={5000}
                                value={selectedNode.maxRows}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { maxRows: Number(e.target.value) || 500 })
                                }
                              />
                            </div>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-db-outvar">Salvar resultado na variável (somente Table, opcional)</label>
                            <select
                              id="node-db-outvar"
                              className="sei-select"
                              value={selectedNode.outputVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { outputVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar resultado (ex.: apenas INSERT/DELETE)</option>
                              {variables
                                .filter((v) => v.name.trim() && v.valueType === 'table')
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • table)
                                  </option>
                                ))}
                            </select>
                            {variables.filter((v) => v.name.trim() && v.valueType === 'table').length === 0 && (
                              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                                <span>Crie uma variável do tipo <strong>table</strong> para armazenar o resultado.</span>
                                <button
                                  type="button"
                                  className="sei-btn sei-btn-secondary sei-btn-sm"
                                  style={{ padding: '2px 7px', fontSize: 11, whiteSpace: 'nowrap' }}
                                  onClick={() => {
                                    const nextNum = variables.length + 1;
                                    setNewVarName(`TBL_${nextNum}`);
                                    setNewVarScope('internal');
                                    setNewVarType('table');
                                    setNewVarDefault('');
                                    setNewVarDesc('');
                                    setAddingVariable(true);
                                    setInspectorTab('variables');
                                  }}
                                >
                                  + Criar Table
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-db-countvar">Salvar qtd. linhas / afetadas (opcional, int)</label>
                            <select
                              id="node-db-countvar"
                              className="sei-select"
                              value={selectedNode.rowCountVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { rowCountVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar contagem</option>
                              {variables
                                .filter((v) => v.name.trim() && v.valueType === 'int')
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • int)
                                  </option>
                                ))}
                            </select>
                          </div>
                        </>
                      ) : selectedNode.kind === 'tibco' ? (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-tibco-agent">Agente (onde está o TIBCO RV)</label>
                            <select
                              id="node-tibco-agent"
                              className="sei-select"
                              value={selectedNode.selectedAgentId}
                              onChange={(e) => updateNode(selectedNode.id, { selectedAgentId: e.target.value })}
                            >
                              <option value="">Selecione um agente...</option>
                              {agents.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name} ({a.url}{a.port ? `:${a.port}` : ''})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tibco-template">Template de Mensagem TIBCO</label>
                            <select
                              id="node-tibco-template"
                              className="sei-select"
                              value={selectedNode.templateId}
                              onChange={(e) => updateNode(selectedNode.id, { templateId: e.target.value })}
                            >
                              <option value="">Selecione um template salvo...</option>
                              {tibcoTemplates.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                            {tibcoTemplates.length === 0 && (
                              <div style={{ fontSize: 11.5, color: '#b45309', marginTop: 4 }}>
                                Cadastre seus templates JSON no menu "Templates TIBCO".
                              </div>
                            )}
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tibco-csv-source">Origem da Massa (CSV subject;mensagem)</label>
                            <select
                              id="node-tibco-csv-source"
                              className="sei-select"
                              value={selectedNode.csvSource}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { csvSource: e.target.value as 'path' | 'content' })
                              }
                            >
                              <option value="path">Caminho no servidor do agente</option>
                              <option value="content">Upload / Conteúdo CSV direto</option>
                            </select>
                          </div>

                          {selectedNode.csvSource === 'path' ? (
                            <div className="sei-field">
                              <label htmlFor="node-tibco-csv-path">Caminho do CSV no servidor</label>
                              <input
                                id="node-tibco-csv-path"
                                className="sei-input"
                                type="text"
                                value={selectedNode.csvPath}
                                onChange={(e) => updateNode(selectedNode.id, { csvPath: e.target.value })}
                                placeholder="/apps/massa/bgiMediaPondVwap.csv"
                              />
                            </div>
                          ) : (
                            <div className="sei-field">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                <label htmlFor="node-tibco-csv-content" style={{ margin: 0 }}>
                                  Conteúdo CSV (subject;mensagem)
                                </label>
                                <label className="sei-btn sei-btn-secondary sei-btn-sm" style={{ cursor: 'pointer', margin: 0, padding: '2px 8px' }}>
                                  <Upload size={12} />
                                  Carregar .csv
                                  <input
                                    type="file"
                                    accept=".csv,.txt"
                                    style={{ display: 'none' }}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const r = new FileReader();
                                      r.onload = () =>
                                        updateNode(selectedNode.id, { csvContent: String(r.result || '') });
                                      r.readAsText(f, 'utf-8');
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                              <textarea
                                id="node-tibco-csv-content"
                                className="sei-textarea"
                                rows={5}
                                style={{ fontFamily: 'monospace', fontSize: 11.5 }}
                                value={selectedNode.csvContent}
                                onChange={(e) => updateNode(selectedNode.id, { csvContent: e.target.value })}
                                placeholder={'subject;mensagem\nV2.GPS...;8=FIXT.1.1|...'}
                              />
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div className="sei-field">
                              <label htmlFor="node-tibco-daemon">Daemon (opcional)</label>
                              <input
                                id="node-tibco-daemon"
                                className="sei-input"
                                type="text"
                                value={selectedNode.daemon || ''}
                                onChange={(e) => updateNode(selectedNode.id, { daemon: e.target.value })}
                                placeholder="tcp:10.x.x.x:7500"
                              />
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-tibco-service">Service (opcional)</label>
                              <input
                                id="node-tibco-service"
                                className="sei-input"
                                type="text"
                                value={selectedNode.service || ''}
                                onChange={(e) => updateNode(selectedNode.id, { service: e.target.value })}
                                placeholder="7500"
                              />
                            </div>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tibco-network">Network (opcional)</label>
                            <input
                              id="node-tibco-network"
                              className="sei-input"
                              type="text"
                              value={selectedNode.network || ''}
                              onChange={(e) => updateNode(selectedNode.id, { network: e.target.value })}
                              placeholder="Ex.: em3;239.x.x.x (ou {{network_tibco}})"
                            />
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tibco-lib">Caminho lib/pasta TIBCO no agente (opcional)</label>
                            <input
                              id="node-tibco-lib"
                              className="sei-input"
                              type="text"
                              value={selectedNode.tibrvLibPath || ''}
                              onChange={(e) => updateNode(selectedNode.id, { tibrvLibPath: e.target.value })}
                              placeholder="Usa TIBRV_LIB_PATH do agente se vazio"
                            />
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                            <div className="sei-field">
                              <label htmlFor="node-tibco-date">@DATE@ (opcional)</label>
                              <input
                                id="node-tibco-date"
                                className="sei-input"
                                type="text"
                                value={selectedNode.baseDate || ''}
                                onChange={(e) => updateNode(selectedNode.id, { baseDate: e.target.value })}
                                placeholder="YYYYMMDD (hoje)"
                              />
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-tibco-delay">Delay (ms)</label>
                              <input
                                id="node-tibco-delay"
                                className="sei-input"
                                type="number"
                                min={0}
                                value={selectedNode.delayMs ?? 0}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { delayMs: Number(e.target.value) || 0 })
                                }
                              />
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={selectedNode.fixPipeToSoh !== false}
                                onChange={(e) => updateNode(selectedNode.id, { fixPipeToSoh: e.target.checked })}
                              />
                              Converter <code>|</code> para SOH (<code>\x01</code>) em tags FIX
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={Boolean(selectedNode.dryRun)}
                                onChange={(e) => updateNode(selectedNode.id, { dryRun: e.target.checked })}
                              />
                              Modo Simulação (Dry-Run — não envia para o TIBCO)
                            </label>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-tibco-outvar">Salvar resultado na variável (opcional)</label>
                            <select
                              id="node-tibco-outvar"
                              className="sei-select"
                              value={selectedNode.outputVariableName || ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { outputVariableName: e.target.value })
                              }
                            >
                              <option value="">Não salvar em variável</option>
                              {variables
                                .filter((v) => v.name.trim())
                                .map((v) => (
                                  <option key={v.id} value={v.name.trim()}>
                                    {v.name.trim()} ({v.scope} • {v.valueType})
                                  </option>
                                ))}
                            </select>
                          </div>
                        </>
                      ) : selectedNode.kind === 'http' ? (
                        <>
                          <div style={{ display: 'grid', gridTemplateColumns: '105px 1fr', gap: 8 }}>
                            <div className="sei-field">
                              <label htmlFor="node-http-method">Método</label>
                              <select
                                id="node-http-method"
                                className="sei-select"
                                value={selectedNode.method}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { method: e.target.value as HttpMethod })
                                }
                              >
                                <option value="GET">GET</option>
                                <option value="POST">POST</option>
                                <option value="PUT">PUT</option>
                                <option value="PATCH">PATCH</option>
                                <option value="DELETE">DELETE</option>
                              </select>
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-http-timeout">Timeout (s)</label>
                              <input
                                id="node-http-timeout"
                                className="sei-input"
                                type="number"
                                min={1}
                                max={120}
                                value={selectedNode.timeoutSeconds}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, {
                                    timeoutSeconds: Number(e.target.value) || 30,
                                  })
                                }
                              />
                            </div>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-http-url">URL da API</label>
                            <input
                              id="node-http-url"
                              className="sei-input"
                              type="text"
                              value={selectedNode.url}
                              onChange={(e) => updateNode(selectedNode.id, { url: e.target.value })}
                              placeholder="https://api.exemplo.com/v1/recurso"
                            />
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-http-headers">Headers (JSON opcional)</label>
                            <textarea
                              id="node-http-headers"
                              className="sei-textarea"
                              style={{
                                minHeight: 62,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                fontSize: 11.5,
                              }}
                              value={selectedNode.headersJson}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { headersJson: e.target.value })
                              }
                              placeholder='{"Authorization": "Bearer {{TOKEN}}"}'
                            />
                          </div>

                          {selectedNode.method !== 'GET' && (
                            <div className="sei-field">
                              <label htmlFor="node-http-body">Body (JSON / Texto)</label>
                              <textarea
                                id="node-http-body"
                                className="sei-textarea"
                                style={{
                                  minHeight: 80,
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                  fontSize: 11.5,
                                }}
                                value={selectedNode.body}
                                onChange={(e) => updateNode(selectedNode.id, { body: e.target.value })}
                                placeholder='{"chave": "{{VALOR}}"}'
                              />
                            </div>
                          )}

                          <div className="sei-field">
                            <label htmlFor="node-http-response-var">Salvar Response na Variável</label>
                            <select
                              id="node-http-response-var"
                              className="sei-select"
                              value={selectedNode.responseVariableName ?? ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { responseVariableName: e.target.value })
                              }
                            >
                              <option value="">-- Não salvar response --</option>
                              {variables.some((v) => v.scope === 'internal' && v.name.trim()) && (
                                <optgroup label="Variáveis Internas do Fluxo">
                                  {variables
                                    .filter((v) => v.scope === 'internal' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Interna • {v.valueType})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              {variables.some((v) => v.scope === 'output' && v.name.trim()) && (
                                <optgroup label="Variáveis de Output">
                                  {variables
                                    .filter((v) => v.scope === 'output' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Output • {v.valueType})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-http-status-var">
                              Salvar HTTP Status na Variável (somente int)
                            </label>
                            <select
                              id="node-http-status-var"
                              className="sei-select"
                              value={selectedNode.statusVariableName ?? ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { statusVariableName: e.target.value })
                              }
                            >
                              <option value="">-- Não salvar HTTP status --</option>
                              {variables.some(
                                (v) =>
                                  v.scope === 'internal' &&
                                  v.valueType === 'int' &&
                                  v.name.trim()
                              ) && (
                                <optgroup label="Variáveis Internas (int)">
                                  {variables
                                    .filter(
                                      (v) =>
                                        v.scope === 'internal' &&
                                        v.valueType === 'int' &&
                                        v.name.trim()
                                    )
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Interna • int)
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              {variables.some(
                                (v) =>
                                  v.scope === 'output' &&
                                  v.valueType === 'int' &&
                                  v.name.trim()
                              ) && (
                                <optgroup label="Variáveis de Output (int)">
                                  {variables
                                    .filter(
                                      (v) =>
                                        v.scope === 'output' &&
                                        v.valueType === 'int' &&
                                        v.name.trim()
                                    )
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Output • int)
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                            {variables.filter(
                              (v) =>
                                (v.scope === 'internal' || v.scope === 'output') &&
                                v.valueType === 'int'
                            ).length === 0 && (
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                Crie uma variável <strong>Interna</strong> ou <strong>Output</strong> do
                                tipo <strong>int</strong> na aba <strong>Variáveis</strong> para salvar o
                                HTTP Status.
                              </span>
                            )}
                          </div>
                        </>
                      ) : selectedNode.kind === 'file' ? (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-file-agent">API Agente Destino (Linux / Windows)</label>
                            <select
                              id="node-file-agent"
                              className="sei-select"
                              value={selectedNode.selectedAgentId}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { selectedAgentId: e.target.value })
                              }
                            >
                              {agents.length === 0 ? (
                                <option value="">Nenhuma API Agente ativa cadastrada</option>
                              ) : (
                                agents.map((agent) => (
                                  <option key={agent.id} value={agent.id}>
                                    {agent.name} ({agent.url}
                                    {agent.port ? `:${agent.port}` : ''})
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-file-action">Ação no Arquivo / Pasta</label>
                            <select
                              id="node-file-action"
                              className="sei-select"
                              value={selectedNode.action}
                              onChange={(e) =>
                                updateNode(selectedNode.id, {
                                  action: e.target.value as FileActionType,
                                })
                              }
                            >
                              {(Object.keys(FILE_ACTION_LABELS) as FileActionType[]).map((act) => (
                                <option key={act} value={act}>
                                  {FILE_ACTION_LABELS[act]} ({act})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-file-path">Caminho (Linux ou Windows)</label>
                            <input
                              id="node-file-path"
                              className="sei-input"
                              type="text"
                              value={selectedNode.path}
                              onChange={(e) => updateNode(selectedNode.id, { path: e.target.value })}
                              placeholder="/tmp/arquivo.txt ou C:\temp\arquivo.txt"
                            />
                          </div>

                          {(selectedNode.action === 'COPY' || selectedNode.action === 'MOVE') && (
                            <div className="sei-field">
                              <label htmlFor="node-file-dest">Caminho de Destino</label>
                              <input
                                id="node-file-dest"
                                className="sei-input"
                                type="text"
                                value={selectedNode.destinationPath ?? ''}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { destinationPath: e.target.value })
                                }
                                placeholder="/tmp/destino.txt ou C:\temp\destino.txt"
                              />
                            </div>
                          )}

                          {(selectedNode.action === 'WRITE' || selectedNode.action === 'APPEND') && (
                            <div className="sei-field">
                              <label htmlFor="node-file-content">Conteúdo</label>
                              <textarea
                                id="node-file-content"
                                className="sei-textarea"
                                style={{
                                  minHeight: 90,
                                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                  fontSize: 12,
                                }}
                                value={selectedNode.content ?? ''}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { content: e.target.value })
                                }
                                placeholder="Conteúdo do arquivo (aceita {{VARIAVEL}})"
                              />
                              {variables.filter((v) => v.name.trim()).length > 0 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                  {variables
                                    .filter((v) => v.name.trim())
                                    .map((v) => (
                                      <button
                                        key={v.id}
                                        type="button"
                                        className="sei-btn sei-btn-secondary sei-btn-sm"
                                        style={{ padding: '2px 6px', fontSize: 11, fontFamily: 'monospace' }}
                                        onClick={() =>
                                          updateNode(selectedNode.id, {
                                            content: `${selectedNode.content ?? ''}{{${v.name.trim()}}}`,
                                          })
                                        }
                                      >
                                        + {`{{${v.name.trim()}}}`}
                                      </button>
                                    ))}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="sei-field">
                            <label htmlFor="node-file-output-var">Salvar Resultado na Variável</label>
                            <select
                              id="node-file-output-var"
                              className="sei-select"
                              value={selectedNode.outputVariableName ?? ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { outputVariableName: e.target.value })
                              }
                            >
                              <option value="">-- Não salvar em variável --</option>
                              {variables.some((v) => v.scope === 'internal' && v.name.trim()) && (
                                <optgroup label="Variáveis Internas do Fluxo">
                                  {variables
                                    .filter((v) => v.scope === 'internal' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Interna • {v.valueType})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              {variables.some((v) => v.scope === 'output' && v.name.trim()) && (
                                <optgroup label="Variáveis de Output">
                                  {variables
                                    .filter((v) => v.scope === 'output' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Output • {v.valueType})
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                          </div>
                        </>
                      ) : selectedNode.kind === 'if' ? (
                        (() => {
                          const rules = getIfConditions(selectedNode);
                          const combinator: IfCombinator = selectedNode.combinator ?? 'AND';

                          const updateRule = (ruleId: string, patch: Partial<IfConditionRule>) => {
                            const next = rules.map((r) =>
                              r.id === ruleId ? { ...r, ...patch } : r
                            );
                            updateNode(selectedNode.id, { conditions: next, combinator });
                          };

                          const addRule = () => {
                            const next: IfConditionRule[] = [
                              ...rules,
                              {
                                id: createId(),
                                conditionType: 'STRING_EQUALS',
                                leftValue: '',
                                rightValue: '',
                                selectedAgentId: agents[0]?.id ?? '',
                              },
                            ];
                            updateNode(selectedNode.id, { conditions: next, combinator });
                          };

                          const removeRule = (ruleId: string) => {
                            if (rules.length <= 1) return;
                            const next = rules.filter((r) => r.id !== ruleId);
                            updateNode(selectedNode.id, { conditions: next, combinator });
                          };

                          return (
                            <>
                              <div className="sei-field">
                                <label htmlFor="node-if-combinator">Operador Lógico (entre condições)</label>
                                <select
                                  id="node-if-combinator"
                                  className="sei-select"
                                  value={combinator}
                                  onChange={(e) =>
                                    updateNode(selectedNode.id, {
                                      combinator: e.target.value as IfCombinator,
                                      conditions: rules,
                                    })
                                  }
                                >
                                  <option value="AND">AND — Todas devem ser verdadeiras</option>
                                  <option value="OR">OR — Pelo menos uma verdadeira</option>
                                </select>
                              </div>

                              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {rules.map((rule, idx) => (
                                  <div
                                    key={rule.id}
                                    style={{
                                      border: '1px solid var(--border)',
                                      borderRadius: 6,
                                      padding: 10,
                                      background: '#f8fafc',
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: 8,
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <span
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          color: 'var(--navy)',
                                          textTransform: 'uppercase',
                                        }}
                                      >
                                        {idx > 0 ? `${combinator} • ` : ''}Condição {idx + 1}
                                      </span>
                                      {rules.length > 1 && (
                                        <button
                                          type="button"
                                          className="sei-btn sei-btn-danger sei-btn-sm"
                                          style={{ padding: '2px 5px' }}
                                          onClick={() => removeRule(rule.id)}
                                          title="Remover condição"
                                        >
                                          <X size={11} />
                                        </button>
                                      )}
                                    </div>

                                    <div className="sei-field">
                                      <label>Tipo de Condição</label>
                                      <select
                                        className="sei-select"
                                        style={{ fontSize: 12 }}
                                        value={rule.conditionType}
                                        onChange={(e) =>
                                          updateRule(rule.id, {
                                            conditionType: e.target.value as IfConditionType,
                                          })
                                        }
                                      >
                                        <optgroup label="Gerais / Texto (String)">
                                          <option value="STRING_EQUALS">Texto igual a (==)</option>
                                          <option value="STRING_NOT_EQUALS">Texto diferente de (!=)</option>
                                          <option value="STRING_CONTAINS">Texto contém</option>
                                          <option value="STRING_NOT_CONTAINS">Texto não contém</option>
                                          <option value="STRING_STARTS_WITH">Começa com</option>
                                          <option value="STRING_ENDS_WITH">Termina com</option>
                                          <option value="IS_EMPTY">Está vazio</option>
                                          <option value="IS_NOT_EMPTY">Não está vazio</option>
                                        </optgroup>
                                        <optgroup label="Números (Inteiro)">
                                          <option value="INT_EQUALS">Número igual a (==)</option>
                                          <option value="INT_NOT_EQUALS">Número diferente de (!=)</option>
                                          <option value="INT_GREATER_THAN">Maior que (&gt;)</option>
                                          <option value="INT_GREATER_OR_EQUAL">Maior ou igual (&gt;=)</option>
                                          <option value="INT_LESS_THAN">Menor que (&lt;)</option>
                                          <option value="INT_LESS_OR_EQUAL">Menor ou igual (&lt;=)</option>
                                        </optgroup>
                                        <optgroup label="Listas (Tamanho)">
                                          <option value="LIST_LEN_EQUALS">Tamanho da lista igual a (==)</option>
                                          <option value="LIST_LEN_GREATER_THAN">Tamanho da lista maior que (&gt;)</option>
                                          <option value="LIST_LEN_LESS_THAN">Tamanho da lista menor que (&lt;)</option>
                                          <option value="LIST_IS_EMPTY">Lista está vazia</option>
                                          <option value="LIST_IS_NOT_EMPTY">Lista não está vazia</option>
                                        </optgroup>
                                        <optgroup label="Ações de Arquivos (Linux / Windows)">
                                          <option value="FILE_EXISTS">Arquivo / Pasta existe</option>
                                          <option value="FILE_NOT_EXISTS">Arquivo / Pasta NÃO existe</option>
                                        </optgroup>
                                      </select>
                                    </div>

                                    {isFileCondition(rule.conditionType) && (
                                      <div className="sei-field">
                                        <label>API Agente (Linux / Windows)</label>
                                        <select
                                          className="sei-select"
                                          style={{ fontSize: 12 }}
                                          value={rule.selectedAgentId ?? ''}
                                          onChange={(e) =>
                                            updateRule(rule.id, { selectedAgentId: e.target.value })
                                          }
                                        >
                                          <option value="">Automático (mesmo agente do fluxo)</option>
                                          {agents.map((agent) => (
                                            <option key={agent.id} value={agent.id}>
                                              {agent.name} ({agent.url}
                                              {agent.port ? `:${agent.port}` : ''})
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}

                                    <div className="sei-field">
                                      <label>
                                        {isFileCondition(rule.conditionType)
                                          ? 'Caminho do Arquivo / Pasta'
                                          : 'Valor A (ou {{VARIAVEL}})'}
                                      </label>
                                      <input
                                        className="sei-input"
                                        style={{ fontFamily: 'monospace', fontSize: 12 }}
                                        value={rule.leftValue}
                                        onChange={(e) =>
                                          updateRule(rule.id, { leftValue: e.target.value })
                                        }
                                        placeholder={
                                          isFileCondition(rule.conditionType)
                                            ? '/tmp/ok.txt ou C:\\temp\\ok.txt'
                                            : '{{HTTP_STATUS}} ou {{MINHA_VAR}}'
                                        }
                                      />
                                      {variables.filter((v) => v.name.trim()).length > 0 && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                          {variables
                                            .filter((v) => v.name.trim())
                                            .map((v) => (
                                              <button
                                                key={v.id}
                                                type="button"
                                                className="sei-btn sei-btn-secondary sei-btn-sm"
                                                style={{
                                                  padding: '2px 5px',
                                                  fontSize: 10.5,
                                                  fontFamily: 'monospace',
                                                }}
                                                onClick={() =>
                                                  updateRule(rule.id, {
                                                    leftValue: `{{${v.name.trim()}}}`,
                                                  })
                                                }
                                              >
                                                {`{{${v.name.trim()}}}`}
                                              </button>
                                            ))}
                                        </div>
                                      )}
                                    </div>

                                    {!isUnaryCondition(rule.conditionType) && (
                                      <div className="sei-field">
                                        <label>Valor B (Comparação)</label>
                                        <input
                                          className="sei-input"
                                          style={{ fontFamily: 'monospace', fontSize: 12 }}
                                          value={rule.rightValue}
                                          onChange={(e) =>
                                            updateRule(rule.id, { rightValue: e.target.value })
                                          }
                                          placeholder="Ex.: 200 ou texto ou {{OUTRA_VAR}}"
                                        />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>

                              <button
                                type="button"
                                className="sei-btn sei-btn-secondary sei-btn-sm"
                                style={{ width: '100%' }}
                                onClick={addRule}
                                disabled={running}
                              >
                                <Plus size={14} />
                                Adicionar Condição
                              </button>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <div className="sei-field">
                            <label htmlFor="node-agent-select">API Agente Destino (Linux / Windows)</label>
                            <select
                              id="node-agent-select"
                              className="sei-select"
                              value={selectedNode.selectedAgentId}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { selectedAgentId: e.target.value })
                              }
                            >
                              {agents.length === 0 ? (
                                <option value="">Nenhuma API Agente ativa cadastrada</option>
                              ) : (
                                agents.map((agent) => (
                                  <option key={agent.id} value={agent.id}>
                                    {agent.name} ({agent.url}
                                    {agent.port ? `:${agent.port}` : ''})
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-script-shell">Shell / Sistema Operacional</label>
                            <select
                              id="node-script-shell"
                              className="sei-select"
                              value={selectedNode.shell ?? 'auto'}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { shell: e.target.value as ScriptShell })
                              }
                            >
                              <option value="auto">Automático (Bash no Linux / PowerShell no Windows)</option>
                              <option value="bash">Linux — Bash (/bin/bash)</option>
                              <option value="powershell">Windows — PowerShell (powershell.exe)</option>
                              <option value="cmd">Windows — Prompt de Comando (cmd.exe)</option>
                            </select>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-script-code">Script (Bash / PowerShell / CMD)</label>
                            <textarea
                              id="node-script-code"
                              className="sei-textarea"
                              style={{
                                minHeight: 130,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                fontSize: 12.5,
                              }}
                              value={selectedNode.script}
                              onChange={(e) => updateNode(selectedNode.id, { script: e.target.value })}
                              placeholder="Ex.: echo $MINHA_VAR && echo RUN_QA_OUTPUT_RESULT=ok"
                            />
                          </div>

                          <div className="sei-form-grid">
                            <div className="sei-field">
                              <label htmlFor="node-workdir">Diretório</label>
                              <input
                                id="node-workdir"
                                className="sei-input"
                                type="text"
                                value={selectedNode.workingDirectory}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, { workingDirectory: e.target.value })
                                }
                                placeholder="/tmp"
                              />
                            </div>
                            <div className="sei-field">
                              <label htmlFor="node-timeout">Timeout (s)</label>
                              <input
                                id="node-timeout"
                                className="sei-input"
                                type="number"
                                min={1}
                                max={1800}
                                value={selectedNode.timeoutSeconds}
                                onChange={(e) =>
                                  updateNode(selectedNode.id, {
                                    timeoutSeconds: Number(e.target.value) || 60,
                                  })
                                }
                              />
                            </div>
                          </div>

                          <div className="sei-field">
                            <label htmlFor="node-output-var">Salvar Saída na Variável</label>
                            <select
                              id="node-output-var"
                              className="sei-select"
                              value={selectedNode.outputVariableName ?? ''}
                              onChange={(e) =>
                                updateNode(selectedNode.id, { outputVariableName: e.target.value })
                              }
                            >
                              <option value="">-- Não salvar em variável --</option>
                              {variables.some((v) => v.scope === 'internal' && v.name.trim()) && (
                                <optgroup label="Variáveis Internas do Fluxo">
                                  {variables
                                    .filter((v) => v.scope === 'internal' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Interna • {v.valueType})
                                        {v.description ? ` — ${v.description}` : ''}
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                              {variables.some((v) => v.scope === 'output' && v.name.trim()) && (
                                <optgroup label="Variáveis de Output (Saída do Fluxo)">
                                  {variables
                                    .filter((v) => v.scope === 'output' && v.name.trim())
                                    .map((v) => (
                                      <option key={v.id} value={v.name.trim()}>
                                        {v.name.trim()} (Output • {v.valueType})
                                        {v.description ? ` — ${v.description}` : ''}
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                            {variables.filter((v) => v.scope === 'internal' || v.scope === 'output').length === 0 && (
                              <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                                Crie uma variável <strong>Interna</strong> ou de <strong>Output</strong> na aba{' '}
                                <strong>Variáveis</strong> para apontar a saída aqui.
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </>
              )}
            </aside>
          </div>

          {/* Modal Editor SQL */}
          {sqlEditorNodeId && (() => {
            const dbNode = nodes.find((n) => n.id === sqlEditorNodeId);
            if (!dbNode || dbNode.kind !== 'db') return null;
            const lines = (dbNode.query || '').split('\n');
            const lineNumbers = lines.map((_, idx) => idx + 1).join('\n');
            const stmtCount = (dbNode.query || '')
              .split(';')
              .map((s) => s.trim())
              .filter(Boolean).length;
            const activeConn = dbConnections.find((c) => c.id === dbNode.connectionId);

            const insertVarAtCursor = (varName: string) => {
              const token = `{{${varName}}}`;
              const ta = sqlTextareaRef.current;
              if (!ta) {
                updateNode(dbNode.id, { query: `${dbNode.query}${token}` });
                return;
              }
              const start = ta.selectionStart ?? dbNode.query.length;
              const end = ta.selectionEnd ?? dbNode.query.length;
              const next = dbNode.query.slice(0, start) + token + dbNode.query.slice(end);
              updateNode(dbNode.id, { query: next });
              requestAnimationFrame(() => {
                ta.focus();
                ta.setSelectionRange(start + token.length, start + token.length);
              });
            };

            const handleTestSqlInModal = async () => {
              if (!activeConn) {
                setSqlTestOutput({ ok: false, text: 'Selecione uma conexão de banco no nó antes de testar.' });
                return;
              }
              if (!dbNode.query.trim()) {
                setSqlTestOutput({ ok: false, text: 'Informe pelo menos um comando SQL.' });
                return;
              }
              setSqlTestLoading(true);
              setSqlTestOutput(null);
              try {
                const defaultVars: Record<string, string> = {};
                for (const v of variables) {
                  if (v.name.trim()) defaultVars[v.name.trim()] = v.defaultValue;
                }
                const resolved = substituteVariables(dbNode.query, defaultVars);
                const res = await executeDbQuery({
                  connectionId: activeConn.id,
                  query: resolved,
                  timeoutSeconds: dbNode.timeoutSeconds || 30,
                  maxRows: dbNode.maxRows || 500,
                });
                const preview =
                  res.queryType === 'SELECT' && res.rows.length > 0
                    ? `\n${JSON.stringify(res.rows.slice(0, 15), null, 2)}`
                    : '';
                setSqlTestOutput({ ok: true, text: `${res.message}${preview}` });
              } catch (err) {
                setSqlTestOutput({
                  ok: false,
                  text: err instanceof Error ? err.message : 'Erro ao executar SQL.',
                });
              } finally {
                setSqlTestLoading(false);
              }
            };

            return (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.62)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 2500,
                  padding: 20,
                }}
                onClick={() => setSqlEditorNodeId(null)}
              >
                <div
                  style={{
                    width: '100%',
                    maxWidth: 1080,
                    height: '82vh',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    borderRadius: 10,
                    border: '1px solid #334155',
                    boxShadow: '0 24px 64px rgba(0,0,0,0.45)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 16px',
                      background: '#003366',
                      borderBottom: '1px solid #1e3a5f',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Database size={17} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          Editor SQL — {dbNode.label}
                        </div>
                        <div style={{ fontSize: 11.5, opacity: 0.85 }}>
                          {activeConn ? `${activeConn.name} (${activeConn.dbType})` : 'Nenhuma conexão selecionada'} •{' '}
                          {lines.length} linha(s) • {stmtCount} comando(s)
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="sei-btn sei-btn-secondary sei-btn-sm"
                        onClick={handleTestSqlInModal}
                        disabled={sqlTestLoading || !activeConn}
                      >
                        <Play size={13} />
                        {sqlTestLoading ? 'Executando...' : 'Executar Teste'}
                      </button>
                      <button
                        type="button"
                        className="sei-btn sei-btn-ghost-light sei-btn-sm"
                        onClick={() => setSqlEditorNodeId(null)}
                      >
                        <X size={15} />
                        Fechar
                      </button>
                    </div>
                  </div>

                  {/* Barra de variáveis */}
                  <div
                    style={{
                      padding: '8px 16px',
                      background: '#1e293b',
                      borderBottom: '1px solid #334155',
                      display: 'flex',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 6,
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: '#94a3b8', fontWeight: 600 }}>Inserir variável:</span>
                    {variables.filter((v) => v.name.trim()).length === 0 ? (
                      <span style={{ color: '#64748b' }}>Nenhuma variável criada no fluxo</span>
                    ) : (
                      variables
                        .filter((v) => v.name.trim())
                        .map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => insertVarAtCursor(v.name.trim())}
                            style={{
                              border: '1px solid #475569',
                              background: '#0f172a',
                              color: '#38bdf8',
                              borderRadius: 4,
                              padding: '2px 8px',
                              fontSize: 11.5,
                              fontFamily: 'monospace',
                              cursor: 'pointer',
                            }}
                          >
                            {`{{${v.name.trim()}}}`}
                          </button>
                        ))
                    )}
                  </div>

                  {/* Editor com numeração de linhas */}
                  <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
                    <pre
                      ref={sqlGutterRef}
                      style={{
                        margin: 0,
                        padding: '14px 10px',
                        minWidth: 48,
                        textAlign: 'right',
                        background: '#0b1120',
                        color: '#64748b',
                        borderRight: '1px solid #1e293b',
                        fontFamily: 'Consolas, "Fira Code", monospace',
                        fontSize: 13,
                        lineHeight: '21px',
                        userSelect: 'none',
                        overflow: 'hidden',
                      }}
                    >
                      {lineNumbers}
                    </pre>
                    <textarea
                      ref={sqlTextareaRef}
                      spellCheck={false}
                      value={dbNode.query}
                      onChange={(e) => updateNode(dbNode.id, { query: e.target.value })}
                      onScroll={(e) => {
                        if (sqlGutterRef.current) {
                          sqlGutterRef.current.scrollTop = e.currentTarget.scrollTop;
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const ta = e.currentTarget;
                          const start = ta.selectionStart;
                          const end = ta.selectionEnd;
                          const next = dbNode.query.slice(0, start) + '  ' + dbNode.query.slice(end);
                          updateNode(dbNode.id, { query: next });
                          requestAnimationFrame(() => ta.setSelectionRange(start + 2, start + 2));
                        }
                      }}
                      placeholder={'-- Cole aqui seus comandos SQL separados por ;\nDELETE FROM minha_tabela WHERE scrt_id IN ({{seq_ids}});\nSELECT COUNT(*) FROM minha_tabela;'}
                      style={{
                        flex: 1,
                        margin: 0,
                        padding: '14px 16px',
                        background: '#0f172a',
                        color: '#f8fafc',
                        border: 'none',
                        outline: 'none',
                        resize: 'none',
                        fontFamily: 'Consolas, "Fira Code", monospace',
                        fontSize: 13,
                        lineHeight: '21px',
                        whiteSpace: 'pre',
                        overflow: 'auto',
                      }}
                    />
                  </div>

                  {/* Saída do teste SQL */}
                  {sqlTestOutput && (
                    <div
                      style={{
                        maxHeight: 190,
                        overflowY: 'auto',
                        padding: '10px 16px',
                        background: sqlTestOutput.ok ? '#052e16' : '#450a0a',
                        borderTop: `1px solid ${sqlTestOutput.ok ? '#166534' : '#991b1b'}`,
                        color: sqlTestOutput.ok ? '#bbf7d0' : '#fecaca',
                        fontFamily: 'monospace',
                        fontSize: 12,
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {sqlTestOutput.text}
                    </div>
                  )}

                  {/* Footer */}
                  <div
                    style={{
                      padding: '10px 16px',
                      background: '#1e293b',
                      borderTop: '1px solid #334155',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 12,
                      color: '#94a3b8',
                    }}
                  >
                    <span>
                      Dica: múltiplos comandos separados por <code>;</code> rodam em sequência na mesma transação (COMMIT / ROLLBACK).
                    </span>
                    <button
                      type="button"
                      className="sei-btn sei-btn-primary sei-btn-sm"
                      onClick={() => setSqlEditorNodeId(null)}
                    >
                      <Save size={14} />
                      Concluir Edição
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Menu de contexto (botão direito no nó) */}
          {contextMenu && (() => {
            const targetNode = nodes.find((n) => n.id === contextMenu.nodeId);
            if (!targetNode) return null;
            return (
              <div
                style={{
                  position: 'fixed',
                  left: contextMenu.x,
                  top: contextMenu.y,
                  zIndex: 2000,
                  minWidth: 215,
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  boxShadow: '0 10px 30px rgba(15, 23, 42, 0.18)',
                  padding: 4,
                }}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
              >
                <button
                  type="button"
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    border: 'none',
                    background: 'transparent',
                    borderRadius: 6,
                    fontSize: 13,
                    color: '#0f172a',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                  onClick={() => {
                    copyNodeToClipboard(targetNode.id);
                    setContextMenu(null);
                  }}
                >
                  <Copy size={15} color="#0369a1" />
                  {t('flow.context.copy')}
                </button>
                {hasClipboardNode() && (
                  <button
                    type="button"
                    disabled={running}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      border: 'none',
                      background: 'transparent',
                      borderRadius: 6,
                      fontSize: 13,
                      color: '#0f172a',
                      cursor: running ? 'not-allowed' : 'pointer',
                      textAlign: 'left',
                    }}
                    onClick={() => {
                      pasteNodeFromClipboard(targetNode.id);
                      setContextMenu(null);
                    }}
                  >
                    <ClipboardPaste size={15} color="#15803d" />
                    {t('flow.context.paste')}
                  </button>
                )}
                <div style={{ height: 1, background: '#e2e8f0', margin: '4px 0' }} />
                <button
                  type="button"
                  disabled={running}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    border: 'none',
                    background: 'transparent',
                    borderRadius: 6,
                    fontSize: 13,
                    color: '#0f172a',
                    cursor: running ? 'not-allowed' : 'pointer',
                    textAlign: 'left',
                  }}
                  onClick={() => {
                    updateNode(targetNode.id, { disabled: !targetNode.disabled });
                    setContextMenu(null);
                  }}
                >
                  {targetNode.disabled ? <Eye size={15} color="#0369a1" /> : <EyeOff size={15} color="#64748b" />}
                  {targetNode.disabled ? t('flow.context.uncomment') : t('flow.context.comment')}
                </button>
                <div style={{ height: 1, background: '#e2e8f0', margin: '4px 0' }} />
                <button
                  type="button"
                  disabled={running}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    border: 'none',
                    background: 'transparent',
                    borderRadius: 6,
                    fontSize: 13,
                    color: '#dc2626',
                    cursor: running ? 'not-allowed' : 'pointer',
                    textAlign: 'left',
                  }}
                  onClick={() => {
                    removeNode(targetNode.id);
                    setContextMenu(null);
                  }}
                >
                  <Trash2 size={15} />
                  {t('flow.context.remove')}
                </button>
              </div>
            );
          })()}

          {runInputModalOpen && (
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
              onClick={() => setRunInputModalOpen(false)}
            >
              <div
                className="sei-card"
                style={{
                  width: '100%',
                  maxWidth: 680,
                  maxHeight: '88vh',
                  display: 'flex',
                  flexDirection: 'column',
                  margin: 0,
                  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.25)',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  className="sei-card-header"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}
                >
                  <div>
                    <h2 className="sei-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Sliders size={16} />
                      Confirmar Variáveis de Input
                    </h2>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                      Confira os valores padrão antes de iniciar a execução. Alterações feitas aqui valem apenas para esta execução.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="sei-btn sei-btn-secondary sei-btn-sm"
                    style={{ padding: '4px 8px' }}
                    onClick={() => setRunInputModalOpen(false)}
                    aria-label="Fechar"
                  >
                    <X size={15} />
                  </button>
                </div>

                <form
                  onSubmit={handleConfirmRunInputs}
                  style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}
                >
                  <div
                    style={{
                      overflowY: 'auto',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      paddingRight: 4,
                      maxHeight: '58vh',
                    }}
                  >
                    {variables
                      .filter((v) => v.scope === 'input' && v.name.trim())
                      .map((v) => {
                        const cleanName = v.name.trim();
                        const currentVal = runInputValues[cleanName] ?? '';
                        return (
                          <div
                            key={v.id}
                            style={{
                              border: '1px solid #dbeafe',
                              borderRadius: 8,
                              padding: '10px 12px',
                              background: '#f8fafc',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                marginBottom: 6,
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                <span className="flow-var-badge flow-var-badge--input">IN</span>
                                <code style={{ fontWeight: 700, fontSize: 13, color: 'var(--navy)' }}>
                                  {cleanName}
                                </code>
                                <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>
                                  ({v.valueType})
                                </span>
                              </div>
                              {v.valueType === 'table' && (
                                <label
                                  className="sei-btn sei-btn-secondary sei-btn-sm"
                                  style={{ cursor: 'pointer', margin: 0, padding: '2px 7px', fontSize: 11 }}
                                >
                                  <Upload size={11} />
                                  Importar .csv
                                  <input
                                    type="file"
                                    accept=".csv,.txt,.json"
                                    style={{ display: 'none' }}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (!f) return;
                                      const r = new FileReader();
                                      r.onload = () =>
                                        setRunInputValues((prev) => ({
                                          ...prev,
                                          [cleanName]: String(r.result || ''),
                                        }));
                                      r.readAsText(f, 'utf-8');
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              )}
                            </div>

                            {v.description && (
                              <div style={{ fontSize: 11.5, color: '#475569', marginBottom: 6 }}>
                                {v.description}
                              </div>
                            )}

                            {v.valueType === 'table' || v.valueType === 'dictionary' ? (
                              <>
                                <textarea
                                  className="sei-textarea"
                                  rows={4}
                                  style={{ fontFamily: 'monospace', fontSize: 11.5, background: '#ffffff' }}
                                  value={currentVal}
                                  onChange={(e) =>
                                    setRunInputValues((prev) => ({
                                      ...prev,
                                      [cleanName]: e.target.value,
                                    }))
                                  }
                                />
                                {v.valueType === 'table' && (() => {
                                  const tbl = parseTableData(currentVal);
                                  if (tbl.columns.length === 0) return null;
                                  return (
                                    <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>
                                      {tbl.rows.length} linha(s) • {tbl.columns.length} coluna(s)
                                    </div>
                                  );
                                })()}
                              </>
                            ) : (
                              <input
                                className="sei-input"
                                style={{ fontFamily: 'monospace', fontSize: 12.5, background: '#ffffff' }}
                                type={v.valueType === 'int' ? 'number' : 'text'}
                                value={currentVal}
                                onChange={(e) =>
                                  setRunInputValues((prev) => ({
                                    ...prev,
                                    [cleanName]: e.target.value,
                                  }))
                                }
                                placeholder="(vazio)"
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>

                  <div
                    style={{
                      marginTop: 16,
                      paddingTop: 12,
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: 10,
                    }}
                  >
                    <button
                      type="button"
                      className="sei-btn sei-btn-secondary"
                      onClick={() => setRunInputModalOpen(false)}
                    >
                      Cancelar
                    </button>
                    <button type="submit" className="sei-btn sei-btn-primary">
                      <Play size={14} />
                      Confirmar e Executar
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Drawer Inferior: Console do Terminal */}
          <div className="flow-console-drawer">
            <div
              className="flow-console-header"
              onClick={() => setConsoleExpanded((prev) => !prev)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Terminal size={14} />
                <span>Console de Saída (Terminal Linux)</span>
                {lastExecution && (
                  <span style={{ opacity: 0.85, fontWeight: 500 }}>
                    • Status: <strong>{lastExecution.status}</strong>
                    {lastExecution.exitCode !== null ? ` • Exit: ${lastExecution.exitCode}` : ''}
                    {lastExecution.durationMs !== null ? ` • ${lastExecution.durationMs}ms` : ''}
                  </span>
                )}
              </div>
              {consoleExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </div>
            {consoleExpanded && (
              <pre className="flow-terminal">
                {consoleLog || 'Clique em "Executar Fluxo" para acompanhar a saída do terminal aqui.'}
              </pre>
            )}
          </div>
        </div>
      )}
    </>
  );
}
