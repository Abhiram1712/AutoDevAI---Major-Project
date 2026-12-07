import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Github,
  Search,
  RefreshCw,
  Download,
  Lock,
  Globe,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  X,
  Unlink,
} from 'lucide-react';
import { useAuth, API_BASE } from '../contexts/AuthContext';

export default function GithubImport() {
  const { token, getAuthToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [repos, setRepos] = useState([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [importModalRepo, setImportModalRepo] = useState(null);
  const [projectName, setProjectName] = useState('');
  const targetProjectId = searchParams.get('projectId');

  useEffect(() => {
    if (!token) return;
    const oauthSuccess = searchParams.get('success');
    const oauthError = searchParams.get('error');
    if (oauthSuccess) {
      setSuccess('GitHub account connected successfully!');
      setConnected(true);
      setSearchParams({}, { replace: true });
    } else if (oauthError) {
      setError(`GitHub connection failed: ${oauthError.replace(/([A-Z])/g, ' $1').trim()}`);
      setSearchParams({}, { replace: true });
    }
  }, [token, searchParams, setSearchParams]);

  const fetchRepos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const authToken = (await getAuthToken?.()) || token;
      const r = await fetch(`${API_BASE}/github/repositories`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (r.status === 401) {
        setConnected(false);
        setRepos([]);
        return;
      }
      if (!r.ok) throw new Error('Failed to load repositories');
      const data = await r.json();
      setRepos(Array.isArray(data) ? data : []);
      setConnected(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, getAuthToken]);

  useEffect(() => {
    fetchRepos();
  }, [fetchRepos]);

  const handleConnect = async () => {
    setError('');
    try {
      const authToken = (await getAuthToken?.()) || token;
      const r = await fetch(`${API_BASE}/github/auth/init`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await r.json();
      if (!r.ok || !data.authUrl) {
        throw new Error(data.message || 'Failed to initiate GitHub OAuth');
      }
      window.location.href = data.authUrl;
    } catch (e) {
      setError(e.message);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Disconnect your GitHub account?')) return;
    setDisconnecting(true);
    setError('');
    try {
      const authToken = (await getAuthToken?.()) || token;
      const r = await fetch(`${API_BASE}/github/disconnect`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!r.ok) throw new Error('Failed to disconnect GitHub');
      setConnected(false);
      setRepos([]);
      setSuccess('GitHub account disconnected.');
    } catch (e) {
      setError(e.message);
    } finally {
      setDisconnecting(false);
    }
  };

  const startImport = (repo) => {
    if (targetProjectId) {
      executeImport(repo, '');
    } else {
      setImportModalRepo(repo);
      setProjectName(repo.name);
    }
  };

  const executeImport = async (repo, customName) => {
    setImporting(repo.id);
    setError('');
    setSuccess('');
    try {
      const authToken = (await getAuthToken?.()) || token;
      const r = await fetch(`${API_BASE}/github/import`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: repo.name,
          owner: repo.owner,
          url: repo.url,
          clone_url: repo.clone_url,
          ...(customName ? { projectName: customName.trim() } : {}),
          ...(targetProjectId ? { projectId: targetProjectId } : {}),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.message || 'Import failed');
      setImportModalRepo(null);
      setSuccess(`Repository "${repo.name}" imported successfully!`);
      if (data.project?._id) {
        navigate(`/workspace/${data.project._id}`);
      } else if (data.repository?.project) {
        navigate(`/workspace/${data.repository.project}`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setImporting(null);
    }
  };

  const filtered = repos.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.description || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>GitHub Integration</h1>
          <p>Securely connect your GitHub account and import repositories into an AI workspace</p>
        </div>
        {connected && (
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-secondary btn-sm" onClick={fetchRepos} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spinner-icon' : ''} />
              Refresh
            </button>
            <button className="btn btn-danger btn-sm" onClick={handleDisconnect} disabled={disconnecting}>
              <Unlink size={14} />
              {disconnecting ? 'Disconnecting…' : 'Disconnect'}
            </button>
          </div>
        )}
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
      {success && (
        <div className="alert alert-success" style={{ marginBottom: 18 }}>
          <CheckCircle2 size={16} />
          <span style={{ flex: 1 }}>{success}</span>
          <button className="btn-ghost btn-sm" onClick={() => setSuccess('')}>
            <X size={14} />
          </button>
        </div>
      )}

      {!connected ? (
        <div className="card" style={{ textAlign: 'center', padding: '56px 24px', maxWidth: 560, margin: '24px auto' }}>
          <div style={styles.heroIcon}>
            <Github size={36} color="#a5b4fc" />
          </div>
          <h2 style={{ marginBottom: 8 }}>Connect GitHub Account</h2>
          <p style={{ maxWidth: 400, margin: '0 auto 24px', fontSize: 13.5 }}>
            Authorize AutoDev AI via OAuth to browse and clone your repositories. Tokens are encrypted at rest with AES-256-GCM.
          </p>
          <button className="btn btn-primary btn-lg" onClick={handleConnect} disabled={loading}>
            {loading ? <span className="spinner" /> : <Github size={18} />}
            <span>{loading ? 'Checking…' : 'Connect GitHub Account'}</span>
          </button>
        </div>
      ) : (
        <>
          <div className="card" style={styles.connectedBanner}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={styles.miniIcon}>
                <Github size={20} color="#a5b4fc" />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14.5 }}>GitHub Connected</div>
                <div className="text-sm text-muted">{repos.length} repositories available to import</div>
              </div>
            </div>
            <span className="badge badge-green">
              <span className="pulse-dot" style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--green)' }} />
              Authenticated
            </span>
          </div>

          <div style={{ position: 'relative', marginBottom: 18 }}>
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
              placeholder="Search repositories by name or description…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 56 }}>
              <span className="spinner spinner-lg" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card empty-state">
              <Github size={40} />
              <h3>{search ? 'No matching repositories' : 'No repositories found'}</h3>
              <p>{search ? 'Try a different search query.' : 'No repositories returned by GitHub.'}</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.map((repo) => (
                <div key={repo.id} className="card card-hover" style={styles.repoRow}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontWeight: 600,
                          color: '#c7d2fe',
                          textDecoration: 'none',
                          fontSize: 15,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                        }}
                      >
                        {repo.owner}/{repo.name}
                        <ExternalLink size={12} />
                      </a>
                      <span className={`badge ${repo.private ? 'badge-yellow' : 'badge-blue'}`}>
                        {repo.private ? <Lock size={10} /> : <Globe size={10} />}
                        {repo.private ? 'Private' : 'Public'}
                      </span>
                    </div>
                    <p style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {repo.description || 'No description provided'}
                    </p>
                  </div>

                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => startImport(repo)}
                    disabled={importing === repo.id}
                  >
                    {importing === repo.id ? <span className="spinner" style={{ width: 13, height: 13 }} /> : <Download size={14} />}
                    <span>{importing === repo.id ? 'Cloning…' : 'Import'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Import Project Name Modal */}
      {importModalRepo && (
        <div className="modal-backdrop" onClick={() => setImportModalRepo(null)}>
          <div className="card" style={{ width: '100%', maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3>Import {importModalRepo.owner}/{importModalRepo.name}</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setImportModalRepo(null)}>
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (projectName.trim()) executeImport(importModalRepo, projectName);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div className="form-group">
                <label className="form-label">Project name</label>
                <input
                  className="form-input"
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setImportModalRepo(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={importing === importModalRepo.id}>
                  {importing === importModalRepo.id ? <span className="spinner" /> : <Download size={14} />}
                  <span>{importing === importModalRepo.id ? 'Cloning…' : 'Clone & Open'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  heroIcon: {
    width: 72, height: 72, borderRadius: 20, margin: '0 auto 18px',
    background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.3)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  connectedBanner: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, marginBottom: 18, padding: '14px 18px', flexWrap: 'wrap',
  },
  miniIcon: {
    width: 38, height: 38, borderRadius: 10,
    background: 'rgba(99, 102, 241, 0.14)', border: '1px solid rgba(99, 102, 241, 0.25)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  repoRow: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 16, padding: '15px 18px', flexWrap: 'wrap',
  },
};
