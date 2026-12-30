import { useEffect, useState } from 'react';
import { CalendarClock, Database, Globe, History, Home, Radio, ScrollText, Server, Settings, LogOut, ShieldCheck, Terminal, Workflow } from 'lucide-react';
import { ApiVersionDto, getApiVersion, UserDto } from '../api/client';
import { useI18n } from '../i18n/I18nContext';
import { HomeSection } from '../components/HomeSection';
import { AgentApisSection } from '../components/AgentApisSection';
import { FlowSection } from '../components/FlowSection';
import { SchedulesSection } from '../components/SchedulesSection';
import { ExecutionsSection } from '../components/ExecutionsSection';
import { SettingsSection } from '../components/SettingsSection';
import { TibcoTemplatesSection } from '../components/TibcoTemplatesSection';
import { DbConnectionsSection } from '../components/DbConnectionsSection';
import { ScriptCardsSection } from '../components/ScriptCardsSection';
import { LogViewerSection } from '../components/LogViewerSection';

export type ActiveTab =
  | 'home'
  | 'agent-apis'
  | 'script-cards'
  | 'log-viewer'
  | 'db-connections'
  | 'tibco-templates'
  | 'flow'
  | 'schedules'
  | 'executions'
  | 'settings';

interface DashboardPageProps {
  user: UserDto;
  onLogout: () => void;
}

export function DashboardPage({ user, onLogout }: DashboardPageProps) {
  const { lang, setLang, t } = useI18n();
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
            <div className="sei-topbar-subtitle">{t('topbar.subtitle')}</div>
          </div>
        </div>

        <div className="sei-topbar-user">
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'rgba(255,255,255,0.12)',
              borderRadius: 6,
              padding: 2,
              gap: 2,
              marginRight: 6,
            }}
            title="Idioma / Language"
          >
            <Globe size={13} style={{ margin: '0 4px', opacity: 0.85 }} />
            <button
              type="button"
              onClick={() => setLang('pt')}
              style={{
                border: 'none',
                borderRadius: 4,
                padding: '3px 7px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: lang === 'pt' ? '#ffffff' : 'transparent',
                color: lang === 'pt' ? '#003366' : '#ffffff',
              }}
            >
              PT
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              style={{
                border: 'none',
                borderRadius: 4,
                padding: '3px 7px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: lang === 'en' ? '#ffffff' : 'transparent',
                color: lang === 'en' ? '#003366' : '#ffffff',
              }}
            >
              EN
            </button>
          </div>
          <span className="sei-user-name">{displayName}</span>
          <span className="sei-role-badge">{user.role}</span>
          <button type="button" className="sei-btn sei-btn-ghost-light sei-btn-sm" onClick={onLogout}>
            <LogOut size={14} />
            {t('topbar.logout')}
          </button>
        </div>
      </header>

      <div className="sei-body">
        <aside className="sei-sidebar">
          <div className="sei-sidebar-header">{t('sidebar.header')}</div>
          <nav className="sei-sidebar-nav">
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => setActiveTab('home')}
            >
              <Home size={16} />
              {t('nav.home')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'agent-apis' ? 'active' : ''}`}
              onClick={() => setActiveTab('agent-apis')}
            >
              <Server size={16} />
              {t('nav.agentApis')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'script-cards' ? 'active' : ''}`}
              onClick={() => setActiveTab('script-cards')}
            >
              <Terminal size={16} />
              {t('nav.scriptCards')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'log-viewer' ? 'active' : ''}`}
              onClick={() => setActiveTab('log-viewer')}
            >
              <ScrollText size={16} />
              {t('nav.logViewer')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'db-connections' ? 'active' : ''}`}
              onClick={() => setActiveTab('db-connections')}
            >
              <Database size={16} />
              {t('nav.dbConnections')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'tibco-templates' ? 'active' : ''}`}
              onClick={() => setActiveTab('tibco-templates')}
            >
              <Radio size={16} />
              {t('nav.tibcoTemplates')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'flow' ? 'active' : ''}`}
              onClick={() => setActiveTab('flow')}
            >
              <Workflow size={16} />
              {t('nav.flow')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'schedules' ? 'active' : ''}`}
              onClick={() => setActiveTab('schedules')}
            >
              <CalendarClock size={16} />
              {t('nav.schedules')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'executions' ? 'active' : ''}`}
              onClick={() => setActiveTab('executions')}
            >
              <History size={16} />
              {t('nav.executions')}
            </button>
            <button
              type="button"
              className={`sei-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <Settings size={16} />
              {t('nav.settings')}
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
          {activeTab === 'script-cards' && <ScriptCardsSection />}
          {activeTab === 'log-viewer' && <LogViewerSection />}
          {activeTab === 'db-connections' && <DbConnectionsSection />}
          {activeTab === 'tibco-templates' && <TibcoTemplatesSection />}
          {activeTab === 'flow' && <FlowSection />}
          {activeTab === 'schedules' && <SchedulesSection onOpenExecutions={() => setActiveTab('executions')} />}
          {activeTab === 'executions' && <ExecutionsSection />}
          {activeTab === 'settings' && <SettingsSection user={user} />}
        </main>
      </div>

      <footer className="sei-footer">
        <span>{t('footer.brand')}</span>
        <span>
          Web v{__APP_VERSION__} • API v{apiVersion?.version ?? (apiError ? 'offline' : '...')}
        </span>
      </footer>
    </div>
  );
}
