import fs from 'fs/promises';
import path from 'path';

const contains = (root, candidate) => {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
};

/** Resolve a repository-relative path and reject traversal, absolute paths and symlink escapes. */
export const resolveSafePath = async (baseDir, userPath = '.') => {
  if (typeof userPath !== 'string' || userPath.includes('\0')) throw new Error('Invalid repository path');
  if (path.isAbsolute(userPath) || path.win32.isAbsolute(userPath) || /^[a-zA-Z]:/.test(userPath) || userPath.startsWith('\\\\')) {
    throw new Error('Absolute paths are not allowed');
  }
  const root = await fs.realpath(path.resolve(baseDir));
  const resolved = path.resolve(root, userPath);
  if (!contains(root, resolved)) throw new Error('Path outside repository');

  // Resolve the deepest existing ancestor so non-existent write targets remain safe.
  let ancestor = resolved;
  while (true) {
    try {
      const realAncestor = await fs.realpath(ancestor);
      if (!contains(root, realAncestor)) throw new Error('Symlink escapes repository');
      break;
    } catch (error) {
      if (error.message === 'Symlink escapes repository') throw error;
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw new Error('Unable to validate repository path');
      ancestor = parent;
    }
  }
  return resolved;
};

export const resolveRepositoryPath = async (baseDir, candidate) => {
  if (typeof candidate !== 'string' || candidate.includes('\0')) throw new Error('Invalid repository path');
  const root = await fs.realpath(path.resolve(baseDir));
  let relative = candidate;
  if (path.isAbsolute(candidate) || path.win32.isAbsolute(candidate)) {
    const absolute = path.resolve(candidate);
    if (!contains(root, absolute)) throw new Error('Path outside repository');
    relative = path.relative(root, absolute) || '.';
  }
  return resolveSafePath(root, relative);
};

export const isPathInside = (root, candidate) => contains(path.resolve(root), path.resolve(candidate));
