import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Repository from '../models/Repository.js';
import OAuthState from '../models/OAuthState.js';
import { cloneRepository } from '../services/git.service.js';
import { encryptToken, decryptToken } from '../utils/crypto.js';
import { verifyRefreshToken } from '../utils/jwt.js';

const buildGithubAuthorizeUrl = (state, login = '') => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${process.env.API_URL || 'http://localhost:5000'}/api/github/callback`,
    scope: 'repo user',
    state,
    prompt: 'select_account',
    // GitHub honors this as the account hint when multiple accounts are used.
    // The user can also use GitHub's “Sign out” / private window if a session
    // is already active in the browser.
    allow_signup: 'false',
  });
  if (login) params.set('login', login.trim());
  return `https://github.com/login/oauth/authorize?${params.toString()}`;
};

const createOAuthState = async (userId) => {
  const state = crypto.randomBytes(32).toString('hex');
  await OAuthState.create({
    state,
    userId,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  });
  return state;
};

// @desc    Initiate GitHub OAuth securely (returns GitHub authorize URL)
// @route   POST /api/github/auth/init
// @access  Private
export const initGithubAuth = async (req, res) => {
  try {
    if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) {
      return res.status(503).json({ message: 'GitHub OAuth is not configured on the server' });
    }
    const state = await createOAuthState(req.user._id);
    const authUrl = buildGithubAuthorizeUrl(state, req.body?.githubUsername);
    res.json({ authUrl });
  } catch (error) {
    console.error('GitHub Auth Init Error:', error.message);
    res.status(500).json({ message: 'Failed to initiate GitHub authentication' });
  }
};

// @desc    Initiate GitHub OAuth via HTTP-only session cookie (never URL token)
// @route   GET /api/github/auth
// @access  Cookie-authenticated
export const githubAuth = async (req, res) => {
  try {
    if (req.query.token) {
      return res.status(400).json({
        message: 'Passing JWT via URL query parameter is disabled. Use POST /api/github/auth/init.',
      });
    }

    const refreshToken = req.cookies?.jwt_refresh;
    if (!refreshToken) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      return res.status(401).json({ message: 'Invalid or expired session. Please log in again.' });
    }

    const state = await createOAuthState(decoded.id);
    return res.redirect(buildGithubAuthorizeUrl(state));
  } catch (error) {
    console.error('GitHub Auth Error:', error.message);
    res.status(500).json({ message: 'Failed to initiate GitHub authentication' });
  }
};

// @desc    GitHub OAuth Callback
// @route   GET /api/github/callback
// @access  Public (single-use state validated)
export const githubCallback = async (req, res) => {
  const { code, state } = req.query;
  const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';

  if (!code || !state) {
    return res.redirect(`${clientUrl}/github-import?error=MissingCodeOrState`);
  }

  try {
    // Atomically consume single-use OAuth state
    const oauthState = await OAuthState.findOneAndDelete({ state: String(state) });
    if (!oauthState || oauthState.expiresAt < new Date()) {
      return res.redirect(`${clientUrl}/github-import?error=InvalidOrExpiredState`);
    }

    const userId = oauthState.userId;

    // Exchange code for token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = await tokenResponse.json();
    if (tokenData.error || !tokenData.access_token) {
      console.error('GitHub Token Error:', tokenData.error_description || tokenData.error);
      return res.redirect(`${clientUrl}/github-import?error=TokenExchangeFailed`);
    }

    const accessToken = tokenData.access_token;

    // Fetch user profile from GitHub
    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (!userResponse.ok) {
      return res.redirect(`${clientUrl}/github-import?error=GitHubProfileFailed`);
    }
    const githubUser = await userResponse.json();

    // Encrypt token at rest before storing in MongoDB
    await User.findByIdAndUpdate(userId, {
      githubId: String(githubUser.id),
      githubUsername: githubUser.login,
      githubAccessToken: encryptToken(accessToken),
    });

    res.redirect(`${clientUrl}/github-import?success=true`);
  } catch (error) {
    console.error('GitHub Callback Error:', error.message);
    res.redirect(`${clientUrl}/github-import?error=AuthenticationFailed`);
  }
};

