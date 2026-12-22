import { useEffect, useState } from 'react';
import {
  getMe,
  getStoredToken,
  setStoredToken,
  setUnauthorizedListener,
  UserDto,
} from './api/client';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { I18nProvider } from './i18n/I18nContext';

export default function App() {
  const [user, setUser] = useState<UserDto | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    setUnauthorizedListener(() => {
      setUser(null);
    });

    const token = getStoredToken();
    if (!token) {
      setChecking(false);
      return;
    }

    getMe()
      .then((me) => setUser(me))
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setChecking(false));

    return () => setUnauthorizedListener(null);
  }, []);

  const handleAuthenticated = (authenticatedUser: UserDto, token: string) => {
    setStoredToken(token);
    setUser(authenticatedUser);
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
  };

  if (checking) {
    return (
      <div className="sei-login-wrapper">
        <div className="sei-card" style={{ padding: '24px 32px', color: 'var(--navy)', fontWeight: 600 }}>
          Verificando sessão ativa...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <I18nProvider>
        <LoginPage onAuthenticated={handleAuthenticated} />
      </I18nProvider>
    );
  }

  return (
    <I18nProvider>
      <DashboardPage user={user} onLogout={handleLogout} />
    </I18nProvider>
  );
}
