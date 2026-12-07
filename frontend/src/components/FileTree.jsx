import React, { useState } from 'react';

/**
 * Renders hierarchical file tree with VS Code style status indicators (A, M, D, R).
 */
export function FileTree({ tree = [], pendingChanges = [], selectedFile, onSelectFile }) {
  const [expandedFolders, setExpandedFolders] = useState({});

  const toggleFolder = (folderPath) => {
    setExpandedFolders(prev => ({ ...prev, [folderPath]: !prev[folderPath] }));
  };

  // Map pending changes by relative path for quick status lookup
  const changesMap = React.useMemo(() => {
    const map = {};
    (pendingChanges || []).forEach(c => {
      const normalized = (c.path || '').replace(/^[\\\/]+/, '').replace(/\\/g, '/');
      map[normalized] = c;
    });
    return map;
  }, [pendingChanges]);

  // Build nested folder structure combining disk tree and pending added/virtual files
  const fileStructure = React.useMemo(() => {
    const root = { name: 'root', isDirectory: true, children: {} };

    // 1. Add on-disk files
    (tree || []).forEach(item => {
      const parts = item.path.split('/');
      let curr = root;
      parts.forEach((part, idx) => {
        const isLast = idx === parts.length - 1;
        const currentPath = parts.slice(0, idx + 1).join('/');
        if (!curr.children[part]) {
          curr.children[part] = {
            name: part,
            path: currentPath,
            isDirectory: !isLast || item.isDirectory,
            children: {},
          };
        }
        curr = curr.children[part];
      });
    });

    // 2. Add pending virtual changes (e.g. newly added files not yet on disk)
    (pendingChanges || []).forEach(item => {
      const normalized = (item.path || '').replace(/^[\\\/]+/, '').replace(/\\/g, '/');
      const parts = normalized.split('/');
      let curr = root;
      parts.forEach((part, idx) => {
        const isLast = idx === parts.length - 1;
        const currentPath = parts.slice(0, idx + 1).join('/');
        if (!curr.children[part]) {
          curr.children[part] = {
            name: part,
            path: currentPath,
            isDirectory: !isLast,
            children: {},
          };
        }
        curr = curr.children[part];
      });
    });

    return root;
  }, [tree, pendingChanges]);

  const renderNode = (node, depth = 0) => {
    const childrenKeys = Object.keys(node.children || {}).sort((a, b) => {
      const aIsDir = node.children[a].isDirectory;
      const bIsDir = node.children[b].isDirectory;
      if (aIsDir && !bIsDir) return -1;
      if (!aIsDir && bIsDir) return 1;
      return a.localeCompare(b);
    });

    return (
      <div key={node.path || 'root'} style={{ display: 'flex', flexDirection: 'column' }}>
        {node.path && (
          <div
            onClick={() => node.isDirectory ? toggleFolder(node.path) : onSelectFile(node.path)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '4px 8px',
              paddingLeft: `${depth * 14 + 8}px`,
              cursor: 'pointer',
              borderRadius: 6,
              background: selectedFile === node.path ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
              border: selectedFile === node.path ? '1px solid rgba(99, 102, 241, 0.35)' : '1px solid transparent',
              fontSize: 12.5,
              userSelect: 'none',
              transition: 'background 0.15s ease',
            }}
            className="hover:bg-slate-800/40"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                {node.isDirectory ? (expandedFolders[node.path] ? '📂' : '📁') : '📄'}
              </span>
              <span style={{
                color: selectedFile === node.path ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontWeight: selectedFile === node.path ? 600 : 400,
              }}>
                {node.name}
              </span>
            </div>

            {/* Status indicator badge */}
            {changesMap[node.path] && (
              <StatusBadge operation={changesMap[node.path].operation} status={changesMap[node.path].status} />
            )}
          </div>
        )}

        {/* Children if expanded or root */}
        {(!node.path || expandedFolders[node.path]) && (
          <div>
            {childrenKeys.map(key => renderNode(node.children[key], depth + (node.path ? 1 : 0)))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {Object.keys(fileStructure.children).length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>No files found</div>
      ) : (
        renderNode(fileStructure)
      )}
    </div>
  );
}

function StatusBadge({ operation, status }) {
  const op = (operation || 'modified').toLowerCase();
  const map = {
    added: { letter: 'A', color: 'var(--green)', bg: 'rgba(34, 197, 94, 0.15)' },
    modified: { letter: 'M', color: 'var(--yellow)', bg: 'rgba(245, 158, 11, 0.15)' },
    deleted: { letter: 'D', color: 'var(--red)', bg: 'rgba(239, 68, 68, 0.15)' },
    renamed: { letter: 'R', color: 'var(--blue)', bg: 'rgba(59, 130, 246, 0.15)' },
  };

  const badge = map[op] || map.modified;
  const isApplied = status === 'applied';

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 18,
        height: 18,
        borderRadius: 4,
        fontSize: 10.5,
        fontWeight: 700,
        color: isApplied ? 'var(--text-muted)' : badge.color,
        background: isApplied ? 'rgba(255,255,255,0.05)' : badge.bg,
        border: isApplied ? '1px solid var(--border)' : `1px solid ${badge.color}`,
        marginLeft: 6,
        flexShrink: 0,
      }}
      title={`${op.toUpperCase()}${isApplied ? ' (Applied)' : ' (Pending)'}`}
    >
      {isApplied ? '✓' : badge.letter}
    </span>
  );
}
