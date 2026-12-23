import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  AgentApiDto,
  createSchedule,
  deleteSchedule,
  getAgentApis,
  getSchedules,
  getWorkflows,
  runScheduleNow,
  ScheduleType,
  updateSchedule,
  WorkflowDto,
  WorkflowScheduleDto,
} from '../api/client';

interface InputVarDef {
  name: string;
  defaultValue: string;
  description: string;
}

const WEEK_DAYS: Array<{ code: string; label: string }> = [
  { code: 'MON', label: 'Seg' },
  { code: 'TUE', label: 'Ter' },
  { code: 'WED', label: 'Qua' },
  { code: 'THU', label: 'Qui' },
  { code: 'FRI', label: 'Sex' },
  { code: 'SAT', label: 'Sáb' },
  { code: 'SUN', label: 'Dom' },
];

function extractWorkflowInputVars(wf: WorkflowDto | undefined): InputVarDef[] {
  if (!wf?.nodesJson) return [];
  try {
    const parsed = JSON.parse(wf.nodesJson);
    const rawVars = Array.isArray(parsed?.variables) ? parsed.variables : [];
    return rawVars
      .filter((v: Record<string, unknown>) => v.scope === 'input' && typeof v.name === 'string' && v.name.trim())
      .map((v: Record<string, unknown>) => ({
        name: String(v.name).trim(),
        defaultValue: typeof v.defaultValue === 'string' ? v.defaultValue : '',
        description: typeof v.description === 'string' ? v.description : '',
      }));
  } catch {
    return [];
  }
}

function formatFrequency(s: WorkflowScheduleDto): string {
  switch (s.scheduleType) {
    case 'ONCE':
      return s.runAt ? `Única vez em ${new Date(s.runAt).toLocaleString('pt-BR')}` : 'Única vez';
    case 'INTERVAL':
      return `A cada ${s.intervalMinutes ?? 15} minuto(s)`;
    case 'DAILY':
      return `Diário às ${s.timeOfDay || '08:00'}`;
    case 'WEEKLY': {
      const codes = (s.daysOfWeek || '')
        .split(',')
        .map((c) => c.trim().toUpperCase())
        .filter(Boolean);
      const labels = codes.map((c) => WEEK_DAYS.find((d) => d.code === c)?.label ?? c);
      return `${labels.join(', ') || 'Semanal'} às ${s.timeOfDay || '08:00'}`;
    }
    case 'CRON':
      return `Cron: ${s.cronExpression || '-'}`;
    default:
      return s.scheduleType;
  }
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR');
  } catch {
    return iso;
  }
}

interface SchedulesSectionProps {
  onOpenExecutions?: () => void;
}

