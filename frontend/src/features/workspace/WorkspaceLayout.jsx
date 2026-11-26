import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../shared/lib/api.js';
import { PERSONA_LABELS, personaFor } from '../../shared/lib/format.js';
import { Avatar, Button, EmptyState, Icon, Loading } from '../../shared/ui/index.jsx';
import { useTheme } from '../../app/theme.jsx';
import { SessionProvider } from './session.jsx';

const NAV = [
  { section: 'Overview' },
  { to: '/app', label: 'Dashboard', icon: 'dashboard', end: true },
  { section: 'Training' },
  { to: '/app/cohorts', label: 'Cohorts', icon: 'cohorts' },
  { to: '/app/registrations', label: 'Registrations', icon: 'userPlus', badge: 'pending' },
  { to: '/app/learners', label: 'Learners', icon: 'learner' },
  { to: '/app/assessments', label: 'Programmes & tests', icon: 'clipboard', personas: ['admin', 'coordinator'] },
  { to: '/app/reports', label: 'Reports & exports', icon: 'download' },
  { section: 'Administration', personas: ['admin', 'coordinator'] },
  { to: '/app/schools', label: 'Schools', icon: 'school', personas: ['admin', 'coordinator'] },
  { to: '/app/users', label: 'Users & roles', icon: 'shield', personas: ['admin'] },
  { to: '/app/audit', label: 'Audit trail', icon: 'list', personas: ['admin'] },
];

export function WorkspaceLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isDark, toggleTheme } = useTheme();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let active = true;

    api
      .get('/auth/me')
      .then((response) => active && setUser(response.data.user))
      .catch(() => active && navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true }))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setNavOpen(false);

    if (user) {
      api.get('/registrations/summary').then((response) => setPendingCount(response.data.pending)).catch(() => {});
    }
    window.scrollTo({ top: 0 });
  }, [location.pathname, user]);

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  if (loading) {
    return <Loading label="Opening your workspace…" />;
  }

  if (!user) {
    return null;
  }

  const persona = personaFor(user);

  if (!persona) {
    return (
      <div className="auth-panel" style={{ minHeight: '100vh' }}>
        <div className="card card-pad" style={{ maxWidth: 480 }}>
          <EmptyState icon="lock" title="No workspace access" action={<Button onClick={signOut}>Sign out</Button>}>
            Your account ({user.role?.name}) is not assigned to a Healthy Learners role. Ask a System Administrator to grant
            Coordinator or Trainer access.
          </EmptyState>
        </div>
      </div>
    );
  }

  const items = NAV.filter((item) => !item.personas || item.personas.includes(persona));

  return (
    <SessionProvider user={user} onUserChange={setUser}>
      <div className={`shell ${navOpen ? 'nav-open' : ''}`}>
        <aside className="sidebar" aria-label="Main navigation">
          <NavLink to="/app" className="brand">
            <span className="brand-mark">
              <img src="/Health-Learners-logo.png" alt="" />
            </span>
            <span className="brand-name">
              <strong>Healthy Learners</strong>
              <span>Training Tracker</span>
            </span>
          </NavLink>

          <nav className="nav">
            {items.map((item) =>
              item.section ? (
                <div key={item.section} className="nav-section">
                  {item.section}
                </div>
              ) : (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                  <Icon name={item.icon} />
                  {item.label}
                  {item.badge && pendingCount > 0 ? <span className="nav-badge" aria-label={`${pendingCount} pending`}>{pendingCount}</span> : null}
                </NavLink>
              )
            )}
          </nav>

          <div className="sidebar-foot">
            <NavLink to="/app/profile" className="sidebar-user" style={{ textDecoration: 'none' }}>
              <Avatar name={user.full_name} />
              <span className="sidebar-user-meta">
                <strong>{user.full_name}</strong>
                <span>{PERSONA_LABELS[persona]}</span>
              </span>
            </NavLink>
            <button type="button" className="nav-link" style={{ border: 0, background: 'none', cursor: 'pointer', width: '100%' }} onClick={signOut}>
              <Icon name="logout" />
              Sign out
            </button>
          </div>
        </aside>
        <div className="sidebar-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" />

        <div className="main">
          <header className="topbar">
            <Button variant="ghost" icon="menu" className="menu-btn" onClick={() => setNavOpen(true)} aria-label="Open navigation" />
            <span className="topbar-title">
              {new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}
            </span>
            <span className="grow" />
            <Button
              variant="ghost"
              icon={isDark ? 'sun' : 'moon'}
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Light theme' : 'Dark theme'}
            />
            {persona !== 'trainer' ? (
              <Button variant="accent" icon="plus" size="sm" onClick={() => navigate('/app/cohorts/new')}>
                New cohort
              </Button>
            ) : null}
          </header>
          <main className="page" id="main">
            <Outlet />
          </main>
        </div>
      </div>
    </SessionProvider>
  );
}
