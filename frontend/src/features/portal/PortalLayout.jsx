import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { useOnline } from '../../shared/lib/hooks.js';
import { Button, Icon, Loading } from '../../shared/ui/index.jsx';

const PortalContext = createContext(null);

export function usePortal() {
  return useContext(PortalContext);
}

export function PortalShell({ children, learner, onSignOut }) {
  const online = useOnline();

  return (
    <div className="portal">
      <header className="portal-bar">
        <Link to={learner ? '/learn/home' : '/learn'} className="brand">
          <span className="brand-mark">
            <img src="/Health-Learners-logo.png" alt="" />
          </span>
          <span className="brand-name">
            <strong>Healthy Learners</strong>
            <span>Learner portal</span>
          </span>
        </Link>
        <span className="grow" />
        {learner ? (
          <Button variant="ghost" size="sm" icon="logout" onClick={onSignOut}>
            Sign out
          </Button>
        ) : null}
      </header>
      <main className="portal-body">{children}</main>
      <footer className="portal-foot">
        Healthy Learners Training Tracking System · <Link to="/verify">Verify a certificate</Link>
      </footer>
      {!online ? (
        <div className="offline-banner" role="status">
          <Icon name="wifiOff" />
          You are offline. Your answers are saved on this device and will be sent when you reconnect.
        </div>
      ) : null}
    </div>
  );
}

/** Authenticated learner area: loads /learner/me and provides it to child routes. */
export function PortalLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState({ loading: true, data: null });

  const refresh = useCallback(async () => {
    try {
      const response = await api.get('/learner/me');
      setState({ loading: false, data: response.data });

      return response.data;
    } catch (error) {
      if (error.status === 401) {
        navigate(`/learn?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      } else {
        setState({ loading: false, data: null, error });
      }

      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function signOut() {
    await api.post('/learner/logout').catch(() => {});
    navigate('/learn', { replace: true });
  }

  if (state.loading) {
    return (
      <PortalShell>
        <Loading label="Loading your trainings…" />
      </PortalShell>
    );
  }

  return (
    <PortalContext.Provider value={{ ...state.data, refresh }}>
      <PortalShell learner={state.data?.learner} onSignOut={signOut}>
        {state.error ? <p className="muted">{state.error.message}</p> : <Outlet />}
      </PortalShell>
    </PortalContext.Provider>
  );
}
