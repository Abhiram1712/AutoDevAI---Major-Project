import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { useAuth, API_BASE, SOCKET_URL } from '../contexts/AuthContext';
import { FileTree } from '../components/FileTree';
import { ChangesPanel } from '../components/ChangesPanel';
import { DiffViewer } from '../components/DiffViewer';
import { ReviewSummaryCard } from '../components/ReviewSummaryCard';
import Editor from '@monaco-editor/react';

// ─── Agent pipeline definition ────────────────────────────────────────────────
const PIPELINE = [
  { key: 'Analyzer',      label: 'Analyzer',      color: '#a78bfa' },
  { key: 'Planner',       label: 'Planner',        color: '#6366f1' },
  { key: 'Architect',     label: 'Architect',      color: '#3b82f6' },
  { key: 'Developer',     label: 'Developer',      color: '#22c55e' },
  { key: 'Reviewer',      label: 'Reviewer',       color: '#f59e0b' },
  { key: 'Security',      label: 'Security',       color: '#ef4444' },
  { key: 'Tester',        label: 'Tester',         color: '#06b6d4' },
  { key: 'Documentation', label: 'Docs',           color: '#8b5cf6' },
  { key: 'Approval',      label: 'Approval',       color: '#f97316' },
];

// ─── Status colours ────────────────────────────────────────────────────────────
const STATUS_COLOR = { pending: '#64748b', running: '#6366f1', completed: '#22c55e', failed: '#ef4444', retrying: '#f59e0b' };

