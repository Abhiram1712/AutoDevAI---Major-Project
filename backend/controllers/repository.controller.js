import * as repositoryService from '../services/repository.service.js';
import Repository from '../models/Repository.js';
import Project from '../models/Project.js';
import { readFile } from '../services/fs.service.js';
import path from 'path';
import fs from 'fs/promises';

const EXT_LANG_MAP = {
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
  '.jsx': 'javascript', '.ts': 'typescript', '.tsx': 'typescript',
  '.py': 'python', '.java': 'java', '.go': 'go', '.rs': 'rust',
  '.cpp': 'cpp', '.c': 'c', '.cs': 'csharp', '.rb': 'ruby',
  '.php': 'php', '.swift': 'swift', '.kt': 'kotlin',
  '.html': 'html', '.htm': 'html', '.css': 'css', '.scss': 'scss',
  '.json': 'json', '.yaml': 'yaml', '.yml': 'yaml',
  '.md': 'markdown', '.sh': 'shell', '.bash': 'shell',
  '.xml': 'xml', '.sql': 'sql', '.graphql': 'graphql',
  '.env': 'plaintext', '.txt': 'plaintext',
};

const detectLanguage = (filePath) => {
  const ext = path.extname(filePath).toLowerCase();
  return EXT_LANG_MAP[ext] || 'plaintext';
};

export const importRepo = async (req, res, next) => {
  try {
    const { projectId, url } = req.body;
    const repository = await repositoryService.importRepository(projectId, req.user._id, url);

    res.status(201).json({
      message: 'Repository imported and cloned successfully',
      repository,
    });
  } catch (error) {
    next(error);
  }
};

export const getRepos = async (req, res, next) => {
  try {
    const { projectId } = req.query;
    const repositories = await repositoryService.getRepositoriesByProject(projectId, req.user._id);
    res.status(200).json(repositories);
  } catch (error) {
    next(error);
  }
};

export const getRepoTree = async (req, res, next) => {
  try {
    const { id } = req.params;
    const tree = await repositoryService.getRepositoryFileTree(id, req.user._id);
    res.status(200).json(tree);
  } catch (error) {
    next(error);
  }
};

export const getFileContent = async (req, res) => {
  try {
    const { id } = req.params;
    const { path: relPath } = req.query;

    if (!relPath) return res.status(400).json({ message: 'path query parameter is required' });
    if (path.isAbsolute(relPath) || relPath.includes('..')) {
      return res.status(400).json({ message: 'Invalid file path' });
    }

    const repository = await Repository.findById(id).populate('project');
    if (!repository) return res.status(404).json({ message: 'Repository not found' });

    const project = await Project.findOne({ _id: repository.project._id ?? repository.project, user: req.user._id });
    if (!project) return res.status(403).json({ message: 'Unauthorized' });

    if (!repository.localPath) return res.status(400).json({ message: 'Repository has no local path' });

    const repoRoot = path.resolve(repository.localPath);
    const filePath = path.resolve(repoRoot, relPath);
    if (!filePath.startsWith(repoRoot + path.sep) && filePath !== repoRoot) {
      return res.status(400).json({ message: 'Path escapes repository root' });
    }

    console.log(`[FILE VIEW] path: ${relPath} | resolved: ${filePath}`);

    try { await fs.access(filePath); } catch {
      return res.status(404).json({ message: `File not found: ${relPath}` });
    }

    const fileData = await readFile(repoRoot, relPath);
    console.log(`[FILE VIEW] exists: true | size: ${fileData.size} | contentLength: ${fileData.content.length}`);

    return res.status(200).json({
      path: relPath,
      content: fileData.content,
      language: detectLanguage(relPath),
      size: fileData.size,
    });
  } catch (error) {
    console.error('[FILE VIEW] Error:', error.message);
    const status = error.code === 'FILE_TOO_LARGE' ? 413
      : error.code === 'BINARY_FILE' ? 415
      : error.code === 'ENOENT' ? 404
      : 500;
    res.status(status).json({ message: error.message, code: error.code || 'FILE_READ_ERROR' });
  }
};

export const searchFiles = async (req, res) => {
  try {
    const results = await repositoryService.searchRepositoryFiles(
      req.params.id,
      req.user._id,
      req.query.q,
      Number(req.query.limit) || 100
    );
    res.json({ query: req.query.q, results });
  } catch (error) {
    res.status(error.message === 'Unauthorized' ? 403 : 400).json({ message: error.message });
  }
};

export const getDirectory = async (req, res, next) => {
  try {
    const directoryPath = req.query.path || '.';
    res.json(await repositoryService.getRepositoryDirectory(
      req.params.id,
      req.user._id,
      directoryPath
    ));
  } catch (error) {
    next(error);
  }
};

export const getFileMetadata = async (req, res, next) => {
  try {
    res.json(await repositoryService.getRepositoryFileMetadata(
      req.params.id,
      req.user._id,
      req.query.path
    ));
  } catch (error) {
    next(error);
  }
};

export const getGitStatus = async (req, res) => {
  try {
    res.json(await repositoryService.getRepositoryGitStatus(req.params.id, req.user._id));
  } catch (error) {
    res.status(error.message === 'Unauthorized' ? 403 : 400).json({ message: error.message });
  }
};

export const getGitBranches = async (req, res, next) => {
  try {
    res.json(await repositoryService.getRepositoryBranches(req.params.id, req.user._id));
  } catch (error) {
    next(error);
  }
};

export const checkoutGitBranch = async (req, res, next) => {
  try {
    const { branch, create = false } = req.body;
    res.json(await repositoryService.checkoutRepositoryBranch(req.params.id, req.user._id, branch, create));
  } catch (error) {
    next(error);
  }
};

export const getGitDiff = async (req, res, next) => {
  try {
    const staged = req.query.staged === 'true';
    res.json(await repositoryService.getRepositoryGitDiff(req.params.id, req.user._id, staged));
  } catch (error) {
    next(error);
  }
};

export const commitGitChanges = async (req, res, next) => {
  try {
    const { files, message } = req.body;
    res.status(201).json(await repositoryService.commitRepository(req.params.id, req.user._id, files, message));
  } catch (error) {
    next(error);
  }
};
