import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, Mail, Sparkles } from 'lucide-react';
import { SignIn } from '@clerk/react';
import { useAuth } from '../contexts/AuthContext';
import ClerkSocialButtons from '../components/ClerkSocialButtons';

export default function Login() {
  if (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) {
    return (
      <div className="auth-page clerk-auth-page">
        <SignIn routing="path" path="/login" signUpUrl="/signup" fallbackRedirectUrl="/projects" />
      </div>
    );
  }

  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handle = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form.email, form.password);
      navigate('/projects');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={styles.logoRow}>
          <div style={styles.logoMark}>
            <Sparkles size={18} color="#fff" />
          </div>
          <div>
            <div style={styles.logoText}>AutoDev AI</div>
            <div style={styles.logoSub}>Autonomous Engineering Studio</div>
          </div>
        </div>

        <h1 style={styles.title}>Welcome back</h1>
        <p style={styles.subtitle}>Sign in to continue to your multi-agent workspace</p>

        {error && (
          <div className="alert alert-error" style={{ marginTop: 18 }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} style={styles.form}>
          <div className="form-group">
            <label className="form-label">Email address</label>
            <div style={styles.inputWrap}>
              <Mail size={15} style={styles.inputIcon} />
              <input
                className="form-input"
                style={{ paddingLeft: 38 }}
                type="email"
                name="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={handle}
                required
                autoFocus
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Password</label>
            <div style={styles.inputWrap}>
              <Lock size={15} style={styles.inputIcon} />
              <input
                className="form-input"
                style={{ paddingLeft: 38 }}
                type="password"
                name="password"
                placeholder="••••••••"
                value={form.password}
                onChange={handle}
                required
              />
            </div>
          </div>

          <button className="btn btn-primary btn-full btn-lg" type="submit" disabled={loading} style={{ marginTop: 6 }}>
            {loading ? <span className="spinner" /> : null}
            <span>{loading ? 'Signing in…' : 'Sign in'}</span>
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>

        {import.meta.env.VITE_CLERK_PUBLISHABLE_KEY && <ClerkSocialButtons />}

        <p style={styles.footer}>
          Don&apos;t have an account?{' '}
          <Link to="/signup" style={styles.link}>
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}

const styles = {
  logoRow: { display: 'flex', alignItems: 'center', gap: 12, marginBottom: 26 },
  logoMark: {
    width: 40, height: 40, borderRadius: 12,
    background: 'linear-gradient(135deg, #6366f1, #06b6d4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 8px 24px rgba(99,102,241,0.38)',
  },
  logoText: { fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.2 },
  logoSub: { fontSize: 11.5, color: 'var(--text-muted)' },
  title: { fontSize: '1.55rem', fontWeight: 700, marginBottom: 4 },
  subtitle: { color: 'var(--text-secondary)', fontSize: 13.5 },
  form: { display: 'flex', flexDirection: 'column', gap: 16, marginTop: 22 },
  inputWrap: { position: 'relative' },
  inputIcon: {
    position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)',
    color: 'var(--text-muted)', pointerEvents: 'none',
  },
  footer: { marginTop: 24, textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' },
  link: { color: '#a5b4fc', textDecoration: 'none', fontWeight: 600 },
};
