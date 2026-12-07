import { useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  Activity as ActivityIcon,
  Trash2,
  Terminal,
  History,
  RefreshCw,
  Clock,
  Cpu,
  Wrench,
  Sparkles,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';
import { useAuth, API_BASE, SOCKET_URL } from '../contexts/AuthContext';

const STATUS_BADGE = {
  completed: 'badge-green',
  running: 'badge-blue',
  queued: 'badge-purple',
  needs_approval: 'badge-yellow',
  failed: 'badge-red',
  cancelled: 'badge-red',
};

export default function Activity() {
  const { token } = useAuth();
  const [tab, setTab] = useState('history'); // 'history' | 'live'

  // Persisted Execution History state
  const [executions, setExecutions] = useState([]);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const limit = 15;

  // Live Socket.IO Stream state
  const [logs, setLogs] = useState([]);
  const [connected, setConnected] = useState(false);
  const [logFilter, setLogFilter] = useState('all');
  const bottomRef = useRef(null);

  const fetchHistory = useCallback(async () => {
    if (!token) return;
    setLoadingHistory(true);
    setHistoryError('');
    try {
      const params = new URLSearchParams({ limit: String(limit), skip: String(page * limit) });
      if (statusFilter) params.set('status', statusFilter);
      const r = await fetch(`${API_BASE}/workspace/history?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Failed to load execution history');
      const data = await r.json();
      setExecutions(data.executions || []);
      setTotal(data.total || 0);
    } catch (e) {
      setHistoryError(e.message);
    } finally {
      setLoadingHistory(false);
    }
  }, [token, page, statusFilter]);

  useEffect(() => {
    if (tab === 'history') fetchHistory();
  }, [tab, fetchHistory]);

  const openDetail = async (executionId) => {
    setLoadingDetail(true);
    setSelectedDetail({ executionId });
    try {
      const r = await fetch(`${API_BASE}/workspace/history/${executionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Failed to load execution details');
      setSelectedDetail(await r.json());
    } catch (e) {
      setSelectedDetail({ executionId, error: e.message });
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket'],
    });
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('agent_active', (msg) => addLog('started', `${msg.nodeName}: ${msg.step || 'active'}`));
    socket.on('tool_start', (msg) => addLog('tool', `Tool started: ${msg.toolName}`));
    socket.on('tool_end', (msg) => addLog(msg.success ? 'completed' : 'failed', `Tool ${msg.toolName} (${msg.durationMs}ms)`));
    socket.on('log_entry', (msg) => addLog(msg.level || 'log', msg.msg));

    function addLog(type, message) {
      setLogs((prev) => [...prev.slice(-199), { type, message, time: new Date().toISOString() }]);
    }

    return () => socket.disconnect();
  }, [token]);

  useEffect(() => {
    if (tab === 'live') bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs, tab]);

  const levelColor = (type) =>
    ({
      started: '#60a5fa',
      completed: '#4ade80',
      success: '#4ade80',
      failed: '#f87171',
      error: '#f87171',
      warn: '#fbbf24',
      tool: '#fbbf24',
    }[type] || 'var(--text-muted)');

  const visibleLogs = logFilter === 'all' ? logs : logs.filter((l) => l.type === logFilter);
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Activity &amp; Execution History</h1>
          <p>Inspect persisted workflow runs, agent/tool telemetry, LLM usage, and live Socket.IO streams</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className={`badge ${connected ? 'badge-green' : 'badge-red'}`}>
            <span
              className={connected ? 'pulse-dot' : ''}
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: connected ? 'var(--green)' : 'var(--red)',
              }}
            />
            {connected ? 'Socket Connected' : 'Disconnected'}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn btn-sm ${tab === 'history' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('history')}
            >
              <History size={14} /> Execution History
            </button>
            <button
              className={`btn btn-sm ${tab === 'live' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab('live')}
            >
              <Terminal size={14} /> Live Stream
            </button>
          </div>
        </div>
      </div>

      {tab === 'history' ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[
                { key: '', label: 'All' },
                { key: 'running', label: 'Running' },
                { key: 'needs_approval', label: 'Needs Approval' },
                { key: 'completed', label: 'Completed' },
                { key: 'failed', label: 'Failed' },
                { key: 'cancelled', label: 'Cancelled' },
              ].map((s) => (
                <button
                  key={s.key}
                  className={`btn btn-sm ${statusFilter === s.key ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setStatusFilter(s.key);
                    setPage(0);
                  }}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button className="btn btn-secondary btn-sm" onClick={fetchHistory} disabled={loadingHistory}>
              <RefreshCw size={13} /> Refresh
            </button>
          </div>

          {historyError && (
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <AlertCircle size={16} />
              <span>{historyError}</span>
            </div>
          )}

          {loadingHistory ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 64 }}>
              <span className="spinner spinner-lg" />
            </div>
          ) : executions.length === 0 ? (
            <div className="card empty-state">
              <History size={40} color="var(--accent)" />
              <h3>No executions recorded</h3>
              <p>Run a workflow from any project workspace to inspect its persisted execution timeline here.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {executions.map((ex) => (
                <div
                  key={ex.executionId}
                  className="card card-hover"
                  style={styles.execRow}
                  onClick={() => openDetail(ex.executionId)}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
                      <span className={`badge ${STATUS_BADGE[ex.status] || 'badge-purple'}`}>
                        {ex.status}
                      </span>
                      <span className="font-mono text-sm" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                        {ex.executionId}
                      </span>
                      {ex.currentAgent && (
                        <span className="text-sm text-muted">· {ex.currentAgent}</span>
                      )}
                    </div>
                    <div className="text-sm text-secondary">
                      {ex.currentStep || 'Workflow execution'}
                      {ex.revisionCount > 0 ? ` · ${ex.revisionCount} revision(s)` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12, color: 'var(--text-muted)' }}>
                    {ex.durationMs != null && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={12} /> {(ex.durationMs / 1000).toFixed(1)}s
                      </span>
                    )}
                    <span>{new Date(ex.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              ))}

              {total > limit && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                  <span className="text-sm text-muted">
                    Page {page + 1} of {totalPages} ({total} total)
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={page === 0}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft size={14} /> Prev
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      disabled={page + 1 >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['all', 'started', 'tool', 'completed', 'failed'].map((f) => (
                <button
                  key={f}
                  className={`btn btn-sm ${logFilter === f ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setLogFilter(f)}
                >
                  {f === 'all' ? `All (${logs.length})` : f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            {logs.length > 0 && (
              <button className="btn btn-secondary btn-sm" onClick={() => setLogs([])}>
                <Trash2 size={13} /> Clear
              </button>
            )}
          </div>

          <div className="card" style={styles.terminal}>
            <div style={styles.termHeader}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: 12 }}>
                <Terminal size={14} />
                <span className="font-mono">autodev-agent-stream</span>
              </div>
              <span className="text-sm text-muted">{visibleLogs.length} events</span>
            </div>

            <div style={styles.termBody} className="font-mono">
              {visibleLogs.length === 0 ? (
                <div className="empty-state" style={{ minHeight: 340 }}>
                  <ActivityIcon size={38} color="var(--accent)" />
                  <h3>No live events yet</h3>
                  <p>Agent events will stream here in real time when a workflow runs.</p>
                </div>
              ) : (
                visibleLogs.map((log, i) => (
                  <div key={i} style={styles.logRow}>
                    <span style={{ color: 'var(--text-muted)', flexShrink: 0, fontSize: 11.5 }}>
                      {new Date(log.time).toLocaleTimeString()}
                    </span>
                    <span style={{ color: levelColor(log.type), flexShrink: 0, minWidth: 88, fontWeight: 600 }}>
                      [{(log.type || 'LOG').toUpperCase()}]
                    </span>
                    <span style={{ color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                      {log.message}
                    </span>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>
          </div>
        </>
      )}

      {/* Execution Detail Modal */}
      {selectedDetail && (
        <div className="modal-backdrop" onClick={() => setSelectedDetail(null)}>
          <div className="card" style={styles.detailModal} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h2 className="font-mono" style={{ fontSize: 15 }}>Execution {selectedDetail.executionId}</h2>
                {selectedDetail.status && (
                  <span className={`badge ${STATUS_BADGE[selectedDetail.status] || 'badge-purple'}`} style={{ marginTop: 6 }}>
                    {selectedDetail.status}
                  </span>
                )}
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setSelectedDetail(null)}>
                <X size={16} />
              </button>
            </div>

            {loadingDetail ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
                <span className="spinner spinner-lg" />
              </div>
            ) : selectedDetail.error && !selectedDetail.events ? (
              <div className="alert alert-error">{selectedDetail.error}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {selectedDetail.error && (
                  <div className="alert alert-error">{selectedDetail.error}</div>
                )}

                {/* Agent Records */}
                <div>
                  <h3 style={styles.sectionHeading}><Cpu size={14} /> Agent Executions ({selectedDetail.agents?.length || 0})</h3>
                  {selectedDetail.agents?.length ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {selectedDetail.agents.map((a) => (
                        <div key={a._id} style={styles.subCard}>
                          <span style={{ fontWeight: 600 }}>{a.agentName}</span>
                          <span className="text-sm text-muted">{a.status} · {a.durationMs ?? 0}ms</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted">No agent records recorded.</p>
                  )}
                </div>

                {/* Tool Records */}
                <div>
                  <h3 style={styles.sectionHeading}><Wrench size={14} /> MCP Tool Calls ({selectedDetail.tools?.length || 0})</h3>
                  {selectedDetail.tools?.length ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {selectedDetail.tools.map((t) => (
                        <div key={t._id} style={styles.subCard}>
                          <span className="font-mono text-sm">{t.toolName}</span>
                          <span className={`badge ${t.success ? 'badge-green' : 'badge-red'}`}>
                            {t.status} ({t.durationMs ?? 0}ms)
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted">No tool calls recorded.</p>
                  )}
                </div>

                {/* LLM Usage */}
                <div>
                  <h3 style={styles.sectionHeading}><Sparkles size={14} /> LLM Usage ({selectedDetail.llmUsage?.length || 0})</h3>
                  {selectedDetail.llmUsage?.length ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {selectedDetail.llmUsage.map((u) => (
                        <div key={u._id} style={styles.subCard}>
                          <span className="text-sm">{u.agentName} ({u.model})</span>
                          <span className="text-sm text-muted">
                            {u.totalTokens} tokens · {u.latencyMs}ms
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted">No LLM usage records.</p>
                  )}
                </div>

                {/* Timeline */}
                <div>
                  <h3 style={styles.sectionHeading}><Clock size={14} /> Timeline ({selectedDetail.events?.length || 0})</h3>
                  <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {(selectedDetail.events || []).map((ev, idx) => (
                      <div key={idx} style={styles.subCard}>
                        <span className="text-sm">{ev.message || ev.type}</span>
                        <span className="text-sm text-muted">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  execRow: {
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    padding: '15px 18px',
    flexWrap: 'wrap',
  },
  detailModal: {
    width: '100%',
    maxWidth: 720,
    maxHeight: '85vh',
    overflowY: 'auto',
  },
  sectionHeading: {
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    fontSize: 13,
    marginBottom: 8,
    color: 'var(--text-primary)',
  },
  subCard: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '8px 12px',
    borderRadius: 8,
    background: 'rgba(255, 255, 255, 0.03)',
    border: '1px solid var(--border)',
    gap: 10,
  },
  terminal: {
    padding: 0,
    overflow: 'hidden',
    background: 'rgba(8, 10, 16, 0.92)',
  },
  termHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '10px 16px',
    borderBottom: '1px solid var(--border)',
    background: 'rgba(255, 255, 255, 0.02)',
  },
  termBody: {
    padding: '14px 18px',
    minHeight: 380,
    maxHeight: 580,
    overflowY: 'auto',
    fontSize: 12.5,
  },
  logRow: {
    display: 'flex',
    gap: 14,
    padding: '6px 0',
    borderBottom: '1px solid rgba(148, 163, 184, 0.08)',
    lineHeight: 1.5,
  },
};
