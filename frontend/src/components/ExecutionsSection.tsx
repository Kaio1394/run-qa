import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  Terminal,
  User,
  X,
  XCircle,
} from 'lucide-react';
import {
  getWorkflowExecutions,
  WorkflowExecutionDto,
  WorkflowExecutionStatus,
} from '../api/client';
import { ActionMenu } from './ActionMenu';

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  const sec = (ms / 1000).toFixed(1);
  return `${sec} s`;
}

function renderStatusBadge(status: WorkflowExecutionStatus) {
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

export function ExecutionsSection() {
  const [executions, setExecutions] = useState<WorkflowExecutionDto[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<WorkflowExecutionDto | null>(null);

  const loadExecutions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getWorkflowExecutions();
      setExecutions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar execuções.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExecutions();
  }, [loadExecutions]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return executions;
    return executions.filter(
      (ex) =>
        ex.workflowName.toLowerCase().includes(q) ||
        ex.executedBy.toLowerCase().includes(q) ||
        ex.status.toLowerCase().includes(q)
    );
  }, [executions, filter]);

  return (
    <>
      <section className="sei-card">
        <div className="sei-card-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="sei-section-title">Execuções</h1>
            <p className="sei-section-subtitle">
              Histórico completo de todas as execuções de workflows realizadas por todos os usuários.
            </p>
          </div>
          <button type="button" className="sei-btn sei-btn-secondary" onClick={loadExecutions}>
            <RefreshCw size={15} />
            Atualizar
          </button>
        </div>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Registro de Execuções ({filtered.length})</h2>
          <input
            type="text"
            className="sei-input"
            style={{ maxWidth: 320 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrar por workflow, usuário ou status..."
          />
        </div>

        {error && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th>Workflow</th>
                <th>Executado por</th>
                <th>Status</th>
                <th>Início</th>
                <th>Duração</th>
                <th style={{ textAlign: 'right' }}>Saída</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando execuções...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhuma execução registrada ainda.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id}>
                    <td style={{ fontWeight: 600 }}>{item.workflowName}</td>
                    <td>
                      <span
                        className="sei-role-badge sei-role-badge--common"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textTransform: 'none' }}
                      >
                        <User size={12} />
                        {item.executedBy}
                      </span>
                    </td>
                    <td>{renderStatusBadge(item.status)}</td>
                    <td style={{ color: 'var(--muted)' }}>
                      {new Date(item.startedAt).toLocaleString('pt-BR')}
                    </td>
                    <td style={{ color: 'var(--muted)' }}>{formatDuration(item.durationMs)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <ActionMenu
                        ariaLabel={`Opções da execução ${item.workflowName}`}
                        items={[
                          {
                            label: 'Ver Console',
                            icon: <Eye size={14} />,
                            onClick: () => setSelected(item),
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

      {selected && (
        <div
          className="sei-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="sei-modal"
            style={{ maxWidth: 820 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Terminal size={16} />
                <h3 className="sei-modal-title">Execução: {selected.workflowName}</h3>
              </div>
              <button
                type="button"
                className="sei-btn sei-btn-ghost-light sei-btn-sm"
                onClick={() => setSelected(null)}
                aria-label="Fechar"
              >
                <X size={16} />
              </button>
            </div>

            <div className="sei-modal-body">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 14,
                  fontSize: 12.5,
                  color: 'var(--muted)',
                }}
              >
                <span>
                  Usuário: <strong style={{ color: 'var(--text)' }}>{selected.executedBy}</strong>
                </span>
                <span>Status: {renderStatusBadge(selected.status)}</span>
                <span>
                  Início: <strong>{new Date(selected.startedAt).toLocaleString('pt-BR')}</strong>
                </span>
                <span>
                  Duração: <strong>{formatDuration(selected.durationMs)}</strong>
                </span>
              </div>

              {selected.errorMessage && (
                <div className="sei-alert sei-alert-error">{selected.errorMessage}</div>
              )}

              <pre className="flow-terminal" style={{ height: 340, borderRadius: 6 }}>
                {selected.consoleOutput || '(sem saída registrada no console)'}
              </pre>
            </div>

            <div className="sei-modal-footer">
              <button
                type="button"
                className="sei-btn sei-btn-secondary"
                onClick={() => setSelected(null)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
