import {
  Compass,
  Code2,
  Eye,
  ShieldCheck,
  FlaskConical,
  FileText,
  ArrowRight,
  Cpu,
  Layers,
} from 'lucide-react';

const AGENTS = [
  {
    id: 'analyzer',
    name: 'Analyzer',
    role: 'Inspects repository architecture, tech stack, and entry points via RAG',
    color: '#06b6d4',
    icon: Cpu,
    stage: 'Discovery',
  },
  {
    id: 'planner',
    name: 'Planner',
    role: 'Decomposes tasks into actionable subtasks and orchestrates MCP tool calls',
    color: '#6366f1',
    icon: Compass,
    stage: 'Planning',
  },
  {
    id: 'architect',
    name: 'Architect',
    role: 'Designs folder structure, API contracts, schemas, and system diagrams',
    color: '#8b5cf6',
    icon: Layers,
    stage: 'Design',
  },
  {
    id: 'developer',
    name: 'Developer',
    role: 'Synthesizes clean code changes, new files, and targeted patches',
    color: '#3b82f6',
    icon: Code2,
    stage: 'Implementation',
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    role: 'Audits code quality, maintainability, edge cases, and design patterns',
    color: '#f59e0b',
    icon: Eye,
    stage: 'Quality Gate',
  },
  {
    id: 'security',
    name: 'Security',
    role: 'Scans for injection risks, auth gaps, secret exposure, and OWASP issues',
    color: '#ef4444',
    icon: ShieldCheck,
    stage: 'Security Gate',
  },
  {
    id: 'tester',
    name: 'Tester',
    role: 'Generates and runs unit/integration tests and triggers self-healing loops',
    color: '#22c55e',
    icon: FlaskConical,
    stage: 'Verification',
  },
  {
    id: 'docs',
    name: 'Docs Agent',
    role: 'Produces up-to-date README, API reference, and architecture docs',
    color: '#a78bfa',
    icon: FileText,
    stage: 'Documentation',
  },
];

export default function Agents() {
  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>AI Agents</h1>
          <p>Specialized LangGraph agents collaborating with human-in-the-loop approval gates</p>
        </div>
        <span className="badge badge-purple">{AGENTS.length} Active Nodes</span>
      </div>

      {/* Pipeline Overview */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
          <h3>Autonomous Execution Pipeline</h3>
          <span className="text-sm text-muted">Checkpointed in MongoDB · Streamed via Socket.IO</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {AGENTS.map((a, i) => {
            const Icon = a.icon;
            return (
              <span key={a.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 9,
                    fontSize: 12.5,
                    fontWeight: 600,
                    background: `${a.color}18`,
                    color: a.color,
                    border: `1px solid ${a.color}38`,
                  }}
                >
                  <Icon size={13} />
                  {a.name}
                </span>
                {i < AGENTS.length - 1 && <ArrowRight size={14} color="var(--text-muted)" />}
              </span>
            );
          })}
        </div>
      </div>

      {/* Agent Cards */}
      <div className="grid-auto">
        {AGENTS.map((agent) => {
          const Icon = agent.icon;
          return (
            <div key={agent.id} className="card card-hover">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 11,
                      background: `${agent.color}20`,
                      border: `1px solid ${agent.color}44`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: agent.color,
                    }}
                  >
                    <Icon size={20} />
                  </div>
                  <div>
                    <h3>{agent.name}</h3>
                    <div className="text-sm text-muted">{agent.stage}</div>
                  </div>
                </div>
                <span
                  className="badge"
                  style={{ background: `${agent.color}1a`, color: agent.color, borderColor: `${agent.color}33` }}
                >
                  <span
                    className="pulse-dot"
                    style={{ width: 6, height: 6, borderRadius: '50%', background: agent.color }}
                  />
                  Ready
                </span>
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.55 }}>{agent.role}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
