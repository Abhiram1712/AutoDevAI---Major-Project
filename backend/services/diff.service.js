import * as Diff from 'diff';
import path from 'path';
import { hashContent } from '../utils/file-hash.js';

/**
 * Detect programming language from file extension
 */
export const detectLanguage = (filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  const langMap = {
    '.js': 'javascript',
    '.jsx': 'javascript',
    '.mjs': 'javascript',
    '.cjs': 'javascript',
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.json': 'json',
    '.html': 'html',
    '.htm': 'html',
    '.css': 'css',
    '.scss': 'scss',
    '.less': 'less',
    '.md': 'markdown',
    '.py': 'python',
    '.java': 'java',
    '.c': 'c',
    '.cpp': 'cpp',
    '.h': 'c',
    '.hpp': 'cpp',
    '.cs': 'csharp',
    '.go': 'go',
    '.rs': 'rust',
    '.rb': 'ruby',
    '.php': 'php',
    '.sh': 'shell',
    '.bash': 'shell',
    '.yaml': 'yaml',
    '.yml': 'yaml',
    '.sql': 'sql',
    '.xml': 'xml',
    '.dockerfile': 'dockerfile',
  };

  if (path.basename(filePath).toLowerCase() === 'dockerfile') return 'dockerfile';
  return langMap[ext] || 'plaintext';
};

/**
 * Generates unified diff string between oldContent and newContent
 */
export const createUnifiedPatchString = (filePath, oldContent = '', newContent = '') => {
  const normalizedOld = (oldContent || '').replace(/\r\n/g, '\n');
  const normalizedNew = (newContent || '').replace(/\r\n/g, '\n');
  
  return Diff.createPatch(filePath, normalizedOld, normalizedNew, 'a/' + filePath, 'b/' + filePath, {
    context: 3,
  });
};

/**
 * Calculates line additions and deletions count
 */
export const calculateLineStats = (oldContent = '', newContent = '') => {
  const normalizedOld = (oldContent || '').replace(/\r\n/g, '\n');
  const normalizedNew = (newContent || '').replace(/\r\n/g, '\n');

  const changes = Diff.diffLines(normalizedOld, normalizedNew);
  let additions = 0;
  let deletions = 0;

  for (const part of changes) {
    if (part.added) {
      additions += part.count || 0;
    } else if (part.removed) {
      deletions += part.count || 0;
    }
  }

  return { additions, deletions };
};

/**
 * Creates a fully structured change object with unified diff, stats, language and operation
 */
export const buildStructuredChange = ({
  path: filePath,
  operation = 'modified',
  oldContent = '',
  newContent = '',
  whatChanged = '',
  why = '',
}) => {
  const stats = calculateLineStats(oldContent, newContent);
  const diff = createUnifiedPatchString(filePath, oldContent, newContent);
  const language = detectLanguage(filePath);

  return {
    path: filePath,
    operation,
    oldContent: oldContent || '',
    newContent: newContent || '',
    diff,
    language,
    status: 'pending',
    originalHash: operation === 'added' ? null : hashContent(oldContent || ''),
    additions: stats.additions,
    deletions: stats.deletions,
    explanation: {
      whatChanged: whatChanged || '',
      why: why || '',
    },
  };
};
