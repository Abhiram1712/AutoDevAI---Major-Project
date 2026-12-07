import express from 'express';
import { importRepo, getRepos, getRepoTree, getFileContent, getDirectory, getFileMetadata, searchFiles, getGitStatus, getGitBranches, checkoutGitBranch, getGitDiff, commitGitChanges } from '../controllers/repository.controller.js';
import { protect } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  importRepoSchema,
  getReposSchema,
  repoIdParamsSchema,
  repoFileContentSchema,
  repoDirectorySchema,
  repoSearchSchema,
  repoGitCheckoutSchema,
  repoGitCommitSchema,
} from '../validators/schemas.js';

const router = express.Router();

router.use(protect);

// POST /api/repositories -> Trigger import/clone
router.post('/', validate(importRepoSchema), importRepo);

// GET /api/repositories?projectId=123 -> List repos for a project
router.get('/', validate(getReposSchema), getRepos);

// GET /api/repositories/:id/tree -> List file tree for repository
router.get('/:id/tree', validate(repoIdParamsSchema), getRepoTree);
router.get('/:id/directory', validate(repoDirectorySchema), getDirectory);
router.get('/:id/files/metadata', validate(repoFileContentSchema), getFileMetadata);
router.get('/:id/search', validate(repoSearchSchema), searchFiles);
router.get('/:id/git-status', validate(repoIdParamsSchema), getGitStatus);
router.get('/:id/git-branches', validate(repoIdParamsSchema), getGitBranches);
router.post('/:id/git-checkout', validate(repoGitCheckoutSchema), checkoutGitBranch);
router.get('/:id/git-diff', validate(repoIdParamsSchema), getGitDiff);
router.post('/:id/git-commit', validate(repoGitCommitSchema), commitGitChanges);

// GET /api/repositories/:id/files/content?path=<relPath> -> Read single file
router.get('/:id/files/content', validate(repoFileContentSchema), getFileContent);

export default router;
