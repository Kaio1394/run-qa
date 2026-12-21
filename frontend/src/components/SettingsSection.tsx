import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Power, Trash2, UserPlus } from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  createUser,
  deleteUser,
  getMe,
  getUsers,
  Role,
  updateUser,
  UserDto,
} from '../api/client';

interface SettingsSectionProps {
  user: UserDto;
}

export function SettingsSection({ user }: SettingsSectionProps) {
  const isAdmin = user.role === 'ADMIN';
  const [profile, setProfile] = useState<UserDto>(user);
  const [users, setUsers] = useState<UserDto[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('COMMON');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    try {
      const list = await getUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao listar usuários.');
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    getMe()
      .then((me) => setProfile(me))
      .catch(() => {});
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await createUser({
        username: username.trim(),
        password,
        fullName: fullName.trim() || undefined,
        role,
      });
      setUsername('');
      setPassword('');
      setFullName('');
      setRole('COMMON');
      setSuccess('Usuário cadastrado com sucesso.');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (target: UserDto) => {
    setError(null);
    setSuccess(null);
    try {
      await updateUser({ id: target.id, active: !target.active });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar usuário.');
    }
  };

  const handleDeleteUser = async (target: UserDto) => {
    if (target.id === profile.id) {
      setError('Você não pode excluir seu próprio usuário autenticado.');
      return;
    }
    if (!window.confirm(`Deseja realmente remover o usuário "${target.username}"?`)) return;
    setError(null);
    setSuccess(null);
    try {
      await deleteUser(target.id);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover usuário.');
    }
  };

  return (
    <>
      <section className="sei-card">
        <h1 className="sei-section-title">Configurações</h1>
        <p className="sei-section-subtitle">
          Dados do perfil autenticado{isAdmin ? ' e gestão institucional de usuários.' : '.'}
        </p>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Perfil e Sessão</h2>
        </div>
        <div className="sei-stats-grid">
          <div className="sei-stat-box">
            <div className="sei-stat-label">Usuário</div>
            <div className="sei-stat-value">{profile.username}</div>
          </div>
          <div className="sei-stat-box">
            <div className="sei-stat-label">Nome Completo</div>
            <div className="sei-stat-value">{profile.fullName || 'Não informado'}</div>
          </div>
          <div className="sei-stat-box">
            <div className="sei-stat-label">Perfil (Role)</div>
            <div className="sei-stat-value">
              <span
                className={`sei-role-badge ${
                  profile.role === 'ADMIN' ? 'sei-role-badge--admin' : 'sei-role-badge--common'
                }`}
              >
                {profile.role}
              </span>
            </div>
          </div>
          <div className="sei-stat-box">
            <div className="sei-stat-label">Status</div>
            <div className="sei-stat-value">
              <span
                className={`sei-status-badge ${
                  profile.active ? 'sei-status-badge--active' : 'sei-status-badge--inactive'
                }`}
              >
                {profile.active ? 'Ativo' : 'Inativo'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {isAdmin && (
        <>
          <section className="sei-card">
            <div className="sei-card-header">
              <h2 className="sei-card-title">Cadastrar Novo Usuário</h2>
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

            <form onSubmit={handleCreateUser}>
              <div className="sei-form-grid">
                <div className="sei-field">
                  <label htmlFor="new-username">Usuário</label>
                  <input
                    id="new-username"
                    className="sei-input"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ex.: analista.qa"
                    required
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="new-password">Senha</label>
                  <input
                    id="new-password"
                    className="sei-input"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    minLength={6}
                    required
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="new-fullname">Nome Completo (Opcional)</label>
                  <input
                    id="new-fullname"
                    className="sei-input"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex.: Maria Silva"
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="new-role">Perfil</label>
                  <select
                    id="new-role"
                    className="sei-select"
                    value={role}
                    onChange={(e) => setRole(e.target.value as Role)}
                  >
                    <option value="COMMON">COMMON</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </div>

              <div style={{ marginTop: 14 }}>
                <button type="submit" className="sei-btn sei-btn-primary" disabled={submitting}>
                  <UserPlus size={15} />
                  {submitting ? 'Cadastrando...' : 'Cadastrar Usuário'}
                </button>
              </div>
            </form>
          </section>

          <section className="sei-card">
            <div className="sei-card-header">
              <h2 className="sei-card-title">Usuários Cadastrados ({users.length})</h2>
            </div>

            <div className="sei-table-wrap">
              <table className="sei-table">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Nome Completo</th>
                    <th>Perfil</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                        Carregando usuários...
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                        Nenhum usuário cadastrado.
                      </td>
                    </tr>
                  ) : (
                    users.map((item) => (
                      <tr key={item.id}>
                        <td style={{ fontWeight: 600 }}>{item.username}</td>
                        <td style={{ color: 'var(--muted)' }}>{item.fullName || '—'}</td>
                        <td>
                          <span
                            className={`sei-role-badge ${
                              item.role === 'ADMIN'
                                ? 'sei-role-badge--admin'
                                : 'sei-role-badge--common'
                            }`}
                          >
                            {item.role}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`sei-status-badge ${
                              item.active ? 'sei-status-badge--active' : 'sei-status-badge--inactive'
                            }`}
                          >
                            {item.active ? 'Ativo' : 'Inativo'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <ActionMenu
                            ariaLabel={`Opções do usuário ${item.username}`}
                            items={[
                              {
                                label: item.active ? 'Inativar' : 'Ativar',
                                icon: <Power size={14} />,
                                disabled: item.id === profile.id,
                                onClick: () => handleToggleActive(item),
                              },
                              {
                                label: 'Remover',
                                icon: <Trash2 size={14} />,
                                danger: true,
                                disabled: item.id === profile.id,
                                onClick: () => handleDeleteUser(item),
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
        </>
      )}
    </>
  );
}
