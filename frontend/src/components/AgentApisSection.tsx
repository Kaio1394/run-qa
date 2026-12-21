import { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, Power, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  AgentApiDto,
  deleteAgentApi,
  getAgentApis,
  updateAgentApi,
  UserDto,
} from '../api/client';
import { AgentSearchModal } from './AgentSearchModal';
import { ActionMenu } from './ActionMenu';

interface AgentApisSectionProps {
  user: UserDto;
}

export function AgentApisSection({ user }: AgentApisSectionProps) {
  const isAdmin = user.role === 'ADMIN';
  const [agents, setAgents] = useState<AgentApiDto[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<AgentApiDto | null>(null);

  const loadAgents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAgentApis();
      setAgents(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar APIs Agente.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  const filteredAgents = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return agents;
    return agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.url.toLowerCase().includes(q) ||
        (a.description ?? '').toLowerCase().includes(q) ||
        String(a.port ?? '').includes(q)
    );
  }, [agents, filter]);

  const handleOpenCreate = () => {
    setEditingAgent(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (agent: AgentApiDto) => {
    setEditingAgent(agent);
    setModalOpen(true);
  };

  const handleToggleActive = async (agent: AgentApiDto) => {
    try {
      await updateAgentApi({ id: agent.id, active: !agent.active });
      await loadAgents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar status.');
    }
  };

  const handleDelete = async (agent: AgentApiDto) => {
    if (!window.confirm(`Deseja realmente excluir a API Agente "${agent.name}"?`)) return;
    try {
      await deleteAgentApi(agent.id);
      await loadAgents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir API Agente.');
    }
  };

  return (
    <>
      <section className="sei-card">
        <div className="sei-card-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="sei-section-title">APIs Agente</h1>
            <p className="sei-section-subtitle">
              Pesquise conectividade de agentes remotos e gerencie os endpoints cadastrados.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="sei-btn sei-btn-secondary" onClick={loadAgents}>
              <RefreshCw size={15} />
              Atualizar
            </button>
            <button type="button" className="sei-btn sei-btn-primary" onClick={handleOpenCreate}>
              <Search size={15} />
              Pesquisar Agente
            </button>
          </div>
        </div>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Agentes Cadastrados ({filteredAgents.length})</h2>
          <input
            type="text"
            className="sei-input"
            style={{ maxWidth: 300 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrar por nome, URL ou porta..."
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
                <th>Nome</th>
                <th>URL</th>
                <th>Porta</th>
                <th>Descrição</th>
                <th>Status</th>
                {isAdmin && <th style={{ textAlign: 'right' }}>Ações</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando APIs Agente...
                  </td>
                </tr>
              ) : filteredAgents.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 6 : 5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhuma API Agente encontrada.
                  </td>
                </tr>
              ) : (
                filteredAgents.map((agent) => (
                  <tr key={agent.id}>
                    <td style={{ fontWeight: 600 }}>{agent.name}</td>
                    <td>
                      <code>{agent.url}</code>
                    </td>
                    <td>{agent.port ?? '—'}</td>
                    <td style={{ color: 'var(--muted)' }}>{agent.description || '—'}</td>
                    <td>
                      <span
                        className={`sei-status-badge ${
                          agent.active ? 'sei-status-badge--active' : 'sei-status-badge--inactive'
                        }`}
                      >
                        {agent.active ? 'Ativa' : 'Inativa'}
                      </span>
                    </td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right' }}>
                        <ActionMenu
                          ariaLabel={`Opções da API Agente ${agent.name}`}
                          items={[
                            {
                              label: 'Editar',
                              icon: <Edit2 size={14} />,
                              onClick: () => handleOpenEdit(agent),
                            },
                            {
                              label: agent.active ? 'Inativar' : 'Ativar',
                              icon: <Power size={14} />,
                              onClick: () => handleToggleActive(agent),
                            },
                            {
                              label: 'Excluir',
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => handleDelete(agent),
                            },
                          ]}
                        />
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <AgentSearchModal
        isOpen={modalOpen}
        isAdmin={isAdmin}
        editingAgent={editingAgent}
        onClose={() => setModalOpen(false)}
        onSaved={loadAgents}
      />
    </>
  );
}
