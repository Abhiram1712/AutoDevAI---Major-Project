import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Lock, Mail, Sparkles, User } from 'lucide-react';
import { SignUp } from '@clerk/react';
import { useAuth } from '../contexts/AuthContext';
import ClerkSocialButtons from '../components/ClerkSocialButtons';

export default function Signup() {
  if (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY) {
    return (
      <div className="auth-page clerk-auth-page">
        <SignUp routing="path" path="/signup" signInUrl="/login" fallbackRedirectUrl="/projects" />
      </div>
    );
  }

  const { signup } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handle = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await signup(form.name, form.email, form.password);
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

        <h1 style={styles.title}>Create your account</h1>
        <p style={styles.subtitle}>Start shipping faster with specialized AI engineering agents</p>

        {error && (
          <div className="alert alert-error" style={{ marginTop: 18 }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={submit} style={styles.form}>
          <div className="form-group">
            <label className="form-label">Full name</label>
            <div style={styles.inputWrap}>
              <User size={15} style={styles.inputIcon} />
              <input
                className="form-input"
                style={{ paddingLeft: 38 }}
                type="text"
                name="name"
                placeholder="Jane Doe"
                value={form.name}
                onChange={handle}
                required
                autoFocus
              />
            </div>
          </div>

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
                placeholder="Min 6 characters"
                value={form.password}
                onChange={handle}
                required
              />
            </div>
          </div>

          <button className="btn btn-primary btn-full btn-lg" type="submit" disabled={loading} style={{ marginTop: 6 }}>
            {loading ? <span className="spinner" /> : null}
            <span>{loading ? 'Creating account…' : 'Create account'}</span>
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>

        {import.meta.env.VITE_CLERK_PUBLISHABLE_KEY && <ClerkSocialButtons />}

        <p style={styles.footer}>
          Already have an account?{' '}
          <Link to="/login" style={styles.link}>
            Sign in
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
