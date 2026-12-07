import express from 'express';
import { protect } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { githubImportSchema } from '../validators/schemas.js';
import {
  initGithubAuth,
  githubAuth,
  githubCallback,
  disconnectGithub,
  getRepositories,
  importRepository,
} from '../controllers/github.controller.js';

const router = express.Router();

// Initiate GitHub OAuth securely using Bearer auth (returns GitHub authorize URL)
router.post('/auth/init', protect, initGithubAuth);

// Cookie-authenticated OAuth initiation (rejects URL query tokens)
router.get('/auth', githubAuth);

// GitHub OAuth callback (validates single-use state record)
router.get('/callback', githubCallback);

// Disconnect GitHub and revoke/remove stored token
router.delete('/disconnect', protect, disconnectGithub);

// Fetch user's GitHub repositories
router.get('/repositories', protect, getRepositories);

// Clone and import a specific repository
router.post('/import', protect, validate(githubImportSchema), importRepository);

export default router;