export default function Workspace() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { token, getAuthToken } = useAuth();

  // Project & repo metadata
  const [project, setProject]         = useState(null);
  const [repos, setRepos]             = useState([]);
  const [repoId, setRepoId]           = useState('');
  const [gitStatus, setGitStatus]     = useState(null);
  const [fileTree, setFileTree]       = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError]     = useState('');

  // Workspace Tabs
  const [leftTab, setLeftTab]         = useState('files'); // 'files' | 'changes'
  const [centerTab, setCenterTab]     = useState('chat');  // 'chat' | 'diff'
  const [mobilePane, setMobilePane]   = useState('chat');  // 'files' | 'chat' | 'pipeline'
  const [selectedFilePath, setSelectedFilePath] = useState(null);

  // Plain file viewer state (independent of AI changes)
  const [fileContent, setFileContent]   = useState(null);  // { content, language, size, path }
  const [fileLoading, setFileLoading]   = useState(false);
  const [fileError, setFileError]       = useState(null);

  // Conversation
  const [messages, setMessages]       = useState([]);    // { role:'user'|'agent', text, ts }
  const [prompt, setPrompt]           = useState('');
  const [sending, setSending]         = useState(false);
  const chatBottomRef                 = useRef(null);

  // Workflow & Changes State
  const [threadId, setThreadId]       = useState(null);
  const [agentStatus, setAgentStatus] = useState({}); // { Planner:'running', ... }
  const [activeAgent, setActiveAgent] = useState(null);
  const [logs, setLogs]               = useState([]);
  const [workflowState, setWorkflowState] = useState(null); // polled state
  const [changesList, setChangesList] = useState([]);
  const [approving, setApproving]     = useState(false);
  const socketRef                     = useRef(null);
  const pollRef                       = useRef(null);
  const activeAgentRef                = useRef(null);

  // ── Load project + repos ────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      setLoadingMeta(true); setMetaError('');
      try {
        const [pRes, rRes] = await Promise.all([
          fetch(`${API_BASE}/projects/${projectId}`,        { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_BASE}/repositories?projectId=${projectId}`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        if (!pRes.ok) throw new Error('Project not found');
        const [p, r] = await Promise.all([pRes.json(), rRes.json()]);
        setProject(p);
        const repoList = Array.isArray(r) ? r : r.repositories || [];
        setRepos(repoList);
        if (repoList.length) setRepoId(repoList[0]._id);
      } catch (e) {
        setMetaError(e.message);
      } finally {
        setLoadingMeta(false);
      }
    })();
  }, [projectId, token]);

  // ── Load repository file tree ───────────────────────────────────────────────
  const fetchFileTree = useCallback(async (rid) => {
    if (!rid) return;
    try {
      const res = await fetch(`${API_BASE}/repositories/${rid}/tree`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const tree = await res.json();
        setFileTree(tree);
      }
    } catch (e) {
      console.warn('Failed to load file tree:', e);
    }
  }, [token]);

  const searchRepository = useCallback(async () => {
    if (!repoId || !searchQuery.trim()) return;
    setSearching(true);
    try {
      const response = await fetch(`${API_BASE}/repositories/${repoId}/search?q=${encodeURIComponent(searchQuery.trim())}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Search failed');
      const data = await response.json();
      setSearchResults(data.results || []);
    } catch { setSearchResults([]); }
    finally { setSearching(false); }
  }, [repoId, searchQuery, token]);

  useEffect(() => {
    if (repoId) fetchFileTree(repoId);
  }, [repoId, fetchFileTree]);

  useEffect(() => {
    if (!repoId) { setGitStatus(null); return; }
    fetch(`${API_BASE}/repositories/${repoId}/git-status`, { headers: { Authorization: `Bearer ${token}` } })
      .then(response => response.ok ? response.json() : Promise.reject())
      .then(setGitStatus)
      .catch(() => setGitStatus(null));
  }, [repoId, token, getAuthToken]);

  // ── Socket.IO ───────────────────────────────────────────────────────────────
  const connectSocket = useCallback((tid) => {
    if (socketRef.current) socketRef.current.disconnect();
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join_thread', tid, (ack) => {
        if (!ack?.ok) addLog('error', ack?.error || 'Failed to join execution stream');
        else addLog('success', 'Execution stream connected');
      });
    });
    socket.on('disconnect', () => addLog('warn', 'Socket disconnected'));

    socket.on('agent_active', ({ nodeName, step }) => {
      const prevAgent = activeAgentRef.current;
      activeAgentRef.current = nodeName;
      setActiveAgent(nodeName);
      setAgentStatus(prev => {
        const next = { ...prev };
        if (prevAgent && prevAgent !== nodeName) next[prevAgent] = 'completed';
        next[nodeName] = 'running';
        return next;
      });
      addLog('info', `[${nodeName}] ${step || 'Running…'}`);
    });

    socket.on('tool_start', ({ toolName }) => addLog('tool', `Tool: ${toolName}`));
    socket.on('tool_end',   ({ toolName, success }) => addLog(success ? 'tool' : 'error', `Tool done: ${toolName} ${success ? '✓' : '✗'}`));
    socket.on('execution_event', ({ type, nodeName, step, message }) => {
      if (type === 'agent_completed' && nodeName) {
        setAgentStatus(prev => ({ ...prev, [nodeName]: 'completed' }));
      }
      if (message) addLog(type?.includes('failed') ? 'error' : 'info', message);
    });
    socket.on('log_entry',  ({ level, msg }) => {
      addLog(level, msg);
      if (level === 'success') {
        const lastAgent = activeAgentRef.current;
        activeAgentRef.current = null;
        setActiveAgent(null);
        setAgentStatus(prev => {
          const next = { ...prev };
          if (lastAgent) next[lastAgent] = 'completed';
          return next;
        });
        pollWorkflowState(tid);
        if (repoId) fetchFileTree(repoId);
      }
      if (level === 'warn' && msg.includes('approval')) {
        pollWorkflowState(tid);
      }
    });
    socket.on('workflow_error', ({ message }) => {
      addLog('error', `Workflow error: ${message}`);
      setSending(false);
    });
  }, [token, repoId, fetchFileTree]);

  useEffect(() => () => { socketRef.current?.disconnect(); clearInterval(pollRef.current); }, []);

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const addLog = (level, msg) => setLogs(prev => {
    const recent = prev.slice(-10);
    if (recent.some(entry => entry.level === level && entry.msg === msg)) return prev;
    return [...prev.slice(-299), { level, msg, ts: Date.now() }];
  });

  const addMessage = (role, text) => setMessages(prev => [...prev, { role, text, ts: Date.now() }]);

  const pollWorkflowState = useCallback(async (tid) => {
    try {
      const [wRes, cRes] = await Promise.all([
        fetch(`${API_BASE}/workspace/${tid}`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_BASE}/workspace/projects/${projectId}/executions/${tid}/changes`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      if (wRes.ok) {
        const data = await wRes.json();
        setWorkflowState(data);
        if (data.currentStep) {
          const node = PIPELINE.find(n => data.currentStep.includes(n.key));
          if (node) setAgentStatus(prev => ({ ...prev, [node.key]: data.pendingApproval ? 'completed' : 'running' }));
        }
        if (!data.pendingApproval && data.currentStep !== 'Starting') {
          setSending(false);
        }

        // Pull structured changes from developerOutput if not in DB yet
        if (data.developerOutput?.changes?.length > 0) {
          setChangesList(data.developerOutput.changes);
          if (!selectedFilePath && data.developerOutput.changes[0]) {
            setSelectedFilePath(data.developerOutput.changes[0].path);
          }
        }
      }

      if (cRes.ok) {
        const changeSet = await cRes.json();
        if (changeSet.changes && changeSet.changes.length > 0) {
          setChangesList(changeSet.changes);
          if (!selectedFilePath && changeSet.changes[0]) {
            setSelectedFilePath(changeSet.changes[0].path);
          }
        }
      }
    } catch { /* silent */ }
  }, [token, projectId, selectedFilePath]);

  useEffect(() => {
    if (!threadId) return undefined;
    pollRef.current = setInterval(() => {
      pollWorkflowState(threadId);
    }, 2000);
    return () => clearInterval(pollRef.current);
  }, [threadId, pollWorkflowState]);

  // ── Submit prompt ────────────────────────────────────────────────────────────
  const handleSend = async () => {
    const text = prompt.trim();
    if (!text || sending) return;
    setSending(true);
    setPrompt('');
    setAgentStatus({});
    setWorkflowState(null);
    setChangesList([]);
    setLogs([]);

    addMessage('user', text);

    // Reuse existing threadId for same conversation, or let backend create one
    const payload = { projectId, prompt: text };
    if (repoId) payload.repositoryId = repoId;
    if (threadId) payload.threadId = threadId;

    try {
      const r = await fetch(`${API_BASE}/workspace/run`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const d = await r.json();
        throw new Error(d.message || 'Failed to start workflow');
      }
      const { threadId: tid } = await r.json();
      setThreadId(tid);
      connectSocket(tid);
      addMessage('agent', '⚙️ Workflow started — AutoDev AI agents are planning and implementing your changes…');
    } catch (e) {
      addMessage('agent', `❌ Error: ${e.message}`);
      setSending(false);
    }
  };

  // ── Approve / Reject Actions ────────────────────────────────────────────────
  const handleDecision = async (decision, feedback = '', deliveryMode = 'workspace') => {
    if (!threadId) return;
    setApproving(true);
    try {
      await fetch(`${API_BASE}/workspace/${threadId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, feedback, deliveryMode }),
      });
      addMessage('agent', decision === 'approved'
        ? '✅ Changes approved — executing modifications via MCP tools…'
        : '❌ Changes rejected.');
      setWorkflowState(prev => ({ ...prev, pendingApproval: null }));
      if (decision === 'approved') {
        setSending(true);
        connectSocket(threadId);
      }
    } catch (e) {
      addLog('error', `Approval error: ${e.message}`);
    } finally {
      setApproving(false);
    }
  };

  const handleApproveFile = async (changeItem) => {
    if (!threadId || !changeItem) return;
    setApproving(true);
    try {
      if (changeItem._id) {
        await fetch(`${API_BASE}/workspace/projects/${projectId}/executions/${threadId}/changes/${changeItem._id}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      addLog('success', `Approved and applied ${changeItem.path}`);
      pollWorkflowState(threadId);
      if (repoId) fetchFileTree(repoId);
    } catch (e) {
      addLog('error', `Failed to apply ${changeItem.path}: ${e.message}`);
    } finally {
      setApproving(false);
    }
  };

  const handleRejectFile = async (changeItem) => {
    if (!threadId || !changeItem) return;
    setApproving(true);
    try {
      if (changeItem._id) {
        await fetch(`${API_BASE}/workspace/projects/${projectId}/executions/${threadId}/changes/${changeItem._id}/reject`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      addLog('info', `Rejected change for ${changeItem.path}`);
      setChangesList(prev => prev.filter(c => c.path !== changeItem.path));
      pollWorkflowState(threadId);
    } catch (e) {
      addLog('error', `Failed to reject ${changeItem.path}: ${e.message}`);
    } finally {
      setApproving(false);
    }
  };

  const handleApproveAll = async () => {
    if (!threadId) return;
    setApproving(true);
    try {
      await fetch(`${API_BASE}/workspace/projects/${projectId}/executions/${threadId}/changes/approve-all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      addMessage('agent', '✅ All changes approved and applied to workspace.');
      pollWorkflowState(threadId);
      if (repoId) fetchFileTree(repoId);
    } catch (e) {
      addLog('error', `Failed to apply all changes: ${e.message}`);
    } finally {
      setApproving(false);
    }
  };

  const handleRejectAll = async () => {
    if (!threadId) return;
    setApproving(true);
    try {
      await fetch(`${API_BASE}/workspace/projects/${projectId}/executions/${threadId}/changes/reject-all`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      addMessage('agent', '❌ All pending changes rejected.');
      setChangesList([]);
      pollWorkflowState(threadId);
    } catch (e) {
      addLog('error', `Failed to reject all changes: ${e.message}`);
    } finally {
      setApproving(false);
    }
  };

  // Find currently selected pending AI change (may be null — that's fine)
  const selectedChange = changesList.find(c => c.path === selectedFilePath) || null;

  // Fetch actual file content from disk via backend
  const fetchFileContent = useCallback(async (filePath) => {
    if (!filePath || !repoId) return;
    setFileLoading(true);
    setFileError(null);
    const url = `${API_BASE}/repositories/${repoId}/files/content?path=${encodeURIComponent(filePath)}`;
    console.log('[FILE VIEW] Fetching:', url);
    try {
      const authToken = (await getAuthToken?.()) || token || localStorage.getItem('token');
      const res = await fetch(url, { headers: { Authorization: `Bearer ${authToken}` } });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message || res.statusText);
      }
      const data = await res.json();
      console.log('[FILE VIEW] Response path:', data.path, '| contentLength:', data.content?.length ?? 0);
      setFileContent(data);
    } catch (e) {
      console.error('[FILE VIEW] Error:', e.message);
      setFileError(e.message);
      setFileContent(null);
    } finally {
      setFileLoading(false);
    }
  }, [repoId, token, getAuthToken]);

  // Handle file selection from tree or changes panel
  const handleSelectFile = useCallback((filePath) => {
    setSelectedFilePath(filePath);
    setCenterTab('diff');
    setMobilePane('chat');
    fetchFileContent(filePath);
  }, [fetchFileContent]);

  // ── Auto-scroll chat ─────────────────────────────────────────────────────────
  useEffect(() => { chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  // ── Key handler ──────────────────────────────────────────────────────────────
  const onKeyDown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSend(); };

  // ── Render states ────────────────────────────────────────────────────────────
  if (loadingMeta) return <Centered><span className="spinner spinner-lg" /></Centered>;
  if (metaError)   return <Centered><div className="alert alert-error">{metaError}<button className="btn btn-secondary btn-sm" style={{marginLeft:12}} onClick={() => navigate('/projects')}>Back</button></div></Centered>;

  return (
    <div className="workspace-shell">
      {/* Mobile / Tablet Pane Switcher */}
      <div className="workspace-mobile-tabs">
        <button
          className={`btn btn-sm ${mobilePane === 'files' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane('files')}
        >
          Files {changesList.length > 0 ? `(${changesList.length})` : ''}
        </button>
        <button
          className={`btn btn-sm ${mobilePane === 'chat' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane('chat')}
        >
          {centerTab === 'diff' ? 'Diff' : 'Chat'}
        </button>
        <button
          className={`btn btn-sm ${mobilePane === 'pipeline' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1 }}
          onClick={() => setMobilePane('pipeline')}
        >
          Pipeline {activeAgent ? '●' : ''}
        </button>
      </div>

      <div className="workspace-body">
        {/* ── LEFT PANEL: File Tree & Source Control Changes ── */}
        <aside
          className={`workspace-pane-left ${mobilePane !== 'files' ? 'workspace-pane-hidden' : ''}`}
          style={S.left}
        >
        {/* Project Header */}
        <div style={S.section}>
          <div style={S.sectionTitle}>Project</div>
          <div style={S.projName}>{project?.name}</div>
          <div style={S.meta}>{project?.description || 'No description'}</div>
        </div>

        {/* Repository Switcher */}
        <div style={S.section}>
          <div style={S.sectionTitle}>Repository</div>
          {repos.length === 0 ? (
            <div style={S.meta}>No repository linked.<br /><button className="btn btn-secondary btn-sm" style={{marginTop:8}} onClick={() => navigate(`/github-import?projectId=${projectId}`)}>Import one</button></div>
          ) : (
            <select className="form-input" style={{ fontSize: 12.5 }} value={repoId} onChange={e => setRepoId(e.target.value)}>
              {repos.map(r => <option key={r._id} value={r._id}>{r.owner}/{r.name}</option>)}
            </select>
          )}
        </div>

        {/* Left Tabs: Explorer vs Changes */}
        <div style={{ display: 'flex', background: 'var(--bg-base)', padding: 2, borderRadius: 8, border: '1px solid var(--border)' }}>
          <button
            onClick={() => setLeftTab('files')}
            style={{
              flex: 1,
              background: leftTab === 'files' ? 'var(--bg-card)' : 'transparent',
              color: leftTab === 'files' ? 'var(--text-primary)' : 'var(--text-muted)',
              border: 'none',
              borderRadius: 6,
              padding: '6px 8px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Explorer
          </button>
          <button
            onClick={() => setLeftTab('changes')}
            style={{
              flex: 1,
              background: leftTab === 'changes' ? 'var(--bg-card)' : 'transparent',
              color: leftTab === 'changes' ? 'var(--text-primary)' : 'var(--text-muted)',
              border: 'none',
              borderRadius: 6,
              padding: '6px 8px',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            Changes
            {changesList.length > 0 && (
              <span className="badge badge-purple" style={{ fontSize: 10, padding: '1px 5px' }}>
                {changesList.length}
              </span>
            )}
          </button>
        </div>

        {/* Tab Content */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {leftTab === 'files' ? (
            <div>
              <div style={{ ...S.sectionTitle, marginBottom: 8 }}>Repository Tree</div>
              <form onSubmit={e => { e.preventDefault(); searchRepository(); }} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                <input className="form-input" value={searchQuery} onChange={e => { setSearchQuery(e.target.value); if (!e.target.value.trim()) setSearchResults([]); }} placeholder="Search repository..." style={{ fontSize: 12 }} />
                <button className="btn btn-secondary btn-sm" type="submit" disabled={searching || !searchQuery.trim()}>{searching ? '…' : 'Find'}</button>
              </form>
              {searchResults.length > 0 && (
                <div style={{ marginBottom: 10, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                  {searchResults.map(result => (
                    <button key={result.path} className="btn btn-ghost btn-sm" onClick={() => handleSelectFile(result.path)} style={{ width: '100%', textAlign: 'left', display: 'block', marginBottom: 3 }}>
                      <strong>{result.path}</strong>
                      <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: 11 }}>{result.matches[0]?.line ? `Line ${result.matches[0].line}: ${result.matches[0].text}` : 'Match found'}</span>
                    </button>
                  ))}
                </div>
              )}
              <FileTree
                tree={fileTree}
                pendingChanges={changesList}
                selectedFile={selectedFilePath}
                onSelectFile={handleSelectFile}
              />
            </div>
          ) : (
            <ChangesPanel
              changes={changesList}
              selectedFile={selectedFilePath}
              onSelectFile={handleSelectFile}
              onApproveFile={handleApproveFile}
              onRejectFile={handleRejectFile}
              onApproveAll={handleApproveAll}
              onRejectAll={handleRejectAll}
              loading={approving}
            />
          )}
        </div>

        {/* Back Link */}
        <div style={{ marginTop: 'auto', paddingTop: 8 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')} style={{ width: '100%' }}>
            ← Back to Projects
          </button>
        </div>
      </aside>

      {/* ── CENTER PANEL: AI Chat & Antigravity Diff View ── */}
      <main
        className={`workspace-pane-center ${mobilePane !== 'chat' ? 'workspace-pane-hidden' : ''}`}
        style={S.center}
      >
        {/* Center View Selector Tabs */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 16px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-surface)',
          flexShrink: 0,
        }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setCenterTab('chat')}
              style={{
                background: centerTab === 'chat' ? 'var(--bg-card)' : 'transparent',
                color: centerTab === 'chat' ? 'var(--text-primary)' : 'var(--text-muted)',
                border: centerTab === 'chat' ? '1px solid var(--border)' : '1px solid transparent',
                borderRadius: 6,
                padding: '5px 12px',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              💬 AI Chat & Tasks
            </button>
            <button
              onClick={() => setCenterTab('diff')}
              style={{
                background: centerTab === 'diff' ? 'var(--bg-card)' : 'transparent',
                color: centerTab === 'diff' ? 'var(--text-primary)' : 'var(--text-muted)',
                border: centerTab === 'diff' ? '1px solid var(--border)' : '1px solid transparent',
                borderRadius: 6,
                padding: '5px 12px',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              ⚡ Diff Viewer {selectedFilePath ? `(${selectedFilePath.split('/').pop()})` : ''}
              {changesList.length > 0 && (
                <span style={{ fontSize: 10, background: 'var(--accent)', color: '#fff', padding: '1px 5px', borderRadius: 10 }}>
                  {changesList.length}
                </span>
              )}
            </button>
          </div>

          {changesList.length > 0 && centerTab === 'chat' && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => setCenterTab('diff')}
              style={{ fontSize: 11.5 }}
            >
              Review Proposed Changes →
            </button>
          )}
        </div>

        {/* View Mode: Chat vs Diff */}
        {centerTab === 'chat' ? (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            {/* Chat Messages */}
            <div style={S.chatArea}>
              {messages.length === 0 && (
                <div className="empty-state" style={{ minHeight: 280 }}>
                  <BotIcon size={40} />
                  <h3>Ask AutoDev AI anything</h3>
                  <p style={{ maxWidth: 360 }}>
                    Example: "Add a <code>/api/health</code> endpoint that returns <code>{`{ status: 'ok' }`}</code>"
                  </p>
                </div>
              )}

              {messages.map((m, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 16, flexDirection: m.role === 'user' ? 'row-reverse' : 'row' }}>
                  <div style={m.role === 'user' ? S.avatarUser : S.avatarAgent}>
                    {m.role === 'user' ? 'U' : <BotIcon size={14} />}
                  </div>
                  <div style={{ ...S.bubble, ...(m.role === 'user' ? S.bubbleUser : S.bubbleAgent) }}>
                    <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13.5 }}>{m.text}</pre>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                      {new Date(m.ts).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))}

              {/* Reviewer Verdict Summary Card */}
              {workflowState?.reviewOutput && (
                <ReviewSummaryCard
                  reviewOutput={workflowState.reviewOutput}
                  securityOutput={workflowState.securityOutput}
                />
              )}

              {/* Human Approval UI */}
              {workflowState?.pendingApproval && (
                <ApprovalPanel
                  data={workflowState}
                  onDecide={handleDecision}
                  onInspectDiff={() => setCenterTab('diff')}
                  approving={approving}
                />
              )}

              {/* Running Agent Indicator */}
              {sending && !workflowState?.pendingApproval && (
                <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
                  <div style={S.avatarAgent}><BotIcon size={14} /></div>
                  <div style={{ ...S.bubble, ...S.bubbleAgent, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="spinner" />
                    <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                      {activeAgent ? `${activeAgent} is working…` : 'Autonomous AI agents executing…'}
                    </span>
                  </div>
                </div>
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Input Box */}
            <div style={S.inputBox}>
              <textarea
                style={S.textarea}
                placeholder="Describe what you want AutoDev AI to implement… (Ctrl+Enter to send)"
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                onKeyDown={onKeyDown}
                rows={3}
                disabled={sending}
              />
              <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center' }}>
                {repos.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    ⚠ No repository linked — workspace will run virtually
                  </div>
                )}
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  {sending && (
                    <button className="btn btn-danger btn-sm" onClick={async () => {
                      if (threadId) {
                        await fetch(`${API_BASE}/workspace/${threadId}/cancel`, {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${token}` },
                        }).catch(() => {});
                      }
                      socketRef.current?.disconnect();
                      setSending(false);
                    }}>
                      ■ Stop
                    </button>
                  )}
                  <button className="btn btn-primary" onClick={handleSend} disabled={sending || !prompt.trim()}>
                    {sending ? <span className="spinner" /> : <SendIcon />}
                    {sending ? 'Running…' : 'Send'}
                  </button>
                </div>
              </div>
            </div>
            {gitStatus && (
              <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Branch</span><strong style={{ color: 'var(--text-primary)' }}>{gitStatus.branch || 'detached'}</strong>
                </div>
                <div style={{ color: gitStatus.isClean ? 'var(--green)' : 'var(--yellow)', marginTop: 3 }}>
                  {gitStatus.isClean ? '✓ Clean working tree' : `${(gitStatus.modified || []).length + (gitStatus.untracked || []).length} local change(s)`}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* File / Diff Viewer */
          <div style={{ flex: 1, height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {!selectedFilePath ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                Select a file from the Explorer to view its contents.
              </div>
            ) : fileLoading ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span className="spinner" /> <span style={{ marginLeft: 10, color: 'var(--text-muted)', fontSize: 13 }}>Loading {selectedFilePath}…</span>
              </div>
            ) : fileError ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--red)', fontSize: 13 }}>
                ⚠ {fileError}
              </div>
            ) : selectedChange ? (
              /* AI change exists — show diff */
              <DiffViewer
                change={{
                  ...selectedChange,
                  oldContent: fileContent?.content ?? selectedChange.oldContent ?? '',
                }}
                onApprove={handleApproveFile}
                onReject={handleRejectFile}
                loading={approving}
              />
            ) : (
              /* No AI change — show plain file viewer */
              <PlainFileViewer file={fileContent} />
            )}
          </div>
        )}
      </main>

      {/* ── RIGHT PANEL: Agent Pipeline, Execution Log & Summary ── */}
      <aside
        className={`workspace-pane-right ${mobilePane !== 'pipeline' ? 'workspace-pane-hidden' : ''}`}
        style={S.right}
      >
        {/* Pipeline Flow */}
        <div style={S.section}>
          <div style={S.sectionTitle}>Agent Workflow</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {PIPELINE.map(n => {
              const st = agentStatus[n.key] || 'pending';
              return (
                <div key={n.key} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS_COLOR[st], flexShrink: 0 }} />
                  <span style={{ fontSize: 12.5, color: st === 'pending' ? 'var(--text-muted)' : 'var(--text-primary)', fontWeight: st === 'running' ? 600 : 400 }}>
                    {n.label}
                    {st === 'running' && <span style={{ marginLeft: 6, color: 'var(--accent)', fontSize: 11 }}>●</span>}
                    {st === 'completed' && <span style={{ marginLeft: 6, color: 'var(--green)', fontSize: 11 }}>✓</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Change Summary Card */}
        {changesList.length > 0 && (
          <div style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 8, padding: 12, marginTop: 4 }}>
            <div style={{ ...S.sectionTitle, marginBottom: 6 }}>AI Change Summary</div>
            <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Files Changed:</span>
                <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{changesList.length}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Additions:</span>
                <span style={{ color: 'var(--green)', fontWeight: 600 }}>+{changesList.reduce((s, c) => s + (c.additions || 0), 0)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Deletions:</span>
                <span style={{ color: 'var(--red)', fontWeight: 600 }}>-{changesList.reduce((s, c) => s + (c.deletions || 0), 0)}</span>
              </div>
            </div>
          </div>
        )}

        {/* Execution Log */}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 200, marginTop: 8 }}>
          <div style={S.sectionTitle}>Execution Log</div>
          <div style={S.logArea}>
            {logs.length === 0
              ? <div style={{ color: 'var(--text-muted)', fontSize: 11.5, padding: 8 }}>No events yet.</div>
              : logs.map((l, i) => (
                <div key={i} style={{ display: 'flex', gap: 6, padding: '3px 0', borderBottom: '1px solid var(--border)', fontSize: 11.5 }}>
                  <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{new Date(l.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  <span style={{ color: LOG_COLOR[l.level] || 'var(--text-secondary)', flex: 1, wordBreak: 'break-word' }}>{l.msg}</span>
                </div>
              ))
            }
          </div>
        </div>
      </aside>
      </div>
    </div>
  );
}

