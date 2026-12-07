import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  FolderKanban,
  Bot,
  Github,
  Activity,
  Settings,
  LogOut,
  Menu,
  X,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const NAV = [
  { to: '/projects',      label: 'Projects',      icon: FolderKanban },
  { to: '/agents',        label: 'Agents',        icon: Bot },
  { to: '/github-import', label: 'GitHub',        icon: Github },
  { to: '/activity',      label: 'Activity',      icon: Activity },
  { to: '/settings',      label: 'Settings',      icon: Settings },
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      {/* Mobile backdrop */}
      <div
        className={`app-backdrop ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
      />

      {/* Sidebar */}
      <aside className={`app-sidebar ${mobileOpen ? 'open' : ''}`}>
        <div style={styles.logoRow}>
          <div style={styles.logoMark}>
            <Sparkles size={16} color="#fff" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={styles.logoText}>AutoDev AI</div>
            <div style={styles.logoSub}>Autonomous Studio</div>
          </div>
          <button
            className="btn-ghost"
            onClick={() => setMobileOpen(false)}
            style={styles.closeBtn}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav style={styles.nav}>
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className="app-nav-item"
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        {/* Status pill */}
        <div style={styles.statusPill}>
          <span className="pulse-dot" style={styles.statusDot} />
          <span>Multi-Agent Engine Ready</span>
        </div>

        {/* User card */}
        <div style={styles.userBox}>
          <div style={styles.avatar}>
            {user?.name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'U'}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={styles.userName}>{user?.name || 'Developer'}</div>
            <div style={styles.userEmail}>{user?.email}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            style={styles.logoutBtn}
            aria-label="Sign out"
          >
            <LogOut size={15} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="app-main-wrap">
        <header className="app-mobile-bar">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={16} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14.5 }}>
            <div style={{ ...styles.logoMark, width: 26, height: 26, borderRadius: 8 }}>
              <Sparkles size={13} color="#fff" />
            </div>
            <span>AutoDev AI</span>
          </div>
          <div style={{ width: 34 }} />
        </header>

        <main className="app-main" key={location.pathname.startsWith('/workspace') ? 'ws' : 'main'}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

const styles = {
  logoRow: {
    display: 'flex', alignItems: 'center', gap: 11,
    padding: '4px 6px 18px', borderBottom: '1px solid var(--border)', marginBottom: 16,
  },
  logoMark: {
    width: 34, height: 34, borderRadius: 10,
    background: 'linear-gradient(135deg, #6366f1, #06b6d4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 6px 18px rgba(99,102,241,0.35)', flexShrink: 0,
  },
  logoText: { fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.2 },
  logoSub: { fontSize: 11, color: 'var(--text-muted)', letterSpacing: '0.02em' },
  closeBtn: {
    display: 'none', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer',
  },
  nav: { display: 'flex', flexDirection: 'column', gap: 4, flex: 1 },
  statusPill: {
    display: 'flex', alignItems: 'center', gap: 8,
    padding: '8px 12px', borderRadius: 10, marginBottom: 12,
    background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.2)',
    fontSize: 11.5, fontWeight: 500, color: '#86efac',
  },
  statusDot: {
    width: 7, height: 7, borderRadius: '50%', background: 'var(--green)', flexShrink: 0,
  },
  userBox: {
    display: 'flex', alignItems: 'center', gap: 10,
    padding: '10px', borderRadius: 12,
    background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border)',
  },
  avatar: {
    width: 34, height: 34, borderRadius: 10,
    background: 'linear-gradient(135deg, #6366f1, #4f46e5)', color: '#fff',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 14, fontWeight: 700, flexShrink: 0,
  },
  userName: {
    fontWeight: 600, fontSize: 13, color: 'var(--text-primary)',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  userEmail: {
    fontSize: 11.5, color: 'var(--text-muted)',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  logoutBtn: {
    background: 'transparent', border: 'none', cursor: 'pointer',
    color: 'var(--text-muted)', padding: 6, borderRadius: 8,
    display: 'flex', alignItems: 'center', transition: 'all 0.15s',
  },
};
