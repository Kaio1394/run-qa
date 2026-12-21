import { Activity, ArrowRight, Server, Settings, Shield } from 'lucide-react';
import { ApiVersionDto, UserDto } from '../api/client';
import { ActiveTab } from '../pages/DashboardPage';

interface HomeSectionProps {
  user: UserDto;
  apiVersion: ApiVersionDto | null;
  apiOnline: boolean;
  onNavigate: (tab: ActiveTab) => void;
}

export function HomeSection({ user, apiVersion, apiOnline, onNavigate }: HomeSectionProps) {
  return (
    <>
      <section className="sei-card">
        <h1 className="sei-section-title">Painel Institucional — Run-QA</h1>
        <p className="sei-section-subtitle">
          Bem-vindo(a), <strong>{user.fullName?.trim() || user.username}</strong>. Utilize o menu de
          operações para pesquisar, validar conectividade e gerenciar as APIs Agente do ambiente.
        </p>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Resumo do Ambiente</h2>
        </div>
        <div className="sei-stats-grid">
          <div className="sei-stat-box">
            <div className="sei-stat-label">Conectividade API Principal</div>
            <div className="sei-stat-value" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={18} color={apiOnline ? '#15803d' : '#b91c1c'} />
              <span>{apiOnline ? 'Operacional' : 'Indisponível'}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
              {apiVersion ? `${apiVersion.name} v${apiVersion.version} (${apiVersion.commit})` : 'Sem resposta de /api/v1/public/version'}
            </div>
          </div>

          <div className="sei-stat-box">
            <div className="sei-stat-label">Perfil Autenticado</div>
            <div className="sei-stat-value" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={18} />
              <span>{user.role}</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
              Usuário: <strong>{user.username}</strong>
            </div>
          </div>

          <div className="sei-stat-box">
            <div className="sei-stat-label">Versão Frontend</div>
            <div className="sei-stat-value">v{__APP_VERSION__}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
              Build: {__APP_COMMIT__}
            </div>
          </div>
        </div>
      </section>

      <section className="sei-card">
        <div className="sei-card-header">
          <h2 className="sei-card-title">Atalhos Rápidos</h2>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="sei-btn sei-btn-primary"
            onClick={() => onNavigate('agent-apis')}
          >
            <Server size={16} />
            Gerenciar APIs Agente
            <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="sei-btn sei-btn-secondary"
            onClick={() => onNavigate('settings')}
          >
            <Settings size={16} />
            Configurações e Sessão
            <ArrowRight size={15} />
          </button>
        </div>
      </section>
    </>
  );
}
