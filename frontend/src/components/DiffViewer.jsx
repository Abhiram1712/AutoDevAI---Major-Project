import React, { useState, useMemo } from 'react';
import * as Diff from 'diff';
import { DiffEditor } from '@monaco-editor/react';

/**
 * VS Code / Antigravity style Diff Viewer supporting both Side-by-Side and Unified views.
 */
export function DiffViewer({
  change,
  onApprove,
  onReject,
  loading = false,
}) {
  const [viewMode, setViewMode] = useState('side-by-side'); // 'side-by-side' | 'unified'

  if (!change) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        color: 'var(--text-muted)',
        gap: 12,
        padding: 32,
      }}>
        <span style={{ fontSize: 28 }}>⚡</span>
        <div style={{ fontSize: 14 }}>Select a file from the repository tree or changes panel to inspect diff</div>
      </div>
    );
  }

  const oldText = change.oldContent || '';
  const newText = change.newContent || '';
  const isApplied = change.status === 'applied';

  // Compute line diff structures for side-by-side and unified rendering
  const { sideBySideRows, unifiedRows } = useMemo(() => {
    const diffResult = Diff.diffLines(oldText, newText);

    // Build unified rows
    const uRows = [];
    let oldLineNum = 1;
    let newLineNum = 1;

    diffResult.forEach(part => {
      const lines = part.value.replace(/\n$/, '').split('\n');
      lines.forEach(line => {
        if (part.added) {
          uRows.push({ type: 'added', text: line, oldNum: '', newNum: newLineNum++ });
        } else if (part.removed) {
          uRows.push({ type: 'removed', text: line, oldNum: oldLineNum++, newNum: '' });
        } else {
          uRows.push({ type: 'normal', text: line, oldNum: oldLineNum++, newNum: newLineNum++ });
        }
      });
    });

    // Build side-by-side rows
    const sRows = [];
    const oldLines = oldText.replace(/\r\n/g, '\n').split('\n');
    const newLines = newText.replace(/\r\n/g, '\n').split('\n');

    let oldIdx = 0;
    let newIdx = 0;

    diffResult.forEach(part => {
      const count = part.count || 0;
      if (part.added) {
        for (let i = 0; i < count; i++) {
          sRows.push({
            left: { num: '', text: '', type: 'empty' },
            right: { num: newIdx + 1, text: newLines[newIdx] ?? '', type: 'added' },
          });
          newIdx++;
        }
      } else if (part.removed) {
        for (let i = 0; i < count; i++) {
          sRows.push({
            left: { num: oldIdx + 1, text: oldLines[oldIdx] ?? '', type: 'removed' },
            right: { num: '', text: '', type: 'empty' },
          });
          oldIdx++;
        }
      } else {
        for (let i = 0; i < count; i++) {
          sRows.push({
            left: { num: oldIdx + 1, text: oldLines[oldIdx] ?? '', type: 'normal' },
            right: { num: newIdx + 1, text: newLines[newIdx] ?? '', type: 'normal' },
          });
          oldIdx++;
          newIdx++;
        }
      }
    });

    return { sideBySideRows: sRows, unifiedRows: uRows };
  }, [oldText, newText]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--bg-base)' }}>
      {/* Top Bar: File Path, Badges, View Toggle & Actions */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 16px',
        borderBottom: '1px solid var(--border)',
        background: 'var(--bg-surface)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
            {change.path}
          </span>
          <span className="badge badge-purple" style={{ fontSize: 11 }}>
            {change.language || 'code'}
          </span>
          <span style={{
            fontSize: 11,
            fontWeight: 700,
            textTransform: 'uppercase',
            color: change.operation === 'added' ? 'var(--green)' : change.operation === 'deleted' ? 'var(--red)' : 'var(--yellow)',
          }}>
            {change.operation}
          </span>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', gap: 6 }}>
            <span style={{ color: 'var(--green)' }}>+{change.additions || 0}</span>
            <span style={{ color: 'var(--red)' }}>-{change.deletions || 0}</span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* View Toggle */}
          <div style={{ display: 'flex', background: 'var(--bg-card)', padding: 2, borderRadius: 6, border: '1px solid var(--border)' }}>
            <button
              onClick={() => setViewMode('side-by-side')}
              style={{
                background: viewMode === 'side-by-side' ? 'var(--accent)' : 'transparent',
                color: viewMode === 'side-by-side' ? '#fff' : 'var(--text-secondary)',
                border: 'none',
                borderRadius: 4,
                padding: '4px 8px',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Side by Side
            </button>
            <button
              onClick={() => setViewMode('unified')}
              style={{
                background: viewMode === 'unified' ? 'var(--accent)' : 'transparent',
                color: viewMode === 'unified' ? '#fff' : 'var(--text-secondary)',
                border: 'none',
                borderRadius: 4,
                padding: '4px 8px',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Unified
            </button>
          </div>

          {/* Action Buttons */}
          {!isApplied && onApprove && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => onApprove(change)}
                disabled={loading}
                title="Apply this file change"
              >
                Accept File
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => onReject(change)}
                disabled={loading}
                title="Discard this file change"
              >
                Reject File
              </button>
            </div>
          )}

          {isApplied && (
            <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>? Applied</span>
          )}
        </div>
      </div>

      {/* AI Explanation Banner */}
      {(change.explanation?.whatChanged || change.explanation?.why) && (
        <div style={{
          padding: '10px 16px',
          background: 'rgba(99, 102, 241, 0.08)',
          borderBottom: '1px solid var(--border)',
          fontSize: 12.5,
          flexShrink: 0,
        }}>
          {change.explanation.whatChanged && (
            <div style={{ marginBottom: 4 }}>
              <span style={{ fontWeight: 600, color: 'var(--accent)' }}>What changed: </span>
              <span style={{ color: 'var(--text-primary)' }}>{change.explanation.whatChanged}</span>
            </div>
          )}
          {change.explanation.why && (
            <div>
              <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>Why: </span>
              <span style={{ color: 'var(--text-secondary)' }}>{change.explanation.why}</span>
            </div>
          )}
        </div>
      )}

      {/* Diff Content View Area */}
      <div style={{ flex: 1, overflow: 'auto', fontFamily: "'JetBrains Mono', monospace", fontSize: 12 }}>
        {viewMode === 'side-by-side' ? (
          <DiffEditor
            height="100%"
            language={change.language || 'plaintext'}
            original={oldText}
            modified={newText}
            theme="vs-dark"
            options={{
              readOnly: true,
              renderSideBySide: true,
              automaticLayout: true,
              minimap: { enabled: false },
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
            }}
          />
        ) : (
          /* Unified View */
          <div>
            <div style={{ padding: '4px 12px', background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
              UNIFIED DIFF
            </div>
            {unifiedRows.map((row, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  background: row.type === 'added' ? 'rgba(34, 197, 94, 0.12)' : row.type === 'removed' ? 'rgba(239, 68, 68, 0.12)' : 'transparent',
                  lineHeight: '20px',
                }}
              >
                <span style={{ width: 44, textAlign: 'right', paddingRight: 8, color: 'var(--text-muted)', userSelect: 'none', flexShrink: 0 }}>
                  {row.oldNum}
                </span>
                <span style={{ width: 44, textAlign: 'right', paddingRight: 8, color: 'var(--text-muted)', userSelect: 'none', flexShrink: 0 }}>
                  {row.newNum}
                </span>
                <span style={{
                  width: 20,
                  textAlign: 'center',
                  userSelect: 'none',
                  color: row.type === 'added' ? 'var(--green)' : row.type === 'removed' ? 'var(--red)' : 'var(--text-muted)',
                  fontWeight: 700,
                  flexShrink: 0,
                }}>
                  {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                </span>
                <span style={{
                  whiteSpace: 'pre',
                  color: row.type === 'added' ? '#86efac' : row.type === 'removed' ? '#fca5a5' : 'var(--text-primary)',
                  flex: 1,
                  paddingRight: 16,
                }}>
                  {row.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DiffLine({ num, text, type }) {
  const isAdded = type === 'added';
  const isRemoved = type === 'removed';
  const isEmpty = type === 'empty';

  return (
    <div style={{
      display: 'flex',
      background: isAdded ? 'rgba(34, 197, 94, 0.12)' : isRemoved ? 'rgba(239, 68, 68, 0.12)' : isEmpty ? 'rgba(0,0,0,0.2)' : 'transparent',
      lineHeight: '20px',
      minHeight: '20px',
    }}>
      <span style={{
        width: 44,
        textAlign: 'right',
        paddingRight: 8,
        color: 'var(--text-muted)',
        userSelect: 'none',
        flexShrink: 0,
        borderRight: '1px solid var(--border)',
      }}>
        {num}
      </span>
      <span style={{
        width: 18,
        textAlign: 'center',
        userSelect: 'none',
        color: isAdded ? 'var(--green)' : isRemoved ? 'var(--red)' : 'transparent',
        fontWeight: 700,
        flexShrink: 0,
      }}>
        {isAdded ? '+' : isRemoved ? '-' : ''}
      </span>
      <span style={{
        whiteSpace: 'pre',
        color: isAdded ? '#86efac' : isRemoved ? '#fca5a5' : isEmpty ? 'transparent' : 'var(--text-primary)',
        flex: 1,
        paddingRight: 16,
        overflow: 'hidden',
      }}>
        {text}
      </span>
    </div>
  );
}
