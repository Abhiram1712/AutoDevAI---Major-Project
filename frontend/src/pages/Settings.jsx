import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  Sliders,
  Plug,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useAuth, API_BASE } from '../contexts/AuthContext';

export default function Settings() {
  const { user, token, logout } = useAuth();
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: user?.name || '', email: user?.email || '' });
  const [saving, setSaving] = useState(false);
  const [notifications, setNotifications] = useState(
    () => localStorage.getItem('autodev.notifications') !== 'off'
  );
  const [autoWorkspace, setAutoWorkspace] = useState(
    () => localStorage.getItem('autodev.autoWorkspace') !== 'off'
  );

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const r = await fetch(`${API_BASE}/auth/me`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!r.ok) {
        const d = await r.json();
        throw new Error(d.message || 'Update failed');
      }
      setSuccess('Profile updated successfully');
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key, value, setter) => {
    setter(value);
    localStorage.setItem(key, value ? 'on' : 'off');
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Manage your account profile, workspace preferences, and connected integrations</p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="alert alert-success" style={{ marginBottom: 18 }}>
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}

      {/* Profile */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <User size={18} color="#a5b4fc" />
          <h3>Profile Information</h3>
        </div>
        <form onSubmit={saveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 440 }}>
          <div className="form-group">
            <label className="form-label">Full name</label>
            <input
              className="form-input"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Email address</label>
            <input
              className="form-input"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </div>
          <div>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? <span className="spinner" /> : <Save size={15} />}
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>

      <div className="settings-grid">
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Sliders size={17} color="#67e8f9" />
            <h3>Workspace Preferences</h3>
          </div>
          <p className="settings-copy">Control how your development workspace behaves.</p>
          <label className="setting-row">
            <span>
              <strong>Auto-refresh activity</strong>
              <small>Keep agent progress and execution history current.</small>
            </span>
            <input
              type="checkbox"
              checked={notifications}
              onChange={(e) => toggle('autodev.notifications', e.target.checked, setNotifications)}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>Open imported repositories automatically</strong>
              <small>Navigate directly to the workspace after GitHub import.</small>
            </span>
            <input
              type="checkbox"
              checked={autoWorkspace}
              onChange={(e) => toggle('autodev.autoWorkspace', e.target.checked, setAutoWorkspace)}
            />
          </label>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Plug size={17} color="#a5b4fc" />
            <h3>Connected Services</h3>
          </div>
          <p className="settings-copy">Manage external integrations used by AutoDev AI.</p>
          <div className="integration-row">
            <span>
              <strong>GitHub OAuth</strong>
              <small>AES-256-GCM encrypted repository access &amp; cloning.</small>
            </span>
            <Link className="btn btn-secondary btn-sm" to="/github-import">
              Manage
            </Link>
          </div>
          <div className="integration-row">
            <span>
              <strong>LLM Provider (Gemini)</strong>
              <small>Configured server-side for multi-agent workflows.</small>
            </span>
            <span className="badge badge-green">Active</span>
          </div>
        </div>
      </div>

      {/* Danger zone */}
      <div className="card" style={{ borderColor: 'rgba(239, 68, 68, 0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8, color: '#fca5a5' }}>
          <ShieldAlert size={18} />
          <h3>Session</h3>
        </div>
        <p style={{ fontSize: 13.5, marginBottom: 16 }}>
          Signing out clears your access token and refresh session cookie.
        </p>
        <button className="btn btn-danger" onClick={logout}>
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </div>
  );
}
