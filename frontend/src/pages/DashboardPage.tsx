import { useEffect, useState } from 'react';
import { Database, History, Home, Radio, Server, Settings, LogOut, ShieldCheck, Workflow } from 'lucide-react';
import { ApiVersionDto, getApiVersion, UserDto } from '../api/client';
import { HomeSection } from '../components/HomeSection';
import { AgentApisSection } from '../components/AgentApisSection';
import { FlowSection } from '../components/FlowSection';
import { ExecutionsSection } from '../components/ExecutionsSection';
import { SettingsSection } from '../components/SettingsSection';
import { TibcoTemplatesSection } from '../components/TibcoTemplatesSection';
import { DbConnectionsSection } from '../components/DbConnectionsSection';

export type ActiveTab =
  | 'home'
  | 'agent-apis'
  | 'db-connections'
  | 'tibco-templates'
  | 'flow'
  | 'executions'
  | 'settings';

interface DashboardPageProps {
  user: UserDto;
  onLogout: () => void;
}

export function DashboardPage({ user, onLogout }: DashboardPageProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [apiVersion, setApiVersion] = useState<ApiVersionDto | null>(null);
  const [apiError, setApiError] = useState(false);

  useEffect(() => {
    getApiVersion()
      .then((info) => {
        setApiVersion(info);
        setApiError(false);
      })
      .catch(() => {
        setApiError(true);
      });
  }, []);

  const displayName = user.fullName?.trim() || user.username;

  return (
    <div className="sei-page">
      <header className="sei-topbar">
        <div className="sei-topbar-brand">
          <div className="sei-topbar-icon">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="sei-topbar-title">RUN-QA</div>
            <div className="sei-topbar-subtitle">Sistema Institucional de Automação e Agentes</div>
          </div>
        </div>

        <div className="sei-topbar-user">
          <span className="sei-user-name">{displayName}</span>
          <span className="sei-role-badge">{user.role}</span>
          <button type="button" className="sei-btn sei-btn-ghost-light sei-btn-sm" onClick={onLogout}>
            <LogOut size={14} />
            Sair
          </button>
        </div>
      </header>

      <div className="sei-body">
        <aside className="sei-sidebar">
          <div className="sei-sidebar-header">MENU DE OPERAÇÕES</div>
          <nav className="sei-sidebar-nav">
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => setActiveTab('home')}
            >
              <Home size={16} />
              Início
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'agent-apis' ? 'active' : ''}`}
              onClick={() => setActiveTab('agent-apis')}
            >
              <Server size={16} />
              APIs Agente
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'db-connections' ? 'active' : ''}`}
              onClick={() => setActiveTab('db-connections')}
            >
              <Database size={16} />
              Bancos de Dados
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'tibco-templates' ? 'active' : ''}`}
              onClick={() => setActiveTab('tibco-templates')}
            >
              <Radio size={16} />
              Templates TIBCO
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'flow' ? 'active' : ''}`}
              onClick={() => setActiveTab('flow')}
            >
              <Workflow size={16} />
              Fluxo
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'executions' ? 'active' : ''}`}
              onClick={() => setActiveTab('executions')}
            >
              <History size={16} />
              Execuções
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <Settings size={16} />
              Configurações
            </button>
          </nav>
        </aside>

        <main className="sei-main">
          {activeTab === 'home' && (
            <HomeSection
              user={user}
              apiVersion={apiVersion}
              apiOnline={!apiError && apiVersion !== null}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'agent-apis' && <AgentApisSection user={user} />}
          {activeTab === 'db-connections' && <DbConnectionsSection />}
          {activeTab === 'tibco-templates' && <TibcoTemplatesSection />}
          {activeTab === 'flow' && <FlowSection />}
          {activeTab === 'executions' && <ExecutionsSection />}
          {activeTab === 'settings' && <SettingsSection user={user} />}
        </main>
      </div>

      <footer className="sei-footer">
        <span>Run-QA • Sistema Institucional</span>
        <span>
          Web v{__APP_VERSION__} • API v{apiVersion?.version ?? (apiError ? 'offline' : '...')}
        </span>
      </footer>
    </div>
  );
}
