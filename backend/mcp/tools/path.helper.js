import path from 'path';

/**
 * Resolves (root, relPath) for fs.service calls.
 * When context.repositoryRoot is provided, resolves filePath relative to that root.
 * Otherwise derives root = dirname(abs) and relPath = basename(abs).
 */
export const resolveToolFsArgs = (filePath, context = {}) => {
  if (context?.repositoryRoot) {
    const root = path.resolve(context.repositoryRoot);
    const abs = path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(root, filePath);
    const rel = path.relative(root, abs);
    return { root, relPath: rel || '.' };
  }
  const abs = path.resolve(filePath);
  return { root: path.dirname(abs), relPath: path.basename(abs) };
};
