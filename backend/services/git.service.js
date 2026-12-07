import { simpleGit } from 'simple-git';
import path from 'path';
import fs from 'fs/promises';

/**
 * Extracts owner and repo name from a GitHub URL.
 * Only permits standard HTTPS or SSH GitHub URLs without embedded credentials.
 */
export const parseGitHubUrl = (url) => {
  if (typeof url !== 'string' || !url.trim()) {
    throw new Error('Repository URL is required');
  }

  const trimmed = url.trim();
  if (trimmed.includes('@') && trimmed.startsWith('http')) {
    throw new Error('Credentials must not be embedded in repository URLs');
  }

  const regex = /^(?:https:\/\/github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;
  const match = trimmed.match(regex);

  if (!match) {
    throw new Error('Invalid GitHub repository URL provided');
  }

  return {
    owner: match[1],
    name: match[2],
  };
};

/**
 * Redacts sensitive tokens or Authorization headers from git error messages.
 */
export const sanitizeGitError = (message, token) => {
  let sanitized = String(message || 'Git operation failed');
  if (token) {
    sanitized = sanitized.split(token).join('[REDACTED]');
    const basicToken = Buffer.from(`x-access-token:${token}`).toString('base64');
    sanitized = sanitized.split(basicToken).join('[REDACTED]');
  }
  sanitized = sanitized.replace(/AUTHORIZATION:\s*basic\s+[A-Za-z0-9+/=]+/gi, 'AUTHORIZATION: basic [REDACTED]');
  return sanitized;
};

/**
 * Builds transient git -c header arguments for authenticated HTTPS cloning
 * without embedding tokens in URLs or persisting them in .git/config.
 */
export const buildGitAuthConfigArgs = (token) => {
  if (!token) return [];
  const basicCreds = Buffer.from(`x-access-token:${token}`).toString('base64');
  return ['-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basicCreds}`];
};

/**
 * Consolidated repository cloning service supporting both public and authenticated repositories.
 * Accepts either ({ url, localPath, token }) or (url, { localPath, token }).
 */
export const cloneRepository = async (urlOrOptions, maybeOptions = {}) => {
  const options =
    typeof urlOrOptions === 'string'
      ? { url: urlOrOptions, ...maybeOptions }
      : urlOrOptions || {};

  const { url, localPath: providedPath, token } = options;
  const { owner, name } = parseGitHubUrl(url);

  const defaultBaseDir = process.env.REPOSITORIES_DIR
    ? path.resolve(process.env.REPOSITORIES_DIR)
    : path.resolve('storage', 'repos');
  const targetPath = providedPath || path.join(defaultBaseDir, `${owner}-${name}-${Date.now()}`);

  await fs.mkdir(path.dirname(targetPath), { recursive: true });

  const git = simpleGit().env('GIT_TERMINAL_PROMPT', '0');

  const authArgs = buildGitAuthConfigArgs(token);

  try {
    console.log(`[Git] Cloning ${owner}/${name} into ${targetPath}...`);
    await git.clone(url, targetPath, authArgs);
    console.log(`[Git] Successfully cloned ${owner}/${name}`);
    return {
      owner,
      name,
      localPath: targetPath,
    };
  } catch (error) {
    const safeMsg = sanitizeGitError(error.message, token);
    console.error(`[Git] Clone Error for ${owner}/${name}:`, safeMsg);
    throw new Error(`Failed to clone repository: ${safeMsg}`);
  }
};

export const getRepositoryStatus = async (repoPath) => {
  const git = simpleGit({ baseDir: repoPath });
  if (!(await git.checkIsRepo())) throw new Error('Directory is not a Git repository');
  const status = await git.status();
  return {
    branch: status.current,
    tracking: status.tracking,
    ahead: status.ahead,
    behind: status.behind,
    staged: status.staged,
    modified: status.modified,
    deleted: status.deleted,
    created: status.created,
    renamed: status.renamed,
    untracked: status.not_added,
    conflicted: status.conflicted,
    isClean: status.isClean(),
  };
};

export const listBranches = async (repoPath) => {
  const git = simpleGit({ baseDir: repoPath });
  if (!(await git.checkIsRepo())) throw new Error('Directory is not a Git repository');
  const result = await git.branch(['-a']);
  return { current: result.current, branches: result.all.map((name) => name.replace(/^remotes\/origin\//, '')) };
};

export const validateBranchName = (branchName) => {
  if (typeof branchName !== 'string' || !branchName.trim()) {
    throw new Error('Branch name is required');
  }
  const clean = branchName.trim();
  if (clean.startsWith('-') || clean.includes('..') || !/^[A-Za-z0-9._/-]+$/.test(clean)) {
    throw new Error('Invalid Git branch name');
  }
  return clean;
};

export const checkoutBranch = async (repoPath, branchName, create = false) => {
  const clean = validateBranchName(branchName);
  const git = simpleGit({ baseDir: repoPath });
  if (!(await git.checkIsRepo())) throw new Error('Directory is not a Git repository');

  if (create) {
    await git.checkoutLocalBranch(clean);
  } else {
    await git.checkout(clean);
  }
  const status = await git.status();
  return { current: status.current, created: Boolean(create) };
};

export const getWorkingTreeDiff = async (repoPath, staged = false) => {
  const git = simpleGit({ baseDir: repoPath });
  if (!(await git.checkIsRepo())) throw new Error('Directory is not a Git repository');
  const args = staged ? ['--cached'] : [];
  const diff = await git.diff(args);
  return {
    staged: Boolean(staged),
    diff: diff.length > 512_000 ? `${diff.slice(0, 512_000)}\n... [diff truncated]` : diff,
    truncated: diff.length > 512_000,
  };
};

export const commitRepositoryChanges = async (repoPath, files, message) => {
  if (!message || !String(message).trim()) {
    throw new Error('Commit message is required');
  }
  const git = simpleGit({ baseDir: repoPath });
  if (!(await git.checkIsRepo())) throw new Error('Directory is not a Git repository');

  const status = await git.status();
  if (['main', 'master'].includes((status.current || '').toLowerCase())) {
    throw new Error(`Direct commits to protected branch "${status.current}" are blocked. Create or switch to a feature branch first.`);
  }

  const targets = Array.isArray(files) && files.length > 0 ? files : ['.'];
  await git.add(targets);
  const result = await git.commit(String(message).trim());
  return {
    branch: status.current,
    commit: result.commit,
    summary: result.summary,
  };
};
