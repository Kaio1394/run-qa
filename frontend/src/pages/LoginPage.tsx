import { FormEvent, useEffect, useState } from 'react';
import { ShieldCheck, Lock, UserPlus, AlertCircle } from 'lucide-react';
import {
  BootstrapStatusDto,
  getBootstrapStatus,
  login,
  register,
  UserDto,
} from '../api/client';

interface LoginPageProps {
  onAuthenticated: (user: UserDto, token: string) => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [bootstrap, setBootstrap] = useState<BootstrapStatusDto | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getBootstrapStatus()
      .then((status) => {
        setBootstrap(status);
        if (status.firstUserBootstrap) {
          setMode('register');
        }
      })
      .catch(() => {
        setBootstrap({ registrationOpen: false, firstUserBootstrap: false });
      });
  }, []);

  const canRegister = Boolean(bootstrap?.firstUserBootstrap || bootstrap?.registrationOpen);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response =
        mode === 'register'
          ? await register(username.trim(), password, fullName.trim() || undefined)
          : await login(username.trim(), password);
      onAuthenticated(response.user, response.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sei-login-wrapper">
      <div className="sei-login-card">
        <div className="sei-login-header">
          <div className="sei-topbar-brand">
            <div className="sei-topbar-icon">
              <ShieldCheck size={20} />
            </div>
            <div>
              <div className="sei-topbar-title">RUN-QA</div>
              <div className="sei-topbar-subtitle">Sistema Institucional de Qualidade</div>
            </div>
          </div>

          {canRegister && (
            <div className="sei-pill-toggle">
              <button
                type="button"
                className={`sei-pill-btn ${mode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
              >
                Login
              </button>
              <button
                type="button"
                className={`sei-pill-btn ${mode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
              >
                {bootstrap?.firstUserBootstrap ? 'Criar Administrador Inicial' : 'Cadastrar'}
              </button>
            </div>
          )}
        </div>

        <form className="sei-login-body" onSubmit={handleSubmit}>
          <h2 className="sei-login-section-title">
            {mode === 'register'
              ? bootstrap?.firstUserBootstrap
                ? 'CRIAÇÃO DO ADMINISTRADOR INICIAL'
                : 'CADASTRO DE NOVO USUÁRIO'
              : 'AUTENTICAÇÃO DE USUÁRIO CADASTRADO'}
          </h2>

          {bootstrap?.firstUserBootstrap && mode === 'register' && (
            <div className="sei-alert sei-alert-info">
              Nenhum usuário cadastrado ainda. O primeiro cadastro receberá automaticamente o perfil{' '}
              <strong>ADMIN</strong>.
            </div>
          )}

          {error && (
            <div className="sei-alert sei-alert-error">
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <div className="sei-field">
            <label htmlFor="username">Usuário</label>
            <input
              id="username"
              className="sei-input"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Informe seu nome de usuário"
              required
              autoComplete="username"
            />
          </div>

          {mode === 'register' && (
            <div className="sei-field">
              <label htmlFor="fullName">Nome Completo (Opcional)</label>
              <input
                id="fullName"
                className="sei-input"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex.: Administrador QA"
                autoComplete="name"
              />
            </div>
          )}

          <div className="sei-field">
            <label htmlFor="password">Senha</label>
            <input
              id="password"
              className="sei-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Mínimo de 6 caracteres' : 'Informe sua senha'}
              minLength={mode === 'register' ? 6 : undefined}
              required
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
          </div>

          <button
            type="submit"
            className="sei-btn sei-btn-primary"
            disabled={loading}
            style={{ width: '100%', padding: '11px 16px', marginTop: 4 }}
          >
            {mode === 'register' ? <UserPlus size={16} /> : <Lock size={16} />}
            {loading
              ? 'Processando...'
              : mode === 'register'
                ? 'CRIAR ADMINISTRADOR E ACESSAR'
                : 'CONFIRMAR ACESSO'}
          </button>
        </form>

        <div className="sei-login-footer">
          <span>Terminal: RUN-QA-WEB</span>
          <span className="sei-status-ok">STATUS: OPERACIONAL</span>
        </div>
      </div>
    </div>
  );
}