// ── Plain file viewer (no AI change) ───────────────────────────────────────────
function PlainFileViewer({ file }) {
  if (!file) return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
      No file loaded.
    </div>
  );

  const lines = (file.content || '').split('\n');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      {/* Header bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 16px', background: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border)', flexShrink: 0,
      }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)', fontFamily: "'JetBrains Mono',monospace" }}>
          {file.path}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto' }}>
          {file.language} · {lines.length} lines · {file.size} B
        </span>
      </div>

      {/* Read-only Monaco editor */}
      <div style={{ flex: 1, overflow: 'hidden', background: 'var(--bg-base)' }}>
        <Editor
          height="100%"
          language={file.language || 'plaintext'}
          value={file.content || ''}
          theme="vs-dark"
          options={{
            readOnly: true,
            minimap: { enabled: file.size < 500_000 },
            wordWrap: file.size < 100_000 ? 'on' : 'off',
            lineNumbers: 'on',
            automaticLayout: true,
            scrollBeyondLastLine: false,
            renderWhitespace: 'selection',
            fontSize: 12.5,
          }}
        />
      </div>
    </div>
  );
}

// ── Approval panel ─────────────────────────────────────────────────────────────
function ApprovalPanel({ data, onDecide, onInspectDiff, approving }) {
  const [feedback, setFeedback] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const pa = data.pendingApproval;

  const changesCount = pa?.changes?.length || pa?.filesToModify?.length || 0;

  return (
    <div style={S.approvalBox}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 18 }}>🔍</span>
          <h3 style={{ margin: 0 }}>Human Review & Approval Required</h3>
        </div>
        {changesCount > 0 && (
          <button className="btn btn-secondary btn-sm" onClick={onInspectDiff} style={{ fontSize: 11.5 }}>
            ⚡ Inspect Diff ({changesCount} files)
          </button>
        )}
      </div>

      {pa?.summary && <p style={{ fontSize: 13, marginBottom: 10 }}>{pa.summary}</p>}

      {pa?.changes && pa.changes.length > 0 && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>Proposed Changes:</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {pa.changes.map((c, i) => (
              <div key={i} style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 6 }}>
                <span style={{ color: c.operation === 'added' ? 'var(--green)' : c.operation === 'deleted' ? 'var(--red)' : 'var(--yellow)', fontWeight: 700 }}>
                  {c.operation === 'added' ? 'A' : c.operation === 'deleted' ? 'D' : 'M'}
                </span>
                <span>{c.path}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showFeedback && (
        <textarea
          className="form-input"
          style={{ marginTop: 10, resize: 'vertical', minHeight: 60, fontSize: 13 }}
          placeholder="Describe modifications required…"
          value={feedback}
          onChange={e => setFeedback(e.target.value)}
        />
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <button className="btn btn-primary btn-sm" onClick={() => onDecide('approved', '', 'workspace')} disabled={approving}>
          {approving ? <span className="spinner" /> : '✅'} Accept All & Apply
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => onDecide('approved', '', 'github')} disabled={approving}>
          Commit & Push to GitHub
        </button>
        <button className="btn btn-danger btn-sm" onClick={() => onDecide('rejected')} disabled={approving}>
          ❌ Reject All
        </button>
        <button className="btn btn-secondary btn-sm" onClick={() => setShowFeedback(s => !s)} disabled={approving}>
          ✏️ Modify Plan
        </button>
        {showFeedback && feedback.trim() && (
          <button className="btn btn-secondary btn-sm" onClick={() => onDecide('modified', feedback)} disabled={approving}>
            Submit Feedback
          </button>
        )}
      </div>
    </div>
  );
}

