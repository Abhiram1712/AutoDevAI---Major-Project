import React from 'react';

/**
 * VS Code / Antigravity Source Control style Changes panel.
 */
export function ChangesPanel({
  changes = [],
  selectedFile,
  onSelectFile,
  onApproveFile,
  onRejectFile,
  onApproveAll,
  onRejectAll,
  loading = false,
}) {
  const pendingChanges = changes.filter(c => c.status !== 'rejected');
  const modifiedList = pendingChanges.filter(c => c.operation === 'modified');
  const addedList = pendingChanges.filter(c => c.operation === 'added');
  const deletedList = pendingChanges.filter(c => c.operation === 'deleted');
  const renamedList = pendingChanges.filter(c => c.operation === 'renamed');

  const totalAdditions = changes.reduce((sum, c) => sum + (c.additions || 0), 0);
  const totalDeletions = changes.reduce((sum, c) => sum + (c.deletions || 0), 0);
  const allApplied = changes.length > 0 && changes.every(c => c.status === 'applied');
  const hasPending = changes.some(c => c.status === 'pending');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header with Stats & Batch Actions */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
            Changes ({pendingChanges.length})
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'flex', gap: 8, marginTop: 2 }}>
            <span style={{ color: 'var(--green)' }}>+{totalAdditions}</span>
            <span style={{ color: 'var(--red)' }}>-{totalDeletions}</span>
          </div>
        </div>

        {hasPending && (
          <div style={{ display: 'flex', gap: 6 }}>
              <button
              className="btn btn-primary btn-sm"
              style={{ fontSize: 11.5, padding: '4px 8px' }}
              onClick={onApproveAll}
              disabled={loading}
              title="Accept all pending file changes"
            >
              ✓ Accept All
            </button>
            <button
              className="btn btn-danger btn-sm"
              style={{ fontSize: 11.5, padding: '4px 8px' }}
              onClick={onRejectAll}
              disabled={loading}
              title="Reject all pending changes"
            >
              ✕ Reject All
            </button>
          </div>
        )}
      </div>

      {allApplied && (
        <div style={{
          padding: '8px 12px',
          borderRadius: 8,
          background: 'rgba(34, 197, 94, 0.1)',
          border: '1px solid rgba(34, 197, 94, 0.3)',
          color: 'var(--green)',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 6
        }}>
          ? All changes applied
        </div>
      )}

      {/* Grouped lists */}
      {modifiedList.length > 0 && (
        <ChangeGroup
          title="Modified"
          badgeText={`${modifiedList.length}`}
          badgeColor="var(--yellow)"
          items={modifiedList}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
          onApproveFile={onApproveFile}
          onRejectFile={onRejectFile}
          loading={loading}
        />
      )}

      {addedList.length > 0 && (
        <ChangeGroup
          title="Added"
          badgeText={`${addedList.length}`}
          badgeColor="var(--green)"
          items={addedList}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
          onApproveFile={onApproveFile}
          onRejectFile={onRejectFile}
          loading={loading}
        />
      )}

      {deletedList.length > 0 && (
        <ChangeGroup
          title="Deleted"
          badgeText={`${deletedList.length}`}
          badgeColor="var(--red)"
          items={deletedList}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
          onApproveFile={onApproveFile}
          onRejectFile={onRejectFile}
          loading={loading}
        />
      )}

      {renamedList.length > 0 && (
        <ChangeGroup
          title="Renamed"
          badgeText={`${renamedList.length}`}
          badgeColor="var(--blue)"
          items={renamedList}
          selectedFile={selectedFile}
          onSelectFile={onSelectFile}
          onApproveFile={onApproveFile}
          onRejectFile={onRejectFile}
          loading={loading}
        />
      )}

      {changes.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: '16px 0' }}>
          No pending code changes
        </div>
      )}
    </div>
  );
}

function ChangeGroup({
  title,
  badgeText,
  badgeColor,
  items,
  selectedFile,
  onSelectFile,
  onApproveFile,
  onRejectFile,
  loading,
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{
        fontSize: 11,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.05em',
        color: 'var(--text-muted)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 4px',
      }}>
        <span>{title}</span>
        <span style={{ color: badgeColor, fontSize: 11 }}>{badgeText}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {items.map(item => {
          const isSelected = selectedFile === item.path;
          const isApplied = item.status === 'applied';

          return (
            <div
              key={item.path}
              onClick={() => onSelectFile(item.path)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 8px',
                borderRadius: 6,
                background: isSelected ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                border: isSelected ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              className="hover:bg-slate-800/30"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', flex: 1 }}>
                <span style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: badgeColor,
                  width: 14,
                  textAlign: 'center',
                }}>
                  {item.operation === 'added' ? 'A' : item.operation === 'deleted' ? 'D' : item.operation === 'renamed' ? 'R' : 'M'}
                </span>
                <span style={{
                  fontSize: 12.5,
                  color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  textDecoration: item.operation === 'deleted' ? 'line-through' : 'none',
                }}>
                  {item.path}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {/* Stats badge */}
                {(item.additions > 0 || item.deletions > 0) && (
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', marginRight: 4 }}>
                    {item.additions > 0 && <span style={{ color: 'var(--green)' }}>+{item.additions} </span>}
                    {item.deletions > 0 && <span style={{ color: 'var(--red)' }}>-{item.deletions}</span>}
                  </span>
                )}

                {/* Per-file action buttons */}
                {!isApplied && (
                  <>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 5px', fontSize: 11, color: 'var(--green)' }}
                      onClick={(e) => { e.stopPropagation(); onApproveFile(item); }}
                      disabled={loading}
                      title="Accept this file"
                    >
                      ?
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 5px', fontSize: 11, color: 'var(--red)' }}
                      onClick={(e) => { e.stopPropagation(); onRejectFile(item); }}
                      disabled={loading}
                      title="Reject this file"
                    >
                      ?
                    </button>
                  </>
                )}

                {isApplied && (
                  <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 600 }}>?</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
