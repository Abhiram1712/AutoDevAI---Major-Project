import Repository from '../models/Repository.js';
import Project from '../models/Project.js';
import { cloneRepository } from './git.service.js';
import { readDirectoryRecursive } from './fs.service.js';
import path from 'path';
import fs from 'fs/promises';
import { getLanguageFromExtension, isBinaryExtension } from '../utils/language.util.js';
import { readFile } from './fs.service.js';
import { getRepositoryStatus, listBranches, checkoutBranch, getWorkingTreeDiff, commitRepositoryChanges } from './git.service.js';
import { resolveRepositoryPath } from './path-security.service.js';

/**
 * Imports a GitHub repository, clones it, and saves the metadata to DB
 */
export const importRepository = async (projectId, userId, url) => {
  // 1. Verify the project exists and belongs to the user
  const project = await Project.findOne({ _id: projectId, user: userId });
  if (!project) {
    throw new Error('Project not found or you do not have permission to modify it');
  }

  // 2. Clone the repository locally
  const { owner, name, localPath } = await cloneRepository(url);

  // 3. Save to database
  const repository = await Repository.create({
    project: projectId,
    name,
    owner,
    url,
    localPath,
    // defaults to branch 'main' per schema
  });

  return repository;
};

/**
 * Fetches repositories associated with a specific project
 */
export const getRepositoriesByProject = async (projectId, userId) => {
  const project = await Project.findOne({ _id: projectId, user: userId });
  if (!project) {
    throw new NotFoundError('Project not found or unauthorized');
  }

  const repositories = await Repository.find({ project: projectId });
  return repositories;
};

/**
 * Returns recursive file tree for a repository
 */
export const getRepositoryFileTree = async (repositoryId, userId) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');

  if (repository.project?.user?.toString() !== userId.toString()) {
    const project = await Project.findOne({ _id: repository.project, user: userId });
    if (!project) throw new ForbiddenError('Unauthorized');
  }

  if (!repository.localPath) {
    return [];
  }

  const files = await readDirectoryRecursive(repository.localPath);

  // readDirectoryRecursive already returns paths relative to repository.localPath
  return files.map(f => ({
    name: f.name,
    path: f.path.replace(/\\/g, '/'),
    isDirectory: f.isDirectory,
    size: f.size,
    extension: f.extension,
  }));
};

export const getRepositoryDirectory = async (repositoryId, userId, directoryPath = '.') => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) {
    throw new ForbiddenError('Unauthorized');
  }
  if (!repository.localPath) return [];
  const target = await resolveRepositoryPath(repository.localPath, directoryPath);
  const entries = await fs.readdir(target, { withFileTypes: true });
  return Promise.all(entries
    .filter(entry => entry.name !== '.git' && entry.name !== 'node_modules')
    .map(async entry => {
      const fullPath = `${target}/${entry.name}`;
      const stat = await fs.stat(fullPath).catch(() => null);
      return {
        name: entry.name,
        path: path.relative(repository.localPath, fullPath).replace(/\\/g, '/'),
        isDirectory: entry.isDirectory(),
        size: stat?.size || 0,
      };
    }));
};

export const getRepositoryFileMetadata = async (repositoryId, userId, filePath) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) {
    throw new ForbiddenError('Unauthorized');
  }
  if (!repository.localPath) throw new NotFoundError('Repository has no local path');
  const target = await resolveRepositoryPath(repository.localPath, filePath);
  const stat = await fs.stat(target);
  if (!stat.isFile()) throw new Error('Path is not a file');
  return {
    path: filePath,
    name: path.basename(filePath),
    extension: path.extname(filePath),
    size: stat.size,
    createdAt: stat.birthtime,
    updatedAt: stat.mtime,
  };
};

export const searchRepositoryFiles = async (repositoryId, userId, query, limit = 100) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new Error('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new Error('Unauthorized');
  if (!repository.localPath) return [];

  const needle = query.trim().toLowerCase();
  const items = await readDirectoryRecursive(repository.localPath);
  const results = [];
  for (const item of items.filter((entry) => !entry.isDirectory)) {
    if (results.length >= limit || isBinaryExtension(item.extension)) continue;
    try {
      const file = await readFile(repository.localPath, item.path);
      if (file.size > 2 * 1024 * 1024) continue;
      const lines = file.content.split(/\r?\n/);
      const matches = [];
      lines.forEach((line, index) => {
        if (line.toLowerCase().includes(needle) && matches.length < 20) {
          matches.push({ line: index + 1, text: line.slice(0, 500) });
        }
      });
      if (matches.length) results.push({ path: item.path.replace(/\\/g, '/'), language: getLanguageFromExtension(file.extension), matches });
    } catch { /* Ignore unreadable files while searching. */ }
  }
  return results;
};

export const getRepositoryGitStatus = async (repositoryId, userId) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new Error('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new Error('Unauthorized');
  return getRepositoryStatus(repository.localPath);
};

export const getRepositoryBranches = async (repositoryId, userId) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new ForbiddenError('Unauthorized');
  if (!repository.localPath) throw new Error('Repository has no local path');
  return listBranches(repository.localPath);
};

export const checkoutRepositoryBranch = async (repositoryId, userId, branchName, create = false) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new ForbiddenError('Unauthorized');
  if (!repository.localPath) throw new Error('Repository has no local path');
  return checkoutBranch(repository.localPath, branchName, create);
};

export const getRepositoryGitDiff = async (repositoryId, userId, staged = false) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new ForbiddenError('Unauthorized');
  if (!repository.localPath) throw new Error('Repository has no local path');
  return getWorkingTreeDiff(repository.localPath, staged);
};

export const commitRepository = async (repositoryId, userId, files, message) => {
  const repository = await Repository.findById(repositoryId).populate('project');
  if (!repository) throw new NotFoundError('Repository not found');
  if (repository.project?.user?.toString() !== userId.toString()) throw new ForbiddenError('Unauthorized');
  if (!repository.localPath) throw new Error('Repository has no local path');
  return commitRepositoryChanges(repository.localPath, files, message);
};
