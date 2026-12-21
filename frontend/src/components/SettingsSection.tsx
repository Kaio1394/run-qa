import { FormEvent, useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Power, Save, Trash2, UserPlus, X } from 'lucide-react';
import { ActionMenu } from './ActionMenu';
import {
  changeMyPassword,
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

  // Self password change (all users)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);

  // Admin: create user
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('COMMON');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Admin: edit user modal
  const [editingUser, setEditingUser] = useState<UserDto | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editFullName, setEditFullName] = useState('');
  const [editRole, setEditRole] = useState<Role>('COMMON');
  const [editPassword, setEditPassword] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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

  const handleChangeMyPassword = async (e: FormEvent) => {
    e.preventDefault();
    setPassError(null);
    setPassSuccess(null);

    if (newPassword.length < 6) {
      setPassError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassError('A confirmação da nova senha não confere.');
      return;
    }

    setChangingPass(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPassSuccess('Senha alterada com sucesso.');
    } catch (err) {
      setPassError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setChangingPass(false);
    }
  };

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

  const openEditModal = (target: UserDto) => {
    setEditingUser(target);
    setEditUsername(target.username);
    setEditFullName(target.fullName || '');
    setEditRole(target.role);
    setEditPassword('');
    setEditError(null);
  };

  const handleSaveEditUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    if (editPassword.trim() && editPassword.length < 6) {
      setEditError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setSavingEdit(true);
    try {
      const updated = await updateUser({
        id: editingUser.id,
        username: editUsername.trim(),
        fullName: editFullName.trim(),
        role: editRole,
        password: editPassword.trim() ? editPassword : undefined,
      });
      if (updated.id === profile.id) {
        setProfile(updated);
      }
      setEditingUser(null);
      setSuccess(`Usuário "${updated.username}" atualizado com sucesso.`);
      await loadUsers();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao salvar alterações do usuário.');
    } finally {
      setSavingEdit(false);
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
          Dados do perfil autenticado, alteração de senha{isAdmin ? ' e gestão institucional de usuários.' : '.'}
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

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Alterar Minha Senha</h2>
        </div>

        {passError && (
          <div className="sei-alert sei-alert-error" style={{ marginBottom: 14 }}>
            {passError}
          </div>
        )}
        {passSuccess && (
          <div className="sei-alert sei-alert-success" style={{ marginBottom: 14 }}>
            {passSuccess}
          </div>
        )}

        <form onSubmit={handleChangeMyPassword}>
          <div className="sei-form-grid">
            <div className="sei-field">
              <label htmlFor="self-current-password">Senha Atual</label>
              <input
                id="self-current-password"
                className="sei-input"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Informe sua senha atual"
                required
              />
            </div>

            <div className="sei-field">
              <label htmlFor="self-new-password">Nova Senha</label>
              <input
                id="self-new-password"
                className="sei-input"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                minLength={6}
                required
              />
            </div>

            <div className="sei-field">
              <label htmlFor="self-confirm-password">Confirmar Nova Senha</label>
              <input
                id="self-confirm-password"
                className="sei-input"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                minLength={6}
                required
              />
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <button type="submit" className="sei-btn sei-btn-primary" disabled={changingPass}>
              <KeyRound size={15} />
              {changingPass ? 'Alterando...' : 'Alterar Senha'}
            </button>
          </div>
        </form>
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
                                label: 'Editar',
                                icon: <Pencil size={14} />,
                                onClick: () => openEditModal(item),
                              },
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

      {editingUser && (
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
          onClick={() => !savingEdit && setEditingUser(null)}
        >
          <div
            className="sei-card"
            style={{ width: '100%', maxWidth: 520, margin: 0, boxShadow: '0 20px 50px rgba(0,0,0,0.22)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sei-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="sei-card-title">Editar Usuário — {editingUser.username}</h2>
              <button
                type="button"
                className="sei-btn sei-btn-secondary"
                style={{ padding: '4px 8px' }}
                onClick={() => setEditingUser(null)}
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

            <form onSubmit={handleSaveEditUser}>
              <div style={{ display: 'grid', gap: 12 }}>
                <div className="sei-field">
                  <label htmlFor="edit-username">Usuário</label>
                  <input
                    id="edit-username"
                    className="sei-input"
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    required
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="edit-fullname">Nome Completo</label>
                  <input
                    id="edit-fullname"
                    className="sei-input"
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    placeholder="Opcional"
                  />
                </div>

                <div className="sei-field">
                  <label htmlFor="edit-role">Perfil</label>
                  <select
                    id="edit-role"
                    className="sei-select"
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as Role)}
                    disabled={editingUser.id === profile.id}
                  >
                    <option value="COMMON">COMMON</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>

                <div className="sei-field">
                  <label htmlFor="edit-password">Nova Senha (deixe em branco para manter a atual)</label>
                  <input
                    id="edit-password"
                    className="sei-input"
                    type="password"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    minLength={6}
                  />
                </div>
              </div>

              <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="sei-btn sei-btn-secondary"
                  onClick={() => setEditingUser(null)}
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
