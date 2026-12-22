import { useEffect, useMemo, useState } from 'react';
import { ClassRescueLogo } from './components/ClassRescueLogo.jsx';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  GitBranch,
  HeartPulse,
  History,
  LayoutGrid,
  MapPin,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';

const SAMPLE_PROMPTS = [
  'Patil sir is on leave after 11',
  'Lab 2 PCs are down today',
  "Patil sir won't be there post 11",
  'Lab 1 PCs are down today',
  'Patil sir is on leave',
];

export default function App() {
  const [state, setState] = useState(null);
  const [activeTab, setActiveTab] = useState('timetable');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [clarification, setClarification] = useState(null);
  const [latestReport, setLatestReport] = useState(null);
  const [rippleAnalysis, setRippleAnalysis] = useState(null);
  const [expandedNodes, setExpandedNodes] = useState({ disruption: true, recovery: true });
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  async function fetchTimetable() {
    try {
      const res = await fetch('/api/timetable');
      const data = await res.json();
      setState(data);
    } catch {
      setErrorMsg('Unable to reach ClassRescue backend on port 3001.');
    }
  }

  useEffect(() => {
    fetchTimetable();
  }, []);

  async function handleDisrupt(customMessage) {
    const text = (customMessage ?? message).trim();
    if (!text) return;

    setLoading(true);
    setErrorMsg(null);
    setClarification(null);

    try {
      const res = await fetch('/api/disrupt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();

      if (data.status === 'clarify') {
        setClarification(data.question);
      } else {
        setState(data.state);
        setLatestReport(data.report);
        if (data.analysis) setRippleAnalysis(data.analysis);
        if (!customMessage) setMessage('');
      }
    } catch {
      setErrorMsg('Failed to process disruption. Check backend server.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyze(customMessage) {
    const text = (customMessage ?? message).trim();
    if (!text) return;

    setLoading(true);
    setErrorMsg(null);
    setClarification(null);

    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text }),
      });
      const data = await res.json();

      if (data.status === 'clarify') {
        setClarification(data.question);
      } else {
        setRippleAnalysis(data.analysis);
        setActiveTab('ripple');
      }
    } catch {
      setErrorMsg('Failed to analyze ripple effect. Check backend server.');
    } finally {
      setLoading(false);
    }
  }

  function toggleTreeNode(nodeId) {
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  }

  function getWorkloadClass(category) {
    if (category === 'Balanced') return { pill: 'wl-balanced', bar: '#16a34a' };
    if (category === 'Moderate Workload') return { pill: 'wl-moderate', bar: '#2563eb' };
    if (category === 'High Workload') return { pill: 'wl-high', bar: '#ea580c' };
    return { pill: 'wl-overloaded', bar: '#dc2626' };
  }

  async function handleReset() {
    setLoading(true);
    setClarification(null);
    setLatestReport(null);
    setRippleAnalysis(null);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = await res.json();
      setState(data.state);
      setMessage('');
    } finally {
      setLoading(false);
    }
  }

  function handleCopyNotice(text) {
    navigator.clipboard.writeText(text);
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 1800);
  }

  const classesList = useMemo(() => {
    if (!state) return ['SY-A', 'SY-B'];
    const set = new Set(state.timetable.map((t) => t.className));
    return [...set];
  }, [state]);

  const stats = useMemo(() => {
    if (!state) return { total: 0, updated: 0, unresolvable: 0, disruptions: 0 };
    return {
      total: state.timetable.length,
      updated: state.timetable.filter((t) => t.status === 'updated').length,
      unresolvable: state.timetable.filter((t) => t.status === 'unresolvable').length,
      disruptions: state.disruptions?.length || 0,
    };
  }, [state]);

  if (!state) {
    return (
      <div style={{ padding: 40, fontFamily: 'Inter, sans-serif' }}>
        {errorMsg ? (
          <div style={{ color: '#be123c', fontWeight: 600 }}>{errorMsg}</div>
        ) : (
          'Loading ClassRescue...'
        )}
      </div>
    );
  }

  const isClashFree = state.validation ? state.validation.valid : true;

  return (
    <div className="app-shell">
      {/* Dark Obsidian Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <ClassRescueLogo size={38} theme="dark" />
        </div>

        <nav className="nav-section">
          <div className="nav-label">Workspace</div>
          <button
            className={`nav-item ${activeTab === 'timetable' ? 'active' : ''}`}
            onClick={() => setActiveTab('timetable')}
          >
            <span className="nav-item-left">
              <Calendar size={16} /> Timetable
            </span>
            {stats.updated > 0 && <span className="nav-badge">{stats.updated} fixed</span>}
          </button>

          <button
            className={`nav-item ${activeTab === 'ripple' ? 'active' : ''}`}
            onClick={() => setActiveTab('ripple')}
          >
            <span className="nav-item-left">
              <GitBranch size={16} /> Ripple Analyzer
            </span>
            {rippleAnalysis && (
              <span className="nav-badge">{rippleAnalysis.severity.score}%</span>
            )}
          </button>

          <button
            className={`nav-item ${activeTab === 'wellness' ? 'active' : ''}`}
            onClick={() => setActiveTab('wellness')}
          >
            <span className="nav-item-left">
              <HeartPulse size={16} /> Faculty Wellness
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'resources' ? 'active' : ''}`}
            onClick={() => setActiveTab('resources')}
          >
            <span className="nav-item-left">
              <Users size={16} /> Free Resources
            </span>
          </button>

          <button
            className={`nav-item ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <span className="nav-item-left">
              <History size={16} /> Disruption Log
            </span>
            {stats.disruptions > 0 && <span className="nav-badge">{stats.disruptions}</span>}
          </button>

          <button
            className={`nav-item ${activeTab === 'notices' ? 'active' : ''}`}
            onClick={() => setActiveTab('notices')}
          >
            <span className="nav-item-left">
              <MessageSquare size={16} /> Student Notices
            </span>
          </button>
        </nav>

        <div className="scenarios-box">
          <div className="scenarios-title">
            <Sparkles size={14} color="#a3e635" /> Quick Test Scenarios
          </div>
          {SAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              className="scenario-btn"
              onClick={() => {
                setMessage(prompt);
                if (activeTab === 'ripple') {
                  handleAnalyze(prompt);
                } else {
                  handleDisrupt(prompt);
                }
              }}
              disabled={loading}
            >
              “{prompt}”
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <button className="reset-btn" onClick={handleReset} disabled={loading}>
            <RotateCcw size={15} /> Reset Sample Timetable
          </button>
        </div>
      </aside>

      {/* Main White Canvas */}
      <main className="main-canvas">
        <header className="topbar">
          <div className="topbar-left" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <ClassRescueLogo size={32} theme="light" showSubtitle={false} />
            <div style={{ width: 1, height: 28, background: '#e2e8f0' }} />
            <div>
              <h1>Today’s Timetable & Recovery</h1>
              <div className="topbar-sub">
                JSPM’s RSCOE · Computer Engineering Coordinator Console
              </div>
            </div>
          </div>

          <div className="topbar-pills">
            <span className={`status-pill ${isClashFree ? 'valid' : 'invalid'}`}>
              {isClashFree ? <ShieldCheck size={15} /> : <AlertTriangle size={15} />}
              {isClashFree ? 'Zero Clashes Verified' : 'Clash Detected'}
            </span>

            {activeTab === 'timetable' && (
              <div className="view-toggle">
                <button
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                >
                  Grid
                </button>
                <button
                  className={viewMode === 'table' ? 'active' : ''}
                  onClick={() => setViewMode('table')}
                >
                  Table
                </button>
              </div>
            )}
          </div>
        </header>

        {/* KPI Bento Strip */}
        <section className="kpi-strip">
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Scheduled Classes</div>
              <div className="kpi-value">{stats.total}</div>
            </div>
            <div className="kpi-dot" style={{ background: '#eef2ff', color: '#4f46e5' }}>
              <LayoutGrid size={18} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">Rescued / Updated</div>
              <div className="kpi-value" style={{ color: '#16a34a' }}>
                {stats.updated}
              </div>
            </div>
            <div className="kpi-dot" style={{ background: '#dcfce7', color: '#16a34a' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">No Solution</div>
              <div className="kpi-value" style={{ color: stats.unresolvable ? '#e11d48' : '#0f172a' }}>
                {stats.unresolvable}
              </div>
            </div>
            <div className="kpi-dot" style={{ background: '#ffe4e6', color: '#e11d48' }}>
              <XCircle size={18} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">Disruptions Handled</div>
              <div className="kpi-value">{stats.disruptions}</div>
            </div>
            <div className="kpi-dot" style={{ background: '#f1f5f9', color: '#334155' }}>
              <History size={18} />
            </div>
          </div>
        </section>

        {/* Main Workspace */}
        {activeTab === 'timetable' && (
          <div className="workspace-grid">
            {/* Left: Live Timetable */}
            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">
                  <Calendar size={17} color="#2563eb" /> Live Schedule
                </div>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Periods: {state.periods.join(' · ')}
                </span>
              </div>

              {viewMode === 'grid' ? (
                <div className="timetable-grid">
                  <div
                    className="tt-header-row"
                    style={{
                      gridTemplateColumns: `90px repeat(${classesList.length}, minmax(0, 1fr))`,
                    }}
                  >
                    <div className="tt-col-head">Time</div>
                    {classesList.map((cls) => (
                      <div key={cls} className="tt-col-head">
                        {cls}
                      </div>
                    ))}
                  </div>

                  {state.periods.map((period) => (
                    <div
                      key={period}
                      className="tt-row"
                      style={{
                        gridTemplateColumns: `90px repeat(${classesList.length}, minmax(0, 1fr))`,
                      }}
                    >
                      <div className="tt-time-cell">
                        <Clock size={14} style={{ margin: '0 auto 4px', color: '#64748b' }} />
                        {period}
                      </div>

                      {classesList.map((cls) => {
                        const entry = state.timetable.find(
                          (e) => e.period === period && e.className === cls
                        );
                        if (!entry) {
                          return (
                            <div key={cls} className="tt-slot-empty">
                              Free Slot
                            </div>
                          );
                        }

                        const changedPeriod = entry.original.period !== entry.period;
                        const changedFaculty = entry.original.faculty !== entry.faculty;
                        const changedRoom = entry.original.room !== entry.room;

                        return (
                          <div key={entry.id} className={`tt-class-card ${entry.status}`}>
                            <div className="tt-card-top">
                              <span className="tt-subject">{entry.subject}</span>
                              <span className={`tt-tag ${entry.status}`}>
                                {entry.status === 'original'
                                  ? entry.isLab
                                    ? 'Lab'
                                    : 'Scheduled'
                                  : entry.status === 'updated'
                                    ? changedPeriod
                                      ? 'Rescheduled'
                                      : 'Updated'
                                    : 'No Solution'}
                              </span>
                            </div>

                            <div className="tt-meta">
                              <span className="tt-meta-item">
                                <Users size={13} />
                                {changedFaculty && <span className="strike">{entry.original.faculty}</span>}
                                <strong>{entry.faculty}</strong>
                              </span>

                              <span className="tt-meta-item">
                                <MapPin size={13} />
                                {changedRoom && <span className="strike">{entry.original.room}</span>}
                                <strong>{entry.room}</strong>
                              </span>

                              {changedPeriod && (
                                <span className="tt-meta-item">
                                  <Clock size={13} />
                                  <span className="strike">{entry.original.period}</span>
                                  <strong>{entry.period}</strong>
                                </span>
                              )}
                            </div>

                            {entry.fixReason && <div className="tt-reason">{entry.fixReason}</div>}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : (
                <table className="tt-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Class</th>
                      <th>Subject</th>
                      <th>Faculty</th>
                      <th>Room</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.timetable.map((entry) => (
                      <tr key={entry.id} className={`row-${entry.status}`}>
                        <td>
                          {entry.original.period !== entry.period && (
                            <span className="strike">{entry.original.period}</span>
                          )}
                          <strong>{entry.period}</strong>
                        </td>
                        <td>{entry.className}</td>
                        <td>{entry.subject}</td>
                        <td>
                          {entry.original.faculty !== entry.faculty && (
                            <span className="strike">{entry.original.faculty}</span>
                          )}
                          <strong>{entry.faculty}</strong>
                        </td>
                        <td>
                          {entry.original.room !== entry.room && (
                            <span className="strike">{entry.original.room}</span>
                          )}
                          <strong>{entry.room}</strong>
                        </td>
                        <td>
                          <span className={`tt-tag ${entry.status}`}>{entry.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Right: AI Disruption Console & Student Notice */}
            <div className="right-col">
              <div className="ai-card">
                <div className="ai-card-header">
                  <div className="ai-card-title">
                    <Sparkles size={16} color="#a3e635" /> Report a Disruption
                  </div>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>Natural Language AI</span>
                </div>

                <div className="ai-input-wrap">
                  <textarea
                    className="ai-textarea"
                    placeholder='Type what went wrong... e.g. "Patil sir is on leave after 11" or "Lab 2 PCs are down today"'
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleDisrupt();
                      }
                    }}
                  />
                  <div className="ai-btn-row">
                    <button
                      className="ai-analyze-btn"
                      onClick={() => handleAnalyze()}
                      disabled={loading || !message.trim()}
                    >
                      <GitBranch size={15} /> Analyze Impact
                    </button>
                    <button
                      className="ai-submit-btn"
                      onClick={() => handleDisrupt()}
                      disabled={loading || !message.trim()}
                    >
                      <Send size={15} /> {loading ? 'Resolving...' : 'Fix Timetable'}
                    </button>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div className="clarify-box" style={{ background: '#fff1f2', borderColor: '#fda4af', color: '#9f1239' }}>
                  <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                  <div>{errorMsg}</div>
                </div>
              )}

              {clarification && (
                <div className="clarify-box">
                  <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <strong>Need Clarification:</strong>
                    <div style={{ marginTop: 4 }}>{clarification}</div>
                  </div>
                </div>
              )}

              {latestReport && (
                <>
                  <div className="panel-card">
                    <div className="panel-header">
                      <div className="panel-title">
                        <ShieldCheck size={17} color="#16a34a" /> Fix Explanation
                      </div>
                      <span style={{ fontSize: 12, color: '#64748b' }}>
                        {latestReport.affectedCount} class(es) affected
                      </span>
                    </div>

                    <div className="report-box">
                      {latestReport.repairedEarlierFixes?.map((msg, idx) => (
                        <div key={idx} className="clarify-box">
                          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                          <span>{msg}</span>
                        </div>
                      ))}

                      {latestReport.affectedCount === 0 && (
                        <div style={{ fontSize: 13, color: '#475569' }}>
                          No scheduled classes were affected by{' '}
                          <strong>{latestReport.parsed.resourceName}</strong> being unavailable during{' '}
                          {latestReport.parsed.unavailablePeriods.join(', ')}.
                        </div>
                      )}

                      {latestReport.changes.map((c) => (
                        <div key={c.entryId} className="change-item">
                          <div style={{ fontWeight: 700, marginBottom: 4 }}>
                            {c.className} · {c.subject} ({c.oldPeriod}
                            {c.newPeriod !== c.oldPeriod ? ` → ${c.newPeriod}` : ''})
                          </div>
                          <div style={{ color: '#166534' }}>{c.reason}</div>
                        </div>
                      ))}

                      {latestReport.unresolvable.map((u) => (
                        <div key={u.entryId} className="change-item error">
                          <div style={{ fontWeight: 700, color: '#9f1239', marginBottom: 4 }}>
                            Cannot Fix: {u.className} · {u.subject} ({u.period})
                          </div>
                          <div style={{ color: '#be123c' }}>{u.reason}</div>
                        </div>
                      ))}

                      {latestReport.candidateComparisons?.map((comp) => (
                        <div key={comp.entryId} style={{ marginTop: 4 }}>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                            Burnout-Aware Faculty Comparison ({comp.className} · {comp.subject})
                          </div>
                          <div className="comparison-grid">
                            {comp.candidates.map((cand) => (
                              <div
                                key={cand.name}
                                className={`comparison-card ${cand.selected ? 'selected' : ''}`}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                  <strong>
                                    #{cand.rank} Prof. {cand.name}
                                  </strong>
                                  <span className={`wl-pill ${getWorkloadClass(cand.projectedCategory).pill}`}>
                                    {cand.projectedCategory}
                                  </span>
                                </div>
                                <div>Subject match: {cand.subjectCompatible ? 'Yes' : 'Fallback'}</div>
                                <div>
                                  Workload: {cand.currentWorkloadScore}% →{' '}
                                  <strong>{cand.projectedWorkloadScore}%</strong>
                                </div>
                                <div>Consecutive after: {cand.consecutiveAfter}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="panel-card">
                    <div className="panel-header">
                      <div className="panel-title">
                        <MessageSquare size={17} color="#2563eb" /> Student Notice
                      </div>
                      <button
                        className="copy-btn"
                        onClick={() => handleCopyNotice(latestReport.studentNotice)}
                      >
                        {copiedNotice ? <Check size={14} color="#16a34a" /> : <Copy size={14} />}
                        {copiedNotice ? 'Copied!' : 'Copy'}
                      </button>
                    </div>
                    <div className="notice-box">{latestReport.studentNotice}</div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Ripple Effect Analyzer Tab */}
        {activeTab === 'ripple' && (
          <div className="ripple-layout">
            {/* Left: Interactive Impact Tree */}
            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">
                  <GitBranch size={17} color="#2563eb" /> Interactive Impact Tree
                </div>
                {rippleAnalysis && (
                  <button
                    className="ai-submit-btn"
                    style={{ padding: '7px 14px', fontSize: 12.5 }}
                    onClick={() => {
                      handleDisrupt(rippleAnalysis.rawMessage);
                      setActiveTab('timetable');
                    }}
                    disabled={loading}
                  >
                    <Send size={13} /> Apply Recovery Plan
                  </button>
                )}
              </div>

              <div className="impact-legend">
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: '#dc2626' }} /> Direct Impact
                </span>
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: '#ea580c' }} /> Secondary Impact
                </span>
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: '#16a34a' }} /> No Impact
                </span>
                <span className="legend-item">
                  <span className="legend-dot" style={{ background: '#4f46e5' }} /> Proposed Recovery
                </span>
              </div>

              {!rippleAnalysis ? (
                <div className="ai-card" style={{ marginTop: 4 }}>
                  <div className="ai-card-header">
                    <div className="ai-card-title">
                      <GitBranch size={16} color="#a3e635" /> Run Pre-Apply Ripple Analysis
                    </div>
                  </div>
                  <div className="ai-input-wrap">
                    <textarea
                      className="ai-textarea"
                      placeholder='Type a disruption to analyze... e.g. "Patil sir is on leave after 11"'
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleAnalyze();
                        }
                      }}
                    />
                    <button
                      className="ai-submit-btn"
                      onClick={() => handleAnalyze()}
                      disabled={loading || !message.trim()}
                    >
                      <GitBranch size={15} /> {loading ? 'Analyzing...' : 'Analyze Ripple Impact'}
                    </button>
                  </div>
                  {clarification && (
                    <div className="clarify-box" style={{ marginTop: 12 }}>
                      <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                      <span>{clarification}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="impact-tree">
                  {rippleAnalysis.impactTree.map((node, idx) => {
                    const isOpen = expandedNodes[node.id] ?? true;
                    return (
                      <div key={node.id}>
                        <div
                          className={`tree-node status-${node.status}`}
                          onClick={() => toggleTreeNode(node.id)}
                        >
                          <div className="tree-node-head">
                            <span className="tree-node-title">{node.title}</span>
                            <span className={`tree-node-badge ${node.status}`}>
                              {node.status === 'direct'
                                ? 'Direct'
                                : node.status === 'secondary'
                                  ? 'Secondary'
                                  : node.status === 'recovery'
                                    ? 'Recovery'
                                    : 'No Impact'}
                            </span>
                          </div>
                          <div className="tree-node-summary">{node.summary}</div>
                          {isOpen && node.details && node.details.length > 0 && (
                            <div className="tree-node-details">
                              {node.details.map((d, i) => (
                                <div key={i}>• {d}</div>
                              ))}
                            </div>
                          )}
                        </div>
                        {idx < rippleAnalysis.impactTree.length - 1 && (
                          <div className="tree-connector">
                            <ArrowDown size={16} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Severity Score & Direct/Secondary Breakdown */}
            <div className="right-col">
              {rippleAnalysis && (
                <>
                  <div className="ai-card" style={{ padding: 14 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="text"
                        className="ai-textarea"
                        style={{ minHeight: 38, height: 38, padding: '8px 12px', resize: 'none' }}
                        placeholder='Analyze another disruption... e.g. "Lab 2 PCs are down today"'
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAnalyze();
                          }
                        }}
                      />
                      <button
                        className="ai-submit-btn"
                        style={{ whiteSpace: 'nowrap', padding: '0 14px' }}
                        onClick={() => handleAnalyze()}
                        disabled={loading || !message.trim()}
                      >
                        <GitBranch size={14} /> Analyze
                      </button>
                    </div>
                  </div>
                  <div className="panel-card">
                    <div className="panel-header">
                      <div className="panel-title">
                        <Activity size={17} color="#ea580c" /> Impact Severity &amp; Breakdown
                      </div>
                      <span className={`tt-tag ${rippleAnalysis.severity.score >= 65 ? 'unresolvable' : 'original'}`}>
                        {rippleAnalysis.severity.level} Severity
                      </span>
                    </div>

                    <div className="severity-box">
                      <div>
                        <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                          IMPACT SEVERITY SCORE
                        </div>
                        <div style={{ fontSize: 13, color: '#334155', marginTop: 4 }}>
                          {rippleAnalysis.severity.explanation}
                        </div>
                      </div>
                      <div
                        className="severity-score"
                        style={{
                          color:
                            rippleAnalysis.severity.score >= 65
                              ? '#dc2626'
                              : rippleAnalysis.severity.score >= 35
                                ? '#ea580c'
                                : '#16a34a',
                        }}
                      >
                        {rippleAnalysis.severity.score}/100
                      </div>
                    </div>

                    <div style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>
                      Transparent Score Formula:
                    </div>
                    <div className="formula-list">
                      {rippleAnalysis.severity.formulaBreakdown.map((item, i) => (
                        <div key={i} className="formula-row">
                          <span>
                            <strong>{item.factor}</strong> ({item.detail})
                          </span>
                          <strong>+{item.points} pts</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="panel-card">
                    <div className="panel-header">
                      <div className="panel-title">Direct vs Secondary Consequences</div>
                    </div>
                    <div className="report-box">
                      <div className="change-item error">
                        <strong>
                          Direct Impact ({rippleAnalysis.directImpact.totalAffectedClasses} class(es))
                        </strong>
                        <div style={{ marginTop: 4, fontSize: 12.5 }}>
                          Affected Faculty:{' '}
                          {rippleAnalysis.directImpact.affectedFaculty.join(', ') || 'None'} ·
                          Affected Rooms:{' '}
                          {rippleAnalysis.directImpact.affectedRooms.join(', ') || 'None'}
                        </div>
                        {rippleAnalysis.directImpact.directConsequences.map((c, i) => (
                          <div key={i} style={{ marginTop: 4, fontSize: 12.5 }}>
                            • {c}
                          </div>
                        ))}
                      </div>

                      <div className="clarify-box">
                        <div>
                          <strong>Secondary Consequences &amp; Dependencies</strong>
                          {rippleAnalysis.secondaryImpact.secondaryConsequences.length === 0 ? (
                            <div style={{ marginTop: 4 }}>No secondary ripple effects detected.</div>
                          ) : (
                            rippleAnalysis.secondaryImpact.secondaryConsequences.map((s, i) => (
                              <div key={i} style={{ marginTop: 4 }}>
                                • {s}
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {rippleAnalysis.proposedRecovery.candidateComparisons?.map((comp) => (
                        <div key={comp.entryId}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>
                            Replacement Candidate Comparison ({comp.className} · {comp.subject})
                          </div>
                          <div className="comparison-grid">
                            {comp.candidates.map((cand) => (
                              <div
                                key={cand.name}
                                className={`comparison-card ${cand.selected ? 'selected' : ''}`}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                  <strong>
                                    #{cand.rank} Prof. {cand.name}
                                  </strong>
                                  <span className={`wl-pill ${getWorkloadClass(cand.projectedCategory).pill}`}>
                                    {cand.projectedCategory}
                                  </span>
                                </div>
                                <div>Subject compatibility: {cand.subjectCompatible ? 'Compatible' : 'Fallback'}</div>
                                <div>
                                  Projected load: {cand.currentWorkloadScore}% →{' '}
                                  <strong>{cand.projectedWorkloadScore}%</strong>
                                </div>
                                <div>Consecutive lectures: {cand.consecutiveAfter}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Faculty Wellness Dashboard Tab */}
        {activeTab === 'wellness' && state.wellness && (
          <div style={{ padding: '20px 28px 28px' }}>
            <div className="wellness-kpi-grid">
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Total Faculty</div>
                  <div className="kpi-value">{state.wellness.summary.totalFaculty}</div>
                </div>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Available Faculty</div>
                  <div className="kpi-value" style={{ color: '#2563eb' }}>
                    {state.wellness.summary.availableFaculty}
                  </div>
                </div>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Balanced</div>
                  <div className="kpi-value" style={{ color: '#16a34a' }}>
                    {state.wellness.summary.balancedCount}
                  </div>
                </div>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">High Workload</div>
                  <div className="kpi-value" style={{ color: '#ea580c' }}>
                    {state.wellness.summary.highWorkloadCount}
                  </div>
                </div>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Overloaded</div>
                  <div className="kpi-value" style={{ color: '#dc2626' }}>
                    {state.wellness.summary.overloadedCount}
                  </div>
                </div>
              </div>
              <div className="kpi-card">
                <div>
                  <div className="kpi-label">Consecutive</div>
                  <div className="kpi-value">{state.wellness.summary.consecutiveFacultyCount}</div>
                </div>
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">
                  <HeartPulse size={17} color="#16a34a" /> Faculty Burnout Prevention &amp; Workload Balance
                </div>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Soft-constraint ranking prioritizes balanced faculty when multiple replacements are feasible
                </span>
              </div>

              <div className="wellness-card-grid">
                {state.wellness.faculty.map((fac) => {
                  const style = getWorkloadClass(fac.category);
                  return (
                    <div key={fac.name} className="wellness-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 15 }}>Prof. {fac.name}</strong>
                        <span className={`wl-pill ${style.pill}`}>{fac.category}</span>
                      </div>

                      <div className="workload-bar-bg">
                        <div
                          className="workload-bar-fill"
                          style={{ width: `${fac.workloadScore}%`, background: style.bar }}
                        />
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#475569', marginBottom: 10 }}>
                        <span>Workload Score</span>
                        <strong>{fac.workloadScore}%</strong>
                      </div>

                      <div style={{ fontSize: 12.5, color: '#334155', display: 'grid', gap: 4 }}>
                        <div>Assigned lectures: <strong>{fac.assignedLectures}</strong></div>
                        <div>Total teaching hours: <strong>{fac.totalTeachingHours} hr(s)</strong></div>
                        <div>Consecutive lectures: <strong>{fac.consecutiveLectures}</strong></div>
                        <div>Adjustment lectures: <strong>{fac.additionalLectures}</strong></div>
                        <div>Remaining free periods: <strong>{fac.remainingFreePeriods}</strong></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Free Resources Tab */}
        {activeTab === 'resources' && (
          <div style={{ padding: '20px 28px 28px' }}>
            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">Faculty & Room Availability</div>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Green = Free · Grey = Scheduled/Not Free · Red = Down/On Leave
                </span>
              </div>

              <h3 style={{ fontSize: 13, color: '#64748b', marginBottom: 6 }}>FACULTY</h3>
              <div className="resource-grid">
                {Object.values(state.faculty).map((fac) => (
                  <div key={fac.name} className="resource-card">
                    <strong>Prof. {fac.name}</strong>
                    <div className="period-pills">
                      {state.periods.map((p) => {
                        const isDown = fac.unavailablePeriods.includes(p);
                        const isBusy = state.timetable.some(
                          (e) => e.status !== 'unresolvable' && e.period === p && e.faculty === fac.name
                        );
                        const isFree = !isDown && !isBusy && fac.freePeriods.includes(p);
                        const cls = isDown ? 'down' : isFree ? 'free' : 'busy';
                        return (
                          <span key={p} className={`period-pill ${cls}`}>
                            {p}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <h3 style={{ fontSize: 13, color: '#64748b', margin: '20px 0 6px' }}>ROOMS & LABS</h3>
              <div className="resource-grid">
                {Object.values(state.rooms).map((room) => (
                  <div key={room.name} className="resource-card">
                    <strong>{room.name}</strong>{' '}
                    <span style={{ fontSize: 11, color: '#64748b' }}>({room.roomKind})</span>
                    <div className="period-pills">
                      {state.periods.map((p) => {
                        const isDown = room.unavailablePeriods.includes(p);
                        const isBusy = state.timetable.some(
                          (e) => e.status !== 'unresolvable' && e.period === p && e.room === room.name
                        );
                        const isFree = !isDown && !isBusy && room.freePeriods.includes(p);
                        const cls = isDown ? 'down' : isFree ? 'free' : 'busy';
                        return (
                          <span key={p} className={`period-pill ${cls}`}>
                            {p}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Disruption Log Tab */}
        {activeTab === 'history' && (
          <div style={{ padding: '20px 28px 28px' }}>
            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">Disruption Timeline</div>
              </div>
              {state.disruptions.length === 0 ? (
                <div style={{ color: '#64748b', fontSize: 13.5 }}>
                  No disruptions reported yet. Use the Timetable tab to report one.
                </div>
              ) : (
                <div className="report-box">
                  {[...state.disruptions].reverse().map((d) => (
                    <div key={d.id} className="resource-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <strong>“{d.rawMessage}”</strong>
                        <span className="tt-tag original">
                          {d.parsed.resourceName} · {d.parsed.unavailablePeriods.join(', ')}
                        </span>
                      </div>
                      <div className="notice-box" style={{ marginTop: 8 }}>
                        {d.studentNotice}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Student Notices Tab */}
        {activeTab === 'notices' && (
          <div style={{ padding: '20px 28px 28px' }}>
            <div className="panel-card">
              <div className="panel-header">
                <div className="panel-title">All Generated Student Notices</div>
              </div>
              {state.disruptions.length === 0 ? (
                <div style={{ color: '#64748b', fontSize: 13.5 }}>
                  Notices will appear here as soon as a disruption is resolved.
                </div>
              ) : (
                <div className="report-box">
                  {[...state.disruptions].reverse().map((d) => (
                    <div key={d.id} className="notice-box" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
                      <div>{d.studentNotice}</div>
                      <button className="copy-btn" onClick={() => handleCopyNotice(d.studentNotice)}>
                        <Copy size={13} /> Copy
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