// @desc    Disconnect GitHub account and revoke/delete stored token
// @route   DELETE /api/github/disconnect
// @access  Private
export const disconnectGithub = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+githubAccessToken');
    if (user?.githubAccessToken && process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
      try {
        const token = decryptToken(user.githubAccessToken);
        const basicAuth = Buffer.from(
          `${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`
        ).toString('base64');

        await fetch(
          `https://api.github.com/applications/${process.env.GITHUB_CLIENT_ID}/token`,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Basic ${basicAuth}`,
              Accept: 'application/vnd.github+json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ access_token: token }),
          }
        );
      } catch (revokeErr) {
        console.warn('GitHub token revocation warning:', revokeErr.message);
      }
    }

    await User.findByIdAndUpdate(req.user._id, {
      $unset: { githubAccessToken: 1, githubId: 1, githubUsername: 1 },
    });

    res.json({ message: 'GitHub account disconnected' });
  } catch (error) {
    console.error('GitHub Disconnect Error:', error.message);
    res.status(500).json({ message: 'Failed to disconnect GitHub account' });
  }
};

// @desc    Get User's Repositories
// @route   GET /api/github/repositories
// @access  Private
export const getRepositories = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('+githubAccessToken');
    if (!user?.githubAccessToken) {
      return res.status(401).json({ message: 'GitHub account not connected' });
    }

    const token = decryptToken(user.githubAccessToken);
    const response = await fetch('https://api.github.com/user/repos?sort=updated&per_page=100', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        await User.findByIdAndUpdate(req.user._id, { $unset: { githubAccessToken: 1 } });
        return res.status(401).json({ message: 'GitHub authentication expired' });
      }
      throw new Error('Failed to fetch repositories from GitHub');
    }

    const repos = await response.json();

    const formattedRepos = repos.map((repo) => ({
      id: repo.id,
      name: repo.name,
      owner: repo.owner.login,
      description: repo.description,
      url: repo.html_url,
      clone_url: repo.clone_url,
      private: repo.private,
    }));

    res.json(formattedRepos);
  } catch (error) {
    console.error('Fetch Repositories Error:', error.message);
    res.status(500).json({ message: 'Server Error' });
  }
};

// @desc    Import a repository
// @route   POST /api/github/import
// @access  Private
export const importRepository = async (req, res) => {
  const { name, owner, url, clone_url, projectId, projectName } = req.body;

  if (!name || !owner || !clone_url) {
    return res.status(400).json({ message: 'Missing required repository fields' });
  }

  let targetProjectId = projectId;
  let createdProject = false;
  try {
    const user = await User.findById(req.user._id).select('+githubAccessToken');
    if (!user?.githubAccessToken) {
      return res.status(401).json({ message: 'GitHub account not connected' });
    }

    const token = decryptToken(user.githubAccessToken);
    if (!targetProjectId) {
      if (!projectName || !String(projectName).trim()) {
        return res.status(400).json({ message: 'A project name is required for GitHub imports' });
      }
      const project = await Project.create({
        user: req.user._id,
        name: String(projectName).trim(),
        description: `Imported from ${owner}/${name}`,
        githubUrl: url,
      });
      targetProjectId = project._id;
      createdProject = true;
    } else {
      const project = await Project.findOne({ _id: targetProjectId, user: req.user._id });
      if (!project) {
        return res.status(404).json({ message: 'Project not found' });
      }
    }

    const baseDir = path.resolve(process.env.REPOSITORIES_DIR || path.join(process.cwd(), '../repositories'));
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }

    const localPath = path.join(baseDir, `${owner}-${name}-${Date.now()}`);

    console.log(`Cloning ${owner}/${name} into ${localPath}...`);
    await cloneRepository({ url: clone_url, localPath, token });

    const repository = await Repository.create({
      project: targetProjectId,
      name,
      owner,
      url,
      localPath,
    });

    res.status(201).json({
      message: 'Repository imported successfully',
      repository,
      project: await Project.findById(targetProjectId).lean(),
    });
  } catch (error) {
    if (createdProject && targetProjectId) {
      await Project.findOneAndDelete({ _id: targetProjectId, user: req.user._id }).catch(() => {});
    }
    console.error('Import Repository Error:', error.message);
    res.status(500).json({ message: error.message || 'Server Error during import' });
  }
};