export function SchedulesSection({ onOpenExecutions }: SchedulesSectionProps) {
  const [schedules, setSchedules] = useState<WorkflowScheduleDto[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowDto[]>([]);
  const [agents, setAgents] = useState<AgentApiDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [targetAgentId, setTargetAgentId] = useState('');
  const [scheduleType, setScheduleType] = useState<ScheduleType>('DAILY');
  const [timeOfDay, setTimeOfDay] = useState('08:00');
  const [selectedDays, setSelectedDays] = useState<string[]>(['MON', 'TUE', 'WED', 'THU', 'FRI']);
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [runAt, setRunAt] = useState('');
  const [cronExpression, setCronExpression] = useState('0 8 * * MON-FRI');
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [active, setActive] = useState(true);
  const [inputOverrides, setInputOverrides] = useState<Record<string, string>>({});

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [scheds, wfs, ags] = await Promise.all([getSchedules(), getWorkflows(), getAgentApis()]);
      setSchedules(scheds);
      setWorkflows(wfs);
      setAgents(ags.filter((a) => a.active));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar agendamentos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // Poll every 5s while any schedule is actively running on the server
  useEffect(() => {
    const anyRunning = schedules.some((s) => s.runningNow || s.lastStatus === 'RUNNING');
    if (!anyRunning) return;
    const timer = window.setInterval(() => {
      getSchedules()
        .then(setSchedules)
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [schedules]);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setWorkflowId(workflows[0]?.id ?? '');
    setTargetAgentId('');
    setScheduleType('DAILY');
    setTimeOfDay('08:00');
    setSelectedDays(['MON', 'TUE', 'WED', 'THU', 'FRI']);
    setIntervalMinutes(30);
    setRunAt('');
    setCronExpression('0 8 * * MON-FRI');
    setTimezone('America/Sao_Paulo');
    setActive(true);
    setInputOverrides({});
    setError(null);
    setModalOpen(true);
  };

  const openEditModal = (s: WorkflowScheduleDto) => {
    setEditingId(s.id);
    setName(s.name);
    setWorkflowId(s.workflowId);
    setTargetAgentId(s.targetAgentId ?? '');
    setScheduleType(s.scheduleType);
    setTimeOfDay(s.timeOfDay || '08:00');
    setSelectedDays(
      s.daysOfWeek
        ? s.daysOfWeek.split(',').map((d) => d.trim().toUpperCase()).filter(Boolean)
        : ['MON', 'TUE', 'WED', 'THU', 'FRI']
    );
    setIntervalMinutes(s.intervalMinutes ?? 30);
    setRunAt(s.runAt ? s.runAt.slice(0, 16) : '');
    setCronExpression(s.cronExpression || '0 8 * * MON-FRI');
    setTimezone(s.timezone || 'America/Sao_Paulo');
    setActive(Boolean(s.active));
    try {
      setInputOverrides(s.inputOverridesJson ? JSON.parse(s.inputOverridesJson) : {});
    } catch {
      setInputOverrides({});
    }
    setError(null);
    setModalOpen(true);
  };

  const toggleDay = (code: string) => {
    setSelectedDays((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim()) {
      setError('Informe o nome do agendamento.');
      return;
    }
    if (!workflowId) {
      setError('Selecione um fluxo.');
      return;
    }

    const cleanOverrides: Record<string, string> = {};
    for (const [k, v] of Object.entries(inputOverrides)) {
      if (v !== undefined && v.trim() !== '') {
        cleanOverrides[k] = v;
      }
    }
    const inputOverridesJson = Object.keys(cleanOverrides).length > 0 ? JSON.stringify(cleanOverrides) : '';

    setSaving(true);
    try {
      const common = {
        name: name.trim(),
        workflowId,
        targetAgentId: targetAgentId || null,
        scheduleType,
        timeOfDay: scheduleType === 'DAILY' || scheduleType === 'WEEKLY' ? timeOfDay : undefined,
        daysOfWeek: scheduleType === 'WEEKLY' ? selectedDays.join(',') : undefined,
        intervalMinutes: scheduleType === 'INTERVAL' ? Math.max(1, Number(intervalMinutes) || 15) : null,
        runAt: scheduleType === 'ONCE' && runAt ? (runAt.length === 16 ? `${runAt}:00` : runAt) : null,
        cronExpression: scheduleType === 'CRON' ? cronExpression.trim() : undefined,
        timezone: timezone.trim() || 'America/Sao_Paulo',
        inputOverridesJson,
        active,
      };

      if (editingId) {
        await updateSchedule({
          id: editingId,
          ...common,
          clearTargetAgent: !targetAgentId,
        });
        setSuccess(`Agendamento "${name.trim()}" atualizado com sucesso.`);
      } else {
        await createSchedule(common);
        setSuccess(`Agendamento "${name.trim()}" criado com sucesso.`);
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar agendamento.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (s: WorkflowScheduleDto) => {
    setError(null);
    setSuccess(null);
    try {
      await updateSchedule({ id: s.id, active: !s.active });
      setSuccess(`Agendamento "${s.name}" ${!s.active ? 'ativado' : 'pausado'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleRunNow = async (s: WorkflowScheduleDto) => {
    setError(null);
    setSuccess(null);
    try {
      await runScheduleNow(s.id);
      setSuccess(
        `Execução de "${s.name}" disparada no servidor (orquestrando para ${
          s.targetAgentName || 'o agente configurado no fluxo'
        }). Acompanhe o log no menu Execuções.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao disparar execução.');
    }
  };

  const handleDelete = async (s: WorkflowScheduleDto) => {
    if (!window.confirm(`Deseja realmente excluir o agendamento "${s.name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteSchedule(s.id);
      setSuccess(`Agendamento "${s.name}" excluído.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir agendamento.');
    }
  };

  const selectedWorkflow = workflows.find((w) => w.id === workflowId);
  const workflowInputs = extractWorkflowInputVars(selectedWorkflow);

  const renderStatusBadge = (s: WorkflowScheduleDto) => {
    const st = s.runningNow ? 'RUNNING' : s.lastStatus;
    if (!st) return <span style={{ color: 'var(--muted)', fontSize: 12 }}>Nunca executado</span>;
    if (st === 'RUNNING') {
      return (
        <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
          EM EXECUÇÃO
        </span>
      );
    }
    if (st === 'SUCCEEDED') {
      return (
        <span style={{ background: '#dcfce7', color: '#15803d', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
          SUCESSO
        </span>
      );
    }
    return (
      <span style={{ background: '#fee2e2', color: '#b91c1c', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700 }}>
        {st}
      </span>
    );
  };

  return (
    <>
      <section className="sei-card">
        <div className="sei-card-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="sei-section-title">Agendamentos de Fluxos</h1>
            <p className="sei-section-subtitle">
              Orquestre execuções automáticas para rodar nos agentes dos servidores alvo mesmo com o navegador fechado.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="sei-btn sei-btn-secondary" onClick={loadAll}>
              <RefreshCw size={15} />
              Atualizar
            </button>
            <button type="button" className="sei-btn sei-btn-primary" onClick={openCreateModal}>
              <Plus size={15} />
              Novo Agendamento
            </button>
          </div>
        </div>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Agendamentos Cadastrados ({schedules.length})</h2>
          {onOpenExecutions && (
            <button type="button" className="sei-btn sei-btn-secondary sei-btn-sm" onClick={onOpenExecutions}>
              Ver Histórico em Execuções
            </button>
          )}
        </div>

        {error && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div className="sei-alert sei-alert-success" style={{ marginBottom: 14 }}>
            <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{success}</span>
          </div>
        )}

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Fluxo</th>
                <th>Agente / Servidor Alvo</th>
                <th>Frequência</th>
                <th>Próxima Execução</th>
                <th>Última Execução</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando agendamentos...
                  </td>
                </tr>
              ) : schedules.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhum agendamento cadastrado. Clique em <strong>Novo Agendamento</strong> para programar a execução automática de um fluxo.
                  </td>
                </tr>
              ) : (
                schedules.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600 }}>{s.name}</td>
                    <td>{s.workflowName}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                        <Server size={13} color="#475569" />
                        {s.targetAgentName || 'Padrão do fluxo'}
                      </span>
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
                        <Clock size={13} color="#0369a1" />
                        {formatFrequency(s)}
                      </span>
                    </td>
                    <td style={{ fontSize: 12.5, color: s.active ? '#0f172a' : 'var(--muted)' }}>
                      {s.active ? formatDateTime(s.nextRunAt) : 'Pausado'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div>{renderStatusBadge(s)}</div>
                        {s.lastRunAt && (
                          <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {formatDateTime(s.lastRunAt)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                          background: s.active ? '#dcfce7' : '#f1f5f9',
                          color: s.active ? '#15803d' : '#64748b',
                        }}
                      >
                        {s.active ? 'Ativo' : 'Pausado'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <ActionMenu
                        ariaLabel={`Opções do agendamento ${s.name}`}
                        items={[
                          {
                            label: 'Executar Agora (Servidor)',
                            icon: <Play size={14} />,
                            onClick: () => handleRunNow(s),
                          },
                          {
                            label: 'Editar',
                            icon: <Edit2 size={14} />,
                            onClick: () => openEditModal(s),
                          },
                          {
                            label: s.active ? 'Pausar' : 'Ativar',
                            icon: s.active ? <Pause size={14} /> : <Play size={14} />,
                            onClick: () => handleToggleActive(s),
                          },
                          {
                            label: 'Excluir',
                            icon: <Trash2 size={14} />,
                            danger: true,
                            onClick: () => handleDelete(s),
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {modalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            padding: 16,
          }}
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="sei-card"
            style={{ width: '100%', maxWidth: 580, maxHeight: '90vh', overflowY: 'auto', margin: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header">
              <h2 className="sei-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CalendarClock size={18} />
                {editingId ? 'Editar Agendamento' : 'Novo Agendamento'}
              </h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary sei-btn-sm"
                onClick={() => setModalOpen(false)}
                disabled={saving}
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="sei-field">
                <label htmlFor="sched-name">Nome do Agendamento</label>
                <input
                  id="sched-name"
                  className="sei-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Cenário BGI Diário QAA"
                  required
                />
              </div>

              <div className="sei-field">
                <label htmlFor="sched-wf">Fluxo (Workflow)</label>
                <select
                  id="sched-wf"
                  className="sei-select"
                  value={workflowId}
                  onChange={(e) => {
                    setWorkflowId(e.target.value);
                    setInputOverrides({});
                  }}
                  required
                >
                  <option value="">Selecione um fluxo...</option>
                  {workflows.map((wf) => (
                    <option key={wf.id} value={wf.id}>
                      {wf.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sei-field">
                <label htmlFor="sched-agent">Agente / Servidor Alvo (Orquestração)</label>
                <select
                  id="sched-agent"
                  className="sei-select"
                  value={targetAgentId}
                  onChange={(e) => setTargetAgentId(e.target.value)}
                >
                  <option value="">Usar o agente configurado em cada nó do fluxo (padrão)</option>
                  {agents.map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      Forçar: {ag.name} ({ag.url}{ag.port ? `:${ag.port}` : ''})
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
                  Scripts, arquivos, logs e TIBCO serão despachados para o agente selecionado (não rodam no servidor central).
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="sei-field">
                  <label htmlFor="sched-type">Frequência</label>
                  <select
                    id="sched-type"
                    className="sei-select"
                    value={scheduleType}
                    onChange={(e) => setScheduleType(e.target.value as ScheduleType)}
                  >
                    <option value="DAILY">Diário (todo dia)</option>
                    <option value="WEEKLY">Semanal (dias específicos)</option>
                    <option value="INTERVAL">Intervalo (a cada X minutos)</option>
                    <option value="ONCE">Uma única vez (data e hora)</option>
                    <option value="CRON">Avançado (Expressão Cron)</option>
                  </select>
                </div>

                <div className="sei-field">
                  <label htmlFor="sched-tz">Fuso Horário</label>
                  <input
                    id="sched-tz"
                    className="sei-input"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    placeholder="America/Sao_Paulo"
                  />
                </div>
              </div>

              {(scheduleType === 'DAILY' || scheduleType === 'WEEKLY') && (
                <div className="sei-field">
                  <label htmlFor="sched-time">Horário de Execução</label>
                  <input
                    id="sched-time"
                    className="sei-input"
                    type="time"
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(e.target.value)}
                    required
                  />
                </div>
              )}

              {scheduleType === 'WEEKLY' && (
                <div className="sei-field">
                  <label>Dias da Semana</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {WEEK_DAYS.map((d) => {
                      const activeDay = selectedDays.includes(d.code);
                      return (
                        <button
                          key={d.code}
                          type="button"
                          onClick={() => toggleDay(d.code)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 6,
                            border: `1px solid ${activeDay ? '#003366' : '#cbd5e1'}`,
                            background: activeDay ? '#003366' : '#ffffff',
                            color: activeDay ? '#ffffff' : '#334155',
                            fontWeight: 600,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {scheduleType === 'INTERVAL' && (
                <div className="sei-field">
                  <label htmlFor="sched-interval">Executar a cada (minutos)</label>
                  <input
                    id="sched-interval"
                    className="sei-input"
                    type="number"
                    min={1}
                    max={43200}
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value) || 15)}
                    required
                  />
                </div>
              )}

              {scheduleType === 'ONCE' && (
                <div className="sei-field">
                  <label htmlFor="sched-runat">Data e Hora da Execução</label>
                  <input
                    id="sched-runat"
                    className="sei-input"
                    type="datetime-local"
                    value={runAt}
                    onChange={(e) => setRunAt(e.target.value)}
                    required
                  />
                </div>
              )}

              {scheduleType === 'CRON' && (
                <div className="sei-field">
                  <label htmlFor="sched-cron">Expressão Cron (5 ou 6 campos)</label>
                  <input
                    id="sched-cron"
                    className="sei-input"
                    style={{ fontFamily: 'monospace' }}
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="0 8 * * MON-FRI"
                    required
                  />
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>
                    Ex.: <code>0 8 * * MON-FRI</code> (seg a sex às 08:00) ou <code>*/15 * * * *</code> (a cada 15 min).
                  </div>
                </div>
              )}

              {workflowInputs.length > 0 && (
                <div
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: 10,
                    background: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#003366' }}>
                    Variáveis de Input do Fluxo (opcional — sobrescreve o padrão)
                  </div>
                  {workflowInputs.map((iv) => (
                    <div key={iv.name} className="sei-field" style={{ marginBottom: 0 }}>
                      <label style={{ fontFamily: 'monospace', fontSize: 11.5 }}>
                        {iv.name}
                        {iv.description ? ` — ${iv.description}` : ''}
                      </label>
                      <input
                        className="sei-input"
                        style={{ fontSize: 12 }}
                        value={inputOverrides[iv.name] ?? ''}
                        onChange={(e) =>
                          setInputOverrides((prev) => ({ ...prev, [iv.name]: e.target.value }))
                        }
                        placeholder={iv.defaultValue ? `Padrão: ${iv.defaultValue}` : 'Valor de input'}
                      />
                    </div>
                  ))}
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />
                Agendamento ativo
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                >
                  Cancelar
                </button>
                <button type="submit" className="sei-btn sei-btn-primary" disabled={saving}>
                  {saving ? 'Salvando...' : editingId ? 'Salvar Alterações' : 'Criar Agendamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
