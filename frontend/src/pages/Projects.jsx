import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FolderKanban,
  Plus,
  Search,
  ArrowUpRight,
  GitBranch,
  Trash2,
  X,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { useAuth, API_BASE } from '../contexts/AuthContext';

export default function Projects() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', githubUrl: '' });
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const fetchProjects = async () => {
    setLoading(true);
    setError('');
    try {
      const r = await fetch(`${API_BASE}/projects`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Failed to load projects');
      const data = await r.json();
      setProjects(Array.isArray(data) ? data : data.projects || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const createProject = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const r = await fetch(`${API_BASE}/projects`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!r.ok) {
        const d = await r.json();
        throw new Error(d.message || 'Failed to create project');
      }
      setForm({ name: '', description: '', githubUrl: '' });
      setShowModal(false);
      fetchProjects();
    } catch (e) {
      setError(e.message);
    } finally {
      setCreating(false);
    }
  };

  const deleteProject = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm('Delete this project? This cannot be undone.')) return;
    setDeletingId(id);
    try {
      const r = await fetch(`${API_BASE}/projects/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Failed to delete project');
      setProjects((prev) => prev.filter((p) => p._id !== id));
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const filtered = projects.filter(
    (p) =>
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      (p.description || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>Launch an autonomous AI workspace for any connected repository</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={() => navigate('/github-import')}>
            <GitBranch size={15} /> Import from GitHub
          </button>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> New Project
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-error" style={{ marginBottom: 18 }}>
          <AlertCircle size={16} />
          <span style={{ flex: 1 }}>{error}</span>
          <button className="btn-ghost btn-sm" onClick={() => setError('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* Search bar */}
      {projects.length > 0 && (
        <div style={{ position: 'relative', marginBottom: 22, maxWidth: 420 }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 13,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            className="form-input"
            style={{ paddingLeft: 38 }}
            placeholder="Filter projects by name or description…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {/* Create Project Modal */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="card" style={{ width: '100%', maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
              <div>
                <h2>Create Project</h2>
                <p style={{ fontSize: 12.5 }}>Connect a GitHub repository to start automating</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={createProject} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label className="form-label">Project name *</label>
                <input
                  className="form-input"
                  placeholder="my-awesome-app"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">GitHub URL *</label>
                <input
                  className="form-input"
                  placeholder="https://github.com/owner/repo"
                  value={form.githubUrl}
                  onChange={(e) => setForm((f) => ({ ...f, githubUrl: e.target.value }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder="What does this project do?"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
                <button className="btn btn-secondary" type="button" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit" disabled={creating}>
                  {creating ? <span className="spinner" /> : <Plus size={15} />}
                  <span>{creating ? 'Creating…' : 'Create Project'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* List */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 72 }}>
          <span className="spinner spinner-lg" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card empty-state">
          <FolderKanban size={44} color="var(--accent)" />
          <h3>{search ? 'No matching projects' : 'No projects yet'}</h3>
          <p style={{ maxWidth: 380 }}>
            {search
              ? 'Try clearing your search query.'
              : 'Create a project or import a GitHub repository to launch your first AI workflow.'}
          </p>
          {!search && (
            <button className="btn btn-primary" onClick={() => setShowModal(true)}>
              <Plus size={15} /> New Project
            </button>
          )}
        </div>
      ) : (
        <div className="grid-auto">
          {filtered.map((p) => (
            <div
              key={p._id}
              className="card card-hover"
              style={styles.projectCard}
              onClick={() => navigate(`/workspace/${p._id}`)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                <div style={styles.cardIcon}>
                  <FolderKanban size={18} />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className="badge badge-purple">{p.status || 'active'}</span>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: 5, color: 'var(--text-muted)' }}
                    onClick={(e) => deleteProject(e, p._id)}
                    disabled={deletingId === p._id}
                    title="Delete project"
                  >
                    {deletingId === p._id ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <Trash2 size={14} />}
                  </button>
                </div>
              </div>

              <h3 style={{ fontSize: 16, marginBottom: 6 }}>{p.name}</h3>
              <p style={styles.cardDesc}>{p.description || 'No description provided.'}</p>

              {p.githubUrl && (
                <div style={styles.repoUrl} className="font-mono">
                  <GitBranch size={12} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.githubUrl.replace(/^https?:\/\/(www\.)?github\.com\//, '')}
                  </span>
                </div>
              )}

              <div style={styles.cardFooter}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Calendar size={12} />
                  {new Date(p.createdAt).toLocaleDateString()}
                </span>
                <span style={{ color: '#a5b4fc', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                  Open Workspace <ArrowUpRight size={14} />
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const styles = {
  projectCard: {
    cursor: 'pointer',
    display: 'flex',
    flexDirection: 'column',
  },
  cardIcon: {
    width: 40, height: 40, borderRadius: 11,
    background: 'rgba(99, 102, 241, 0.14)',
    border: '1px solid rgba(99, 102, 241, 0.28)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#a5b4fc',
  },
  cardDesc: {
    fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14, flex: 1,
    display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
  },
  repoUrl: {
    display: 'flex', alignItems: 'center', gap: 6,
    fontSize: 11.5, color: 'var(--text-muted)',
    background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border)',
    padding: '5px 9px', borderRadius: 8, marginBottom: 14,
  },
  cardFooter: {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
    paddingTop: 12, borderTop: '1px solid var(--border)',
    fontSize: 12, color: 'var(--text-muted)',
  },
};
