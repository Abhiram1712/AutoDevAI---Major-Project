import { simpleGit } from 'simple-git';
import { Octokit } from '@octokit/rest';

/**
 * Validates that the branch is not protected.
 */
const enforceBranchSecurity = (branch) => {
  if (['main', 'master'].includes(branch.toLowerCase())) {
    throw new Error(`[Security] Pushing to protected branch "${branch}" is strictly forbidden.`);
  }
};

/**
 * Initializes a simple-git instance for a given directory.
 */
const getGitInstance = (repoPath) => {
  return simpleGit({
    baseDir: repoPath,
    binary: 'git',
    maxConcurrentProcesses: 6,
  });
};

/**
 * Gets the raw diff for specific files.
 */
export const getDiff = async (repoPath, files = []) => {
  const git = getGitInstance(repoPath);
  
  // Verify it's a git repo first
  const isRepo = await git.checkIsRepo();
  if (!isRepo) {
    throw new Error(`Directory ${repoPath} is not a valid git repository.`);
  }

  // If specific files provided, diff only those. Otherwise diff all tracked/untracked.
  // Add -N to treat untracked files as empty to show additions
  if (files.length > 0) {
    return await git.diff(['-N', ...files]);
  }
  return await git.diff(['-N']);
};

/**
 * Checks out a new branch.
 */
export const createBranch = async (repoPath, branchName) => {
  enforceBranchSecurity(branchName);
  const git = getGitInstance(repoPath);
  
  try {
    await git.checkoutLocalBranch(branchName);
  } catch (err) {
    // If branch already exists, just checkout
    if (err.message.includes('already exists')) {
      await git.checkout(branchName);
    } else {
      throw err;
    }
  }
  return branchName;
};

/**
 * Commits specific files with a message.
 */
export const commitChanges = async (repoPath, files, commitMessage) => {
  const git = getGitInstance(repoPath);
  
  if (!files || files.length === 0) {
    throw new Error('No files provided to commit.');
  }

  await git.add(files);
  const result = await git.commit(commitMessage);
  return result;
};

/**
 * Pushes the current branch to origin.
 */
export const pushChanges = async (repoPath, branchName, token = null) => {
  enforceBranchSecurity(branchName);
  const git = getGitInstance(repoPath);
  
  // Assuming 'origin' is the default remote
  const args = ['--set-upstream'];
  if (token) {
    const auth = Buffer.from(`x-access-token:${token}`).toString('base64');
    await git.push(['-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${auth}`, 'origin', branchName, ...args]);
  } else {
    await git.push('origin', branchName, args);
  }
  return true;
};

/**
 * Creates a Pull Request using GitHub API.
 */
export const createPullRequest = async (owner, repo, head, base, title, body, token = process.env.GITHUB_TOKEN) => {
  enforceBranchSecurity(head); // Cannot push/create PR *from* main

  if (!token) {
    throw new Error('GITHUB_TOKEN environment variable is missing.');
  }

  const octokit = new Octokit({ auth: token });

  const response = await octokit.rest.pulls.create({
    owner,
    repo,
    head,
    base,
    title,
    body,
  });

  return response.data.html_url;
};
