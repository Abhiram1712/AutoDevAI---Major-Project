import express from 'express';
import { protect } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  startWorkflowSchema,
  threadIdParamsSchema,
  approveWorkflowSchema,
  executionParamsSchema,
  changeItemParamsSchema,
  executionHistoryParamsSchema,
} from '../validators/schemas.js';
import {
  startWorkflow,
  approveChanges,
  getWorkflowStatus,
  getExecutionChanges,
  getExecutionChangeItem,
  approveFileChange,
  rejectFileChange,
  approveAllChanges,
  rejectAllChanges,
  getExecutionHistory,
  getExecutionHistoryItem,
  cancelWorkflowRun,
} from '../controllers/workspace.controller.js';

const router = express.Router();
router.use(protect);

// POST /api/workspace/run  — start a new workflow
router.post('/run', validate(startWorkflowSchema), startWorkflow);
router.get('/history', getExecutionHistory);
router.get('/history/:executionId', validate(executionHistoryParamsSchema), getExecutionHistoryItem);
router.post('/:threadId/cancel', validate(threadIdParamsSchema), cancelWorkflowRun);

// GET  /api/workspace/:threadId — poll current workflow state
router.get('/:threadId', validate(threadIdParamsSchema), getWorkflowStatus);

// POST /api/workspace/:threadId/approve — approve / reject / modify workflow pause
router.post('/:threadId/approve', validate(approveWorkflowSchema), approveChanges);

// Changes Panel API: /api/workspace/projects/:projectId/executions/:executionId/changes
router.get('/projects/:projectId/executions/:executionId/changes', validate(executionParamsSchema), getExecutionChanges);
router.get('/projects/:projectId/executions/:executionId/changes/:changeId', validate(changeItemParamsSchema), getExecutionChangeItem);
router.post('/projects/:projectId/executions/:executionId/changes/:changeId/approve', validate(changeItemParamsSchema), approveFileChange);
router.post('/projects/:projectId/executions/:executionId/changes/:changeId/reject', validate(changeItemParamsSchema), rejectFileChange);
router.post('/projects/:projectId/executions/:executionId/changes/approve-all', validate(executionParamsSchema), approveAllChanges);
router.post('/projects/:projectId/executions/:executionId/changes/reject-all', validate(executionParamsSchema), rejectAllChanges);

export default router;
