export type Role = 'ADMIN' | 'COMMON';

export interface UserDto {
  id: string;
  username: string;
  fullName: string | null;
  role: Role;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponseDto {
  user: UserDto;
  token: string;
  expiresIn: number;
}

export interface BootstrapStatusDto {
  registrationOpen: boolean;
  firstUserBootstrap: boolean;
}

export interface ApiVersionDto {
  name: string;
  version: string;
  commit: string;
  buildTime: string | null;
}

export interface AgentApiDto {
  id: string;
  name: string;
  url: string;
  port: number | null;
  description: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDiscoverResponseDto {
  reachable: boolean;
  statusCode: number | null;
  resolvedUrl: string;
  message: string;
}

const TOKEN_KEY = 'run_qa_token';
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

let unauthorizedListener: (() => void) | null = null;

export function setUnauthorizedListener(listener: (() => void) | null): void {
  unauthorizedListener = listener;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}, withAuth = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  if (withAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    if (withAuth) {
      setStoredToken(null);
      unauthorizedListener?.();
    }
    const errPayload = await safeReadJson(response);
    throw new Error(errPayload?.message || 'Sessão expirada ou credenciais inválidas.');
  }

  if (!response.ok) {
    const errPayload = await safeReadJson(response);
    throw new Error(errPayload?.message || `Erro na requisição (HTTP ${response.status}).`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function safeReadJson(response: Response): Promise<{ message?: string } | null> {
  try {
    return (await response.json()) as { message?: string };
  } catch {
    return null;
  }
}

// Auth & Meta
export function getBootstrapStatus(): Promise<BootstrapStatusDto> {
  return request<BootstrapStatusDto>('/api/v1/auth/bootstrap-status', { method: 'GET' }, false);
}

export function login(username: string, password: string): Promise<AuthResponseDto> {
  return request<AuthResponseDto>(
    '/api/v1/auth/login',
    { method: 'POST', body: JSON.stringify({ username, password }) },
    false
  );
}

export function register(
  username: string,
  password: string,
  fullName?: string
): Promise<AuthResponseDto> {
  return request<AuthResponseDto>(
    '/api/v1/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({
        username,
        password,
        fullName: fullName?.trim() || undefined,
      }),
    },
    false
  );
}

export function getMe(): Promise<UserDto> {
  return request<UserDto>('/api/v1/me', { method: 'GET' });
}

export function changeMyPassword(currentPassword: string, newPassword: string): Promise<void> {
  return request<void>('/api/v1/me/password', {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export function getApiVersion(): Promise<ApiVersionDto> {
  return request<ApiVersionDto>('/api/v1/public/version', { method: 'GET' }, false);
}

// Users (ADMIN)
export function getUsers(): Promise<UserDto[]> {
  return request<UserDto[]>('/api/v1/users', { method: 'GET' });
}

export function createUser(payload: {
  username: string;
  password: string;
  fullName?: string;
  role: Role;
}): Promise<UserDto> {
  return request<UserDto>('/api/v1/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUser(payload: {
  id: string;
  username?: string;
  password?: string;
  fullName?: string;
  role?: Role;
  active?: boolean;
}): Promise<UserDto> {
  return request<UserDto>('/api/v1/users', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteUser(id: string): Promise<void> {
  return request<void>('/api/v1/users', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

// Agent APIs
export function getAgentApis(): Promise<AgentApiDto[]> {
  return request<AgentApiDto[]>('/api/v1/agent-apis', { method: 'GET' });
}

export function discoverAgentApi(
  url: string,
  port?: number | null
): Promise<AgentDiscoverResponseDto> {
  return request<AgentDiscoverResponseDto>('/api/v1/agent-apis/discover', {
    method: 'POST',
    body: JSON.stringify({ url, port: port ?? null }),
  });
}

export function createAgentApi(payload: {
  name: string;
  url: string;
  port?: number | null;
  description?: string;
  active?: boolean;
}): Promise<AgentApiDto> {
  return request<AgentApiDto>('/api/v1/agent-apis', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAgentApi(payload: {
  id: string;
  name?: string;
  url?: string;
  port?: number | null;
  description?: string;
  active?: boolean;
}): Promise<AgentApiDto> {
  return request<AgentApiDto>('/api/v1/agent-apis', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteAgentApi(id: string): Promise<void> {
  return request<void>('/api/v1/agent-apis', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

// Workflows
export interface WorkflowDto {
  id: string;
  name: string;
  description: string | null;
  nodesJson: string;
  active: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getWorkflows(): Promise<WorkflowDto[]> {
  return request<WorkflowDto[]>('/api/v1/workflows', { method: 'GET' });
}

export function createWorkflow(payload: {
  name: string;
  description?: string;
  nodesJson: string;
  active?: boolean;
}): Promise<WorkflowDto> {
  return request<WorkflowDto>('/api/v1/workflows', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateWorkflow(payload: {
  id: string;
  name?: string;
  description?: string;
  nodesJson?: string;
  active?: boolean;
}): Promise<WorkflowDto> {
  return request<WorkflowDto>('/api/v1/workflows', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteWorkflow(id: string): Promise<void> {
  return request<void>('/api/v1/workflows', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export interface HttpProxyResponseDto {
  success: boolean;
  statusCode: number | null;
  responseBody: string;
  durationMs: number;
  error: string | null;
}

export function executeWorkflowHttpRequest(payload: {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutSeconds?: number;
}): Promise<HttpProxyResponseDto> {
  return request<HttpProxyResponseDto>('/api/v1/workflows/http-request', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Workflow Executions (Global History across all users)
export type WorkflowExecutionStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

export interface WorkflowExecutionDto {
  id: string;
  workflowId: string | null;
  workflowName: string;
  executedBy: string;
  status: WorkflowExecutionStatus;
  consoleOutput: string | null;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
}

export function getWorkflowExecutions(): Promise<WorkflowExecutionDto[]> {
  return request<WorkflowExecutionDto[]>('/api/v1/executions', { method: 'GET' });
}

export function startWorkflowExecution(payload: {
  workflowId?: string | null;
  workflowName: string;
}): Promise<WorkflowExecutionDto> {
  return request<WorkflowExecutionDto>('/api/v1/executions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function finishWorkflowExecution(
  id: string,
  payload: {
    status: WorkflowExecutionStatus;
    consoleOutput?: string;
    errorMessage?: string | null;
    durationMs?: number;
  }
): Promise<WorkflowExecutionDto> {
  return request<WorkflowExecutionDto>(`/api/v1/executions/${id}/finish`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

// Direct calls to Run-QA Agent APIs (authenticated with the shared JWT)
export type AgentExecutionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'TIMED_OUT'
  | 'CANCELLED';

export interface AgentScriptExecuteAcceptedDto {
  executionId: string;
  status: AgentExecutionStatus;
  requestedBy: string;
  createdAt: string;
  statusUrl: string;
  streamUrl: string;
}

export interface AgentScriptStatusDto {
  executionId: string;
  status: AgentExecutionStatus;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  combinedOutput: string;
  truncated: boolean;
  workingDirectory: string | null;
  requestedBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
}

export function resolveAgentBaseUrl(agent: Pick<AgentApiDto, 'url' | 'port'>): string {
  const raw = agent.url.trim();
  const withScheme =
    raw.startsWith('http://') || raw.startsWith('https://') ? raw : `http://${raw}`;
  const parsed = new URL(withScheme);
  if (agent.port != null && !parsed.port) {
    parsed.port = String(agent.port);
  }
  return `${parsed.protocol}//${parsed.host}`;
}

async function agentRequest<T>(agentBaseUrl: string, path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const cleanBase = agentBaseUrl.replace(/\/$/, '');
  const response = await fetch(`${cleanBase}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errPayload = await safeReadJson(response);
    throw new Error(errPayload?.message || `Erro ao comunicar com o agente (HTTP ${response.status}).`);
  }

  return (await response.json()) as T;
}

export function executeAgentScript(
  agentBaseUrl: string,
  payload: {
    script: string;
    workingDirectory?: string;
    timeoutSeconds?: number;
    environment?: Record<string, string>;
    shell?: string;
  }
): Promise<AgentScriptExecuteAcceptedDto> {
  return agentRequest<AgentScriptExecuteAcceptedDto>(agentBaseUrl, '/api/v1/scripts/execute', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export type FileActionType =
  | 'READ'
  | 'WRITE'
  | 'APPEND'
  | 'COPY'
  | 'MOVE'
  | 'DELETE'
  | 'EXISTS'
  | 'LIST_DIR'
  | 'MKDIR';

export interface FileActionResponseDto {
  success: boolean;
  action: FileActionType;
  path: string;
  message: string;
  content: string | null;
  exists: boolean | null;
  entries: string[] | null;
}

export function executeAgentFileAction(
  agentBaseUrl: string,
  payload: {
    action: FileActionType;
    path: string;
    destinationPath?: string;
    content?: string;
    overwrite?: boolean;
  }
): Promise<FileActionResponseDto> {
  return agentRequest<FileActionResponseDto>(agentBaseUrl, '/api/v1/files/action', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getAgentScriptStatus(
  agentBaseUrl: string,
  executionId: string
): Promise<AgentScriptStatusDto> {
  return agentRequest<AgentScriptStatusDto>(agentBaseUrl, `/api/v1/scripts/${executionId}`, {
    method: 'GET',
  });
}

export function cancelAgentScript(
  agentBaseUrl: string,
  executionId: string
): Promise<AgentScriptStatusDto> {
  return agentRequest<AgentScriptStatusDto>(agentBaseUrl, `/api/v1/scripts/${executionId}/cancel`, {
    method: 'POST',
  });
}

// TIBCO Templates (Backend CRUD)
export interface TibcoTemplateDto {
  id: string;
  name: string;
  description: string | null;
  configJson: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getTibcoTemplates(): Promise<TibcoTemplateDto[]> {
  return request<TibcoTemplateDto[]>('/api/v1/tibco-templates', { method: 'GET' });
}

export function createTibcoTemplate(payload: {
  name: string;
  description?: string;
  configJson: string;
}): Promise<TibcoTemplateDto> {
  return request<TibcoTemplateDto>('/api/v1/tibco-templates', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateTibcoTemplate(payload: {
  id: string;
  name?: string;
  description?: string;
  configJson?: string;
}): Promise<TibcoTemplateDto> {
  return request<TibcoTemplateDto>('/api/v1/tibco-templates', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteTibcoTemplate(id: string): Promise<void> {
  return request<void>('/api/v1/tibco-templates', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

// TIBCO RV Send (Agent Endpoint)
export interface TibcoSendResponseDto {
  success: boolean;
  dryRun: boolean;
  sentCount: number;
  failedCount: number;
  libraryLoaded: string | null;
  resolvedConfig: {
    daemon: string;
    network: string;
    service: string;
  };
  preview?: Array<{
    line: number;
    subject: string;
    tags: Record<string, { type: string; value: string }>;
  }>;
  message: string;
}

export function executeAgentTibcoSend(
  agentBaseUrl: string,
  payload: {
    configJson: string;
    csvPath?: string;
    csvContent?: string;
    daemon?: string;
    network?: string;
    service?: string;
    propertiesMap?: Record<string, string>;
    tibrvLibPath?: string;
    dryRun?: boolean;
    delayMs?: number;
    baseDate?: string;
    datetimeFormat?: string;
    fixPipeToSoh?: boolean;
  }
): Promise<TibcoSendResponseDto> {
  return agentRequest<TibcoSendResponseDto>(agentBaseUrl, '/api/v1/tibco/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Database Connections & SQL Execution (Backend)
export type DbType = 'ORACLE' | 'POSTGRESQL' | 'MYSQL' | 'SQLSERVER' | 'H2';

export interface DbConnectionDto {
  id: string;
  name: string;
  dbType: DbType;
  host: string | null;
  port: number | null;
  databaseName: string | null;
  jdbcUrl: string | null;
  username: string | null;
  hasPassword: boolean;
  description: string | null;
  active: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DbConnectionTestResponseDto {
  reachable: boolean;
  resolvedJdbcUrl: string;
  durationMs: number;
  message: string;
}

export interface DbQueryExecuteResponseDto {
  success: boolean;
  queryType: 'SELECT' | 'UPDATE';
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  affectedRows: number;
  durationMs: number;
  message: string;
}

export function getDbConnections(): Promise<DbConnectionDto[]> {
  return request<DbConnectionDto[]>('/api/v1/db-connections', { method: 'GET' });
}

export function createDbConnection(payload: {
  name: string;
  dbType: DbType;
  host?: string;
  port?: number | null;
  databaseName?: string;
  jdbcUrl?: string;
  username?: string;
  password?: string;
  description?: string;
  active?: boolean;
}): Promise<DbConnectionDto> {
  return request<DbConnectionDto>('/api/v1/db-connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateDbConnection(payload: {
  id: string;
  name?: string;
  dbType?: DbType;
  host?: string;
  port?: number | null;
  databaseName?: string;
  jdbcUrl?: string;
  username?: string;
  password?: string;
  description?: string;
  active?: boolean;
}): Promise<DbConnectionDto> {
  return request<DbConnectionDto>('/api/v1/db-connections', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteDbConnection(id: string): Promise<void> {
  return request<void>('/api/v1/db-connections', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function testDbConnection(payload: {
  connectionId?: string;
  dbType?: DbType;
  host?: string;
  port?: number | null;
  databaseName?: string;
  jdbcUrl?: string;
  username?: string;
  password?: string;
}): Promise<DbConnectionTestResponseDto> {
  return request<DbConnectionTestResponseDto>('/api/v1/db-connections/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function executeDbQuery(payload: {
  connectionId: string;
  query: string;
  timeoutSeconds?: number;
  maxRows?: number;
  sessionKey?: string;
}): Promise<DbQueryExecuteResponseDto> {
  return request<DbQueryExecuteResponseDto>('/api/v1/db-connections/execute', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function closeDbSession(sessionKey: string): Promise<{ closed: number }> {
  return request<{ closed: number }>('/api/v1/db-connections/close-session', {
    method: 'POST',
    body: JSON.stringify({ sessionKey }),
  });
}

// Workflow Schedules (Server-side Orchestrator)
export type ScheduleType = 'ONCE' | 'INTERVAL' | 'DAILY' | 'WEEKLY' | 'CRON';

export interface WorkflowScheduleDto {
  id: string;
  name: string;
  workflowId: string;
  workflowName: string;
  targetAgentId: string | null;
  targetAgentName: string | null;
  scheduleType: ScheduleType;
  cronExpression: string | null;
  intervalMinutes: number | null;
  timeOfDay: string | null;
  daysOfWeek: string | null;
  runAt: string | null;
  timezone: string;
  inputOverridesJson: string | null;
  active: boolean;
  runningNow: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastExecutionId: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getSchedules(): Promise<WorkflowScheduleDto[]> {
  return request<WorkflowScheduleDto[]>('/api/v1/schedules', { method: 'GET' });
}

export function createSchedule(payload: {
  name: string;
  workflowId: string;
  targetAgentId?: string | null;
  scheduleType: ScheduleType;
  cronExpression?: string;
  intervalMinutes?: number | null;
  timeOfDay?: string;
  daysOfWeek?: string;
  runAt?: string | null;
  timezone?: string;
  inputOverridesJson?: string;
  active?: boolean;
}): Promise<WorkflowScheduleDto> {
  return request<WorkflowScheduleDto>('/api/v1/schedules', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSchedule(payload: {
  id: string;
  name?: string;
  workflowId?: string;
  targetAgentId?: string | null;
  clearTargetAgent?: boolean;
  scheduleType?: ScheduleType;
  cronExpression?: string;
  intervalMinutes?: number | null;
  timeOfDay?: string;
  daysOfWeek?: string;
  runAt?: string | null;
  timezone?: string;
  inputOverridesJson?: string;
  active?: boolean;
}): Promise<WorkflowScheduleDto> {
  return request<WorkflowScheduleDto>('/api/v1/schedules', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteSchedule(id: string): Promise<void> {
  return request<void>('/api/v1/schedules', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}

export function runScheduleNow(id: string): Promise<WorkflowScheduleDto> {
  return request<WorkflowScheduleDto>(`/api/v1/schedules/${id}/run-now`, {
    method: 'POST',
  });
}

// Script Cards (.sh quick actions via Agent API)
export type ScriptCardCategory = 'START' | 'STOP' | 'CLEANUP' | 'RESTART' | 'CUSTOM';

export interface ScriptCardDto {
  id: string;
  name: string;
  category: ScriptCardCategory;
  description: string | null;
  agentId: string;
  scriptPath: string;
  arguments: string | null;
  workingDirectory: string | null;
  timeoutSeconds: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export function getScriptCards(): Promise<ScriptCardDto[]> {
  return request<ScriptCardDto[]>('/api/v1/script-cards', { method: 'GET' });
}

export function createScriptCard(payload: {
  name: string;
  category?: ScriptCardCategory;
  description?: string;
  agentId: string;
  scriptPath: string;
  arguments?: string;
  workingDirectory?: string;
  timeoutSeconds?: number;
}): Promise<ScriptCardDto> {
  return request<ScriptCardDto>('/api/v1/script-cards', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateScriptCard(payload: {
  id: string;
  name?: string;
  category?: ScriptCardCategory;
  description?: string;
  agentId?: string;
  scriptPath?: string;
  arguments?: string;
  workingDirectory?: string;
  timeoutSeconds?: number;
}): Promise<ScriptCardDto> {
  return request<ScriptCardDto>('/api/v1/script-cards', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteScriptCard(id: string): Promise<void> {
  return request<void>('/api/v1/script-cards', {
    method: 'DELETE',
    body: JSON.stringify({ id }),
  });
}
