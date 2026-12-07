import fs from 'fs/promises';
import path from 'path';
import { resolveSafePath, resolveRepositoryPath } from './path-security.service.js';

const safe = (root, target) => {
  if (!root) throw new Error('Repository root is required');
  return resolveRepositoryPath(root, target);
};

export const readFile = async (repositoryRoot, filePath) => {
  const target = await safe(repositoryRoot, filePath);
  const stats = await fs.stat(target);
  if (!stats.isFile()) throw new Error('Path is not a file');
  if (stats.size > 5 * 1024 * 1024) {
    const error = new Error('File exceeds the 5 MB read limit');
    error.code = 'FILE_TOO_LARGE';
    throw error;
  }
  const buffer = await fs.readFile(target);
  const looksBinary = buffer.subarray(0, 8192).includes(0);
  if (looksBinary) {
    const error = new Error('Binary files cannot be displayed as text');
    error.code = 'BINARY_FILE';
    throw error;
  }
  return { path: filePath, name: path.basename(filePath), extension: path.extname(filePath), size: stats.size, createdAt: stats.birthtime, updatedAt: stats.mtime, content: buffer.toString('utf8') };
};

export const writeFile = async (repositoryRoot, filePath, content) => {
  const target = await safe(repositoryRoot, filePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  // Re-check after creating parents to catch symlinked directories.
  const checked = await resolveSafePath(repositoryRoot, path.relative(await fs.realpath(repositoryRoot), target));
  await fs.writeFile(checked, content, 'utf-8');
  const stats = await fs.stat(checked);
  return { path: filePath, name: path.basename(filePath), size: stats.size, updatedAt: stats.mtime, status: 'written' };
};

export const deleteFile = async (repositoryRoot, filePath) => {
  const target = await safe(repositoryRoot, filePath);
  await fs.unlink(target);
  return { path: filePath, status: 'deleted' };
};

export const readDirectoryRecursive = async (repositoryRoot, dirPath = '.') => {
  const root = await fs.realpath(repositoryRoot);
  const target = await safe(root, dirPath);
  const results = [];
  const walk = async (directory) => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory() && ['node_modules', '.git', 'dist', 'build'].includes(entry.name)) continue;
      const fullPath = path.join(directory, entry.name);
      const relPath = path.relative(root, fullPath);
      const checked = await resolveSafePath(root, relPath);
      const stat = await fs.lstat(checked);
      if (stat.isSymbolicLink()) {
        await resolveSafePath(root, relPath); // reject links whose targets leave the repository
      }
      if (entry.isDirectory()) {
        results.push({ path: relPath, name: entry.name, isDirectory: true });
        await walk(checked);
      } else {
        results.push({ path: relPath, name: entry.name, extension: path.extname(entry.name), isDirectory: false });
      }
    }
  };
  await walk(target);
  return results;
};