// ── Misc ────────────────────────────────────────────────────────────────────────
const LOG_COLOR = { info: 'var(--text-secondary)', warn: 'var(--yellow)', error: 'var(--red)', success: 'var(--green)', tool: 'var(--blue)' };

function Centered({ children }) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', padding: 24 }}>{children}</div>;
}

function BotIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <circle cx="12" cy="5" r="2" />
      <path d="M12 7v4" />
      <line x1="8" y1="16" x2="8" y2="16" />
      <line x1="16" y1="16" x2="16" y2="16" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────────
const S = {
  shell: { display: 'flex', height: '100%', overflow: 'hidden', background: 'var(--bg-base)' },
  left: { width: 260, flexShrink: 0, background: 'var(--bg-surface)', borderRight: '1px solid var(--border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' },
  right: { width: 280, flexShrink: 0, background: 'var(--bg-surface)', borderLeft: '1px solid var(--border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' },
  center: { flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
  chatArea: { flex: 1, overflowY: 'auto', padding: '16px 20px' },
  inputBox: { padding: '0 20px 16px', borderTop: '1px solid var(--border)', paddingTop: 12, flexShrink: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: 6 },
  sectionTitle: { fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)' },
  projName: { fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' },
  meta: { fontSize: 12, color: 'var(--text-muted)' },
  bubble: { maxWidth: '80%', padding: '10px 14px', borderRadius: 10, lineHeight: 1.5 },
  bubbleUser: { background: 'var(--accent)', color: '#fff', borderBottomRightRadius: 3 },
  bubbleAgent: { background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-primary)', borderBottomLeftRadius: 3 },
  avatarUser: { width: 28, height: 28, borderRadius: 6, background: 'var(--accent)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12, flexShrink: 0 },
  avatarAgent: { width: 28, height: 28, borderRadius: 6, background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  textarea: { width: '100%', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', color: 'var(--text-primary)', fontFamily: 'inherit', fontSize: 13.5, resize: 'none', outline: 'none', lineHeight: 1.5 },
  logArea: { flex: 1, overflowY: 'auto', background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 6, padding: 8, minHeight: 180, maxHeight: 320, fontFamily: "'JetBrains Mono',monospace" },
  approvalBox: { background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: 10, padding: 16, margin: '8px 0 14px' },
};
