import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Database, Pencil, Plug, Power, Plus, Save, Trash2, X } from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  createDbConnection,
  DbConnectionDto,
  DbType,
  deleteDbConnection,
  getDbConnections,
  testDbConnection,
  updateDbConnection,
} from '../api/client';

const DEFAULT_PORTS: Record<DbType, string> = {
  ORACLE: '1521',
  POSTGRESQL: '5432',
  MYSQL: '3306',
  SQLSERVER: '1433',
  H2: '',
};

export function DbConnectionsSection() {
  const [connections, setConnections] = useState<DbConnectionDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  // Create form
  const [name, setName] = useState('');
  const [dbType, setDbType] = useState<DbType>('ORACLE');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('1521');
  const [databaseName, setDatabaseName] = useState('');
  const [jdbcUrl, setJdbcUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<DbConnectionDto | null>(null);
  const [editName, setEditName] = useState('');
  const [editDbType, setEditDbType] = useState<DbType>('ORACLE');
  const [editHost, setEditHost] = useState('');
  const [editPort, setEditPort] = useState('');
  const [editDatabaseName, setEditDatabaseName] = useState('');
  const [editJdbcUrl, setEditJdbcUrl] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const list = await getDbConnections();
      setConnections(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao listar conexões de banco.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  const handleDbTypeChange = (nextType: DbType) => {
    setDbType(nextType);
    setPort(DEFAULT_PORTS[nextType]);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await createDbConnection({
        name: name.trim(),
        dbType,
        host: host.trim() || undefined,
        port: port.trim() ? Number(port) : null,
        databaseName: databaseName.trim() || undefined,
        jdbcUrl: jdbcUrl.trim() || undefined,
        username: username.trim() || undefined,
        password: password || undefined,
        description: description.trim() || undefined,
        active: true,
      });
      setName('');
      setHost('');
      setPort(DEFAULT_PORTS[dbType]);
      setDatabaseName('');
      setJdbcUrl('');
      setUsername('');
      setPassword('');
      setDescription('');
      setSuccess('Conexão de banco cadastrada com sucesso.');
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar conexão.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestForm = async () => {
    setError(null);
    setSuccess(null);
    setTesting(true);
    try {
      const res = await testDbConnection({
        dbType,
        host: host.trim() || undefined,
        port: port.trim() ? Number(port) : null,
        databaseName: databaseName.trim() || undefined,
        jdbcUrl: jdbcUrl.trim() || undefined,
        username: username.trim() || undefined,
        password: password || undefined,
      });
      if (res.reachable) {
        setSuccess(`${res.message} (${res.resolvedJdbcUrl})`);
      } else {
        setError(`${res.message} (${res.resolvedJdbcUrl})`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao testar conexão.');
    } finally {
      setTesting(false);
    }
  };

  const handleTestSaved = async (conn: DbConnectionDto) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await testDbConnection({ connectionId: conn.id });
      if (res.reachable) {
        setSuccess(`[${conn.name}] ${res.message}`);
      } else {
        setError(`[${conn.name}] ${res.message}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao testar conexão.');
    }
  };

  const openEditModal = (conn: DbConnectionDto) => {
    setEditing(conn);
    setEditName(conn.name);
    setEditDbType(conn.dbType);
    setEditHost(conn.host || '');
    setEditPort(conn.port != null ? String(conn.port) : '');
    setEditDatabaseName(conn.databaseName || '');
    setEditJdbcUrl(conn.jdbcUrl || '');
    setEditUsername(conn.username || '');
    setEditPassword('');
    setEditDescription(conn.description || '');
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      await updateDbConnection({
        id: editing.id,
        name: editName.trim(),
        dbType: editDbType,
        host: editHost.trim(),
        port: editPort.trim() ? Number(editPort) : null,
        databaseName: editDatabaseName.trim(),
        jdbcUrl: editJdbcUrl.trim(),
        username: editUsername.trim(),
        password: editPassword || undefined,
        description: editDescription.trim(),
      });
      setEditing(null);
      setSuccess('Conexão atualizada com sucesso.');
      await loadConnections();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar conexão.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (conn: DbConnectionDto) => {
    setError(null);
    setSuccess(null);
    try {
      await updateDbConnection({ id: conn.id, active: !conn.active });
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status.');
    }
  };

  const handleDelete = async (conn: DbConnectionDto) => {
    if (!window.confirm(`Deseja realmente remover a conexão "${conn.name}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteDbConnection(conn.id);
      setSuccess(`Conexão "${conn.name}" removida com sucesso.`);
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover conexão.');
    }
  };

  return (
    <>
      <section className="sei-card">
        <h1 className="sei-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Database size={20} />
          Bancos de Dados
        </h1>
        <p className="sei-section-subtitle">
          Cadastre conexões de banco (Oracle, PostgreSQL, MySQL, SQL Server, H2) para reutilizar no nó SQL do editor de Fluxos.
        </p>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Nova Conexão de Banco</h2>
        </div>

        {error && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}
        {success && (
          <div className="sei-alert sei-alert-success" style={{ marginBottom: 14 }}>
            {success}
          </div>
        )}

        <form onSubmit={handleCreate}>
          <div className="sei-form-grid">
            <div className="sei-field">
              <label htmlFor="db-name">Nome da Conexão</label>
              <input
                id="db-name"
                className="sei-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Oracle PRE-PROD"
                required
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-type">Tipo de Banco</label>
              <select
                id="db-type"
                className="sei-select"
                value={dbType}
                onChange={(e) => handleDbTypeChange(e.target.value as DbType)}
              >
                <option value="ORACLE">Oracle (Thin JDBC)</option>
                <option value="POSTGRESQL">PostgreSQL</option>
                <option value="MYSQL">MySQL</option>
                <option value="SQLSERVER">SQL Server</option>
                <option value="H2">H2</option>
              </select>
            </div>

            <div className="sei-field">
              <label htmlFor="db-host">Host / IP</label>
              <input
                id="db-host"
                className="sei-input"
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="Ex.: 10.10.0.50"
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-port">Porta</label>
              <input
                id="db-port"
                className="sei-input"
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="1521"
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-service">
                {dbType === 'ORACLE' ? 'Service Name (ou :SID)' : 'Database'}
              </label>
              <input
                id="db-service"
                className="sei-input"
                type="text"
                value={databaseName}
                onChange={(e) => setDatabaseName(e.target.value)}
                placeholder={dbType === 'ORACLE' ? 'Ex.: ORCLPDB1 ou :ORCL' : 'Ex.: run_qa'}
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-user">Usuário</label>
              <input
                id="db-user"
                className="sei-input"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ex.: QA_USER"
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-pass">Senha</label>
              <input
                id="db-pass"
                className="sei-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Senha do banco"
              />
            </div>

            <div className="sei-field">
              <label htmlFor="db-desc">Descrição (Opcional)</label>
              <input
                id="db-desc"
                className="sei-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Base de regressão GPS"
              />
            </div>
          </div>

          <div className="sei-field" style={{ marginTop: 12 }}>
            <label htmlFor="db-jdbc-url">JDBC URL Customizada (Opcional — sobrescreve Host/Porta/Service)</label>
            <input
              id="db-jdbc-url"
              className="sei-input"
              type="text"
              value={jdbcUrl}
              onChange={(e) => setJdbcUrl(e.target.value)}
              placeholder="Ex.: jdbc:oracle:thin:@(DESCRIPTION=(ADDRESS=...))"
            />
          </div>

          <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
            <button type="submit" className="sei-btn sei-btn-primary" disabled={submitting}>
              <Plus size={15} />
              {submitting ? 'Salvando...' : 'Cadastrar Conexão'}
            </button>
            <button
              type="button"
              className="sei-btn sei-btn-secondary"
              onClick={handleTestForm}
              disabled={testing}
            >
              <Plug size={15} />
              {testing ? 'Testando...' : 'Testar Conexão'}
            </button>
          </div>
        </form>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Conexões Cadastradas ({connections.length})</h2>
        </div>

        <div className="sei-table-wrap">
          <table className="sei-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Destino</th>
                <th>Usuário</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Carregando conexões...
                  </td>
                </tr>
              ) : connections.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    Nenhuma conexão de banco cadastrada.
                  </td>
                </tr>
              ) : (
                connections.map((conn) => (
                  <tr key={conn.id}>
                    <td style={{ fontWeight: 600 }}>{conn.name}</td>
                    <td>
                      <span className="sei-role-badge sei-role-badge--common">{conn.dbType}</span>
                    </td>
                    <td style={{ fontSize: 12, fontFamily: 'monospace' }}>
                      {conn.jdbcUrl
                        ? conn.jdbcUrl
                        : `${conn.host || '—'}${conn.port ? `:${conn.port}` : ''}${conn.databaseName ? `/${conn.databaseName}` : ''}`}
                    </td>
                    <td>{conn.username || '—'}</td>
                    <td>
                      <span
                        className={`sei-status-badge ${
                          conn.active ? 'sei-status-badge--active' : 'sei-status-badge--inactive'
                        }`}
                      >
                        {conn.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <ActionMenu
                        ariaLabel={`Opções da conexão ${conn.name}`}
                        items={[
                          {
                            label: 'Testar Conexão',
                            icon: <Plug size={14} />,
                            onClick: () => handleTestSaved(conn),
                          },
                          {
                            label: 'Editar',
                            icon: <Pencil size={14} />,
                            onClick: () => openEditModal(conn),
                          },
                          {
                            label: conn.active ? 'Inativar' : 'Ativar',
                            icon: <Power size={14} />,
                            onClick: () => handleToggleActive(conn),
                          },
                          {
                            label: 'Remover',
                            icon: <Trash2 size={14} />,
                            danger: true,
                            onClick: () => handleDelete(conn),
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

      {editing && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 16,
          }}
          onClick={() => !savingEdit && setEditing(null)}
        >
          <div
            className="sei-card"
            style={{ width: '100%', maxWidth: 620, margin: 0, boxShadow: '0 20px 50px rgba(0,0,0,0.22)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="sei-card-title">Editar Conexão — {editing.name}</h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary"
                style={{ padding: '4px 8px' }}
                onClick={() => setEditing(null)}
                disabled={savingEdit}
                aria-label="Fechar"
              >
                <X size={15} />
              </button>
            </div>

            {editError && (
              <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit}>
              <div className="sei-form-grid">
                <div className="sei-field">
                  <label htmlFor="edit-db-name">Nome</label>
                  <input
                    id="edit-db-name"
                    className="sei-input"
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-type">Tipo</label>
                  <select
                    id="edit-db-type"
                    className="sei-select"
                    value={editDbType}
                    onChange={(e) => setEditDbType(e.target.value as DbType)}
                  >
                    <option value="ORACLE">Oracle (Thin JDBC)</option>
                    <option value="POSTGRESQL">PostgreSQL</option>
                    <option value="MYSQL">MySQL</option>
                    <option value="SQLSERVER">SQL Server</option>
                    <option value="H2">H2</option>
                  </select>
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-host">Host</label>
                  <input
                    id="edit-db-host"
                    className="sei-input"
                    type="text"
                    value={editHost}
                    onChange={(e) => setEditHost(e.target.value)}
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-port">Porta</label>
                  <input
                    id="edit-db-port"
                    className="sei-input"
                    type="number"
                    value={editPort}
                    onChange={(e) => setEditPort(e.target.value)}
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-service">Service / Database</label>
                  <input
                    id="edit-db-service"
                    className="sei-input"
                    type="text"
                    value={editDatabaseName}
                    onChange={(e) => setEditDatabaseName(e.target.value)}
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-user">Usuário</label>
                  <input
                    id="edit-db-user"
                    className="sei-input"
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-pass">Nova Senha (vazio mantém atual)</label>
                  <input
                    id="edit-db-pass"
                    className="sei-input"
                    type="password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                  />
                </div>
                <div className="sei-field">
                  <label htmlFor="edit-db-desc">Descrição</label>
                  <input
                    id="edit-db-desc"
                    className="sei-input"
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                  />
                </div>
              </div>

              <div className="sei-field" style={{ marginTop: 12 }}>
                <label htmlFor="edit-db-jdbc">JDBC URL Customizada (Opcional)</label>
                <input
                  id="edit-db-jdbc"
                  className="sei-input"
                  type="text"
                  value={editJdbcUrl}
                  onChange={(e) => setEditJdbcUrl(e.target.value)}
                />
              </div>

              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary"
                  onClick={() => setEditing(null)}
                  disabled={savingEdit}
                >
                  Cancelar
                </button>
                <button type="submit" className="sei-btn sei-btn-primary" disabled={savingEdit}>
                  <Save size={15} />
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
