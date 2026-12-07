import { randomUUID } from 'crypto';
import { HumanMessage } from '@langchain/core/messages';
import { runWorkflowLive, getWorkflowApp, cancelWorkflow } from '../workflows/runner.js';
import Project from '../models/Project.js';
import Repository from '../models/Repository.js';
import Change from '../models/Change.js';
import WorkflowThread from '../models/WorkflowThread.js';
import { executeTool } from '../mcp/tool.executor.js';
import { liveExecutionEvents, getIO } from '../socket.js';
import path from 'path';
import { hashFile } from '../utils/file-hash.js';
import { canApplyChange, changeStatusError } from '../utils/change-policy.js';
import Execution from '../models/Execution.js';
import AgentExecution from '../models/AgentExecution.js';
import ToolExecution from '../models/ToolExecution.js';
import LLMUsage from '../models/LLMUsage.js';

const assertChangeIsFresh = async (item, targetPath) => {
  const hasSnapshot = item.originalHash !== undefined &&
    (item.originalHash !== null || item.operation === 'added');
  if (!hasSnapshot) {
    const error = new Error('Change has no original file snapshot and must be regenerated');
    error.code = 'STALE_CHANGE';
    throw error;
  }

  const actualHash = await hashFile(targetPath);
  const expectedHash = item.operation === 'added' ? null : item.originalHash;
  if (actualHash !== expectedHash) {
    const error = new Error(`File changed since this proposal was generated: ${item.path}`);
    error.code = 'STALE_CHANGE';
    throw error;
  }
};

const markStale = async (changeSet, item, message) => {
  item.status = 'stale';
  item.error = message;
  changeSet.status = 'stale';
  await changeSet.save();
};

const rollbackAppliedChanges = async (items, repoBasePath) => {
  const rollbackResults = [];
  for (const item of [...items].reverse()) {
    const relPath = item.path.replace(/^[\\\/]+/, '');
    const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;
    try {
      let result;
      if (item.operation === 'added') {
        result = await executeTool('delete_file', { filePath: targetPath }, { approved: true });
      } else {
        result = await executeTool('write_file', { filePath: targetPath, content: item.oldContent || '' }, { approved: true });
      }
      if (!result.success) throw new Error(result.error || 'Rollback operation failed');
      item.status = 'pending';
      item.appliedAt = undefined;
      item.error = 'Rolled back after another change failed';
      rollbackResults.push({ path: item.path, success: true });
    } catch (error) {
      item.status = 'failed';
      item.error = `Rollback failed: ${error.message}`;
      rollbackResults.push({ path: item.path, success: false, error: error.message });
    }
  }
  return rollbackResults;
};

/**
 * Verifies that a workflow thread exists and belongs to the requesting user.
 */
const assertThreadOwnership = async (threadId, userId) => {
  const thread = await WorkflowThread.findOne({ threadId }).lean();
  if (!thread) {
    return { ok: false, status: 404, message: 'Thread not found' };
  }
  if (thread.userId.toString() !== userId.toString()) {
    return { ok: false, status: 403, message: 'Forbidden: you do not have access to this thread' };
  }
  return { ok: true, thread };
};

/**
 * POST /api/workspace/run
 * Starts the LangGraph workflow for a user prompt.
 */
export const startWorkflow = async (req, res) => {
  const { projectId, repositoryId, prompt, threadId: clientThreadId } = req.body;

  if (!projectId || !prompt) {
    return res.status(400).json({ message: 'projectId and prompt are required' });
  }

  // Validate project ownership
  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  let repository = null;
  if (repositoryId) {
    repository = await Repository.findOne({ _id: repositoryId, project: projectId });
    if (!repository) return res.status(404).json({ message: 'Repository not found' });
  }

  // Use client-supplied threadId for conversation continuity, or generate new one
  const threadId = clientThreadId || randomUUID();

  if (clientThreadId) {
    const existing = await WorkflowThread.findOne({ threadId: clientThreadId }).lean();
    if (existing) {
      if (existing.userId.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Forbidden: thread belongs to another user' });
      }
      if (existing.projectId.toString() !== projectId.toString()) {
        return res.status(403).json({ message: 'Forbidden: thread belongs to a different project' });
      }
      await WorkflowThread.updateOne(
        { threadId },
        { $set: { status: 'running', currentStep: 'Starting', executionId: threadId } }
      );
    } else {
      await WorkflowThread.create({
        threadId,
        userId: req.user._id,
        projectId,
        repositoryId: repositoryId || null,
        executionId: threadId,
        status: 'running',
        currentStep: 'Starting',
      });
    }
  } else {
    await WorkflowThread.create({
      threadId,
      userId: req.user._id,
      projectId,
      repositoryId: repositoryId || null,
      executionId: threadId,
      status: 'running',
      currentStep: 'Starting',
    });
  }

  await Execution.findOneAndUpdate(
    { executionId: threadId },
    {
      executionId: threadId,
      userId: req.user._id,
      projectId,
      repositoryId: repositoryId || null,
      prompt,
      status: 'queued',
      currentStep: 'Starting',
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const initialState = {
    messages: [new HumanMessage(prompt)],
    projectId,
    repositoryId: repositoryId || null,
    userId: req.user._id.toString(),
    deliveryMode: 'workspace',
    threadId,
    repositoryPath: repository?.localPath || null,
    currentStep: 'Starting',
  };

  // Acknowledge immediately — execution streams via Socket.IO
  res.status(202).json({ threadId, message: 'Workflow started' });

  // Run asynchronously; the runner emits socket events
  runWorkflowLive(threadId, initialState).catch(err => {
    console.error('[Workspace] runWorkflowLive error:', err);
    const io = getIO();
    if (io) {
      io.to(threadId).emit('workflow_error', { message: err.message });
    }
  });
};

/**
 * GET /api/workspace/:threadId
 * Returns the persisted workflow state from the checkpointer.
 */
export const getWorkflowStatus = async (req, res) => {
  const { threadId } = req.params;
  try {
    const authCheck = await assertThreadOwnership(threadId, req.user._id);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ message: authCheck.message });
    }

    const workflowApp = getWorkflowApp();
    const config = { configurable: { thread_id: threadId } };
    const state = await workflowApp.getState(config);
    if (!state || !state.values) {
      return res.status(404).json({ message: 'Thread state not found' });
    }
    res.json({
      threadId,
      projectId: authCheck.thread.projectId,
      status: authCheck.thread.status,
      currentStep: state.values.currentStep,
      pendingApproval: state.values.pendingApproval,
      pendingGitApproval: state.values.pendingGitApproval,
      developerOutput: state.values.developerOutput,
      reviewOutput: state.values.reviewOutput,
      securityOutput: state.values.securityOutput,
      testerOutput: state.values.testerOutput,
      documentationOutput: state.values.documentationOutput,
      plan: state.values.plan,
      retryCount: state.values.retryCount,
    });
  } catch (err) {
    console.error('[Workspace] getState error:', err);
    res.status(500).json({ message: 'Failed to retrieve workflow state' });
  }
};

/**
 * POST /api/workspace/:threadId/approve
 * Injects approval decision into the paused workflow and resumes it.
 */
export const approveChanges = async (req, res) => {
  const { threadId } = req.params;
  const { decision, feedback, deliveryMode = 'workspace' } = req.body;

  if (!['approved', 'rejected', 'modified'].includes(decision)) {
    return res.status(400).json({ message: 'decision must be approved, rejected, or modified' });
  }

  try {
    const authCheck = await assertThreadOwnership(threadId, req.user._id);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ message: authCheck.message });
    }

    const workflowApp = getWorkflowApp();
    const config = { configurable: { thread_id: threadId } };

    // Update the state with the human decision
    await workflowApp.updateState(config, {
      approvalDecision: decision,
      approvalFeedback: feedback || null,
      deliveryMode,
    });

    res.json({ message: `Decision '${decision}' recorded. Resuming workflow.` });

    // Resume the workflow
    runWorkflowLive(threadId, null).catch(err => {
      console.error('[Workspace] Resume error:', err);
    });
  } catch (err) {
    console.error('[Workspace] approveChanges error:', err);
    res.status(500).json({ message: 'Failed to submit approval' });
  }
};

export const cancelWorkflowRun = async (req, res) => {
  const { threadId } = req.params;
  const authCheck = await assertThreadOwnership(threadId, req.user._id);
  if (!authCheck.ok) return res.status(authCheck.status).json({ message: authCheck.message });

  if (['completed', 'failed', 'cancelled'].includes(authCheck.thread.status)) {
    return res.status(409).json({ message: `Workflow is already ${authCheck.thread.status}` });
  }

  cancelWorkflow(threadId);
  await WorkflowThread.updateOne({ threadId }, { $set: { status: 'cancelled', currentStep: 'Cancellation requested' } });
  await Execution.updateOne(
    { executionId: threadId },
    { $set: { status: 'cancelled', currentStep: 'Cancellation requested' }, $push: { events: { type: 'cancellation_requested', message: 'Cancellation requested by user', timestamp: new Date() } } }
  );
  res.json({ message: 'Workflow cancellation requested', threadId });
};

/**
 * GET /projects/:projectId/executions/:executionId/changes
 * Returns all structured changes for an execution.
 */
export const getExecutionChanges = async (req, res) => {
  const { projectId, executionId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) {
    return res.json({ executionId, changes: [], summary: 'No changes found' });
  }

  res.json(changeSet);
};

export const getExecutionHistory = async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const skip = Math.max(Number(req.query.skip) || 0, 0);
  const filter = { userId: req.user._id };
  if (req.query.projectId) filter.projectId = req.query.projectId;
  if (req.query.status) filter.status = req.query.status;

  const [executions, total] = await Promise.all([
    Execution.find(filter)
      .select('-events -prompt')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Execution.countDocuments(filter),
  ]);

  res.json({ executions, total, limit, skip });
};

export const getExecutionHistoryItem = async (req, res) => {
  const execution = await Execution.findOne({ executionId: req.params.executionId, userId: req.user._id }).lean();
  if (!execution) return res.status(404).json({ message: 'Execution not found' });
  const [agents, tools, llmUsage] = await Promise.all([
    AgentExecution.find({ executionId: execution.executionId }).sort({ createdAt: 1 }).lean(),
    ToolExecution.find({ executionId: execution.executionId }).sort({ createdAt: 1 }).lean(),
    LLMUsage.find({ executionId: execution.executionId }).sort({ createdAt: 1 }).lean(),
  ]);
  res.json({ ...execution, agents, tools, llmUsage });
};

/**
 * GET /projects/:projectId/executions/:executionId/changes/:changeId
 * Returns a single file change detail.
 */
export const getExecutionChangeItem = async (req, res) => {
  const { projectId, executionId, changeId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) return res.status(404).json({ message: 'Change set not found' });

  const item = changeSet.changes.id(changeId);
  if (!item) return res.status(404).json({ message: 'Change item not found' });

  res.json(item);
};

/**
 * POST /projects/:projectId/executions/:executionId/changes/:changeId/approve
 * Approves and applies a single file change via MCP tools.
 */
export const approveFileChange = async (req, res) => {
  const { projectId, executionId, changeId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) return res.status(404).json({ message: 'Change set not found' });

  const item = changeSet.changes.id(changeId);
  if (!item) return res.status(404).json({ message: 'Change item not found' });

  if (!canApplyChange(item.status)) {
    return res.status(409).json({ code: 'INVALID_CHANGE_STATUS', message: changeStatusError(item.status) });
  }

  // Find repository to determine local path
  let repoBasePath = '';
  if (changeSet.repositoryId) {
    const repo = await Repository.findById(changeSet.repositoryId);
    if (repo?.localPath) repoBasePath = repo.localPath;
  }

  const relPath = item.path.replace(/^[\\\/]+/, '');
  const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;

  try {
    await assertChangeIsFresh(item, targetPath);
    item.status = 'applying';
    await changeSet.save();

    if (item.operation === 'deleted') {
      const result = await executeTool('delete_file', { filePath: targetPath }, { approved: true });
      if (!result.success) throw new Error(result.error || 'Failed to delete file');
    } else if (item.operation === 'added') {
      const result = await executeTool('create_file', { filePath: targetPath, content: item.newContent }, { approved: true });
      if (!result.success && result.error?.includes('already exists')) {
        const overwrite = await executeTool('write_file', { filePath: targetPath, content: item.newContent }, { approved: true });
        if (!overwrite.success) throw new Error(overwrite.error || 'Failed to write file');
      } else if (!result.success) {
        throw new Error(result.error || 'Failed to create file');
      }
    } else {
      // modified or renamed
      const result = await executeTool('write_file', { filePath: targetPath, content: item.newContent }, { approved: true });
      if (!result.success) throw new Error(result.error || 'Failed to write file');
    }

    item.status = 'applied';
    item.appliedAt = new Date();
    await changeSet.save();

    // Check if all items are applied
    const allApplied = changeSet.changes.every(c => c.status === 'applied');
    if (allApplied) {
      changeSet.status = 'applied';
      await changeSet.save();
    }

    res.json({ message: `File change applied successfully for ${item.path}`, change: item });
  } catch (err) {
    if (err.code === 'STALE_CHANGE') {
      await markStale(changeSet, item, err.message);
      return res.status(409).json({ code: 'STALE_CHANGE', message: err.message, change: item });
    }
    item.status = 'failed';
    item.error = err.message;
    await changeSet.save();
    res.status(500).json({ message: `MCP failure applying change: ${err.message}` });
  }
};

/**
 * POST /projects/:projectId/executions/:executionId/changes/:changeId/reject
 * Rejects a single file change without modifying disk.
 */
export const rejectFileChange = async (req, res) => {
  const { projectId, executionId, changeId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) return res.status(404).json({ message: 'Change set not found' });

  const item = changeSet.changes.id(changeId);
  if (!item) return res.status(404).json({ message: 'Change item not found' });

  if (item.status !== 'pending') {
    return res.status(409).json({
      code: 'INVALID_CHANGE_STATUS',
      message: `Only pending changes can be rejected; current status is '${item.status}'`,
    });
  }

  item.status = 'rejected';
  item.rejectedAt = new Date();
  await changeSet.save();

  res.json({ message: `Change rejected for ${item.path}`, change: item });
};

/**
 * POST /projects/:projectId/executions/:executionId/changes/approve-all
 * Approves and applies all pending changes in the execution.
 */
export const approveAllChanges = async (req, res) => {
  const { projectId, executionId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) return res.status(404).json({ message: 'Change set not found' });

  let repoBasePath = '';
  if (changeSet.repositoryId) {
    const repo = await Repository.findById(changeSet.repositoryId);
    if (repo?.localPath) repoBasePath = repo.localPath;
  }

  const results = [];
  const appliedItems = [];
  for (const item of changeSet.changes) {
    if (!canApplyChange(item.status)) {
      results.push({ path: item.path, success: false, skipped: true, status: item.status, error: changeStatusError(item.status) });
      continue;
    }

    const relPath = item.path.replace(/^[\\\/]+/, '');
    const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;

    try {
      await assertChangeIsFresh(item, targetPath);
      item.status = 'applying';

      if (item.operation === 'deleted') {
        const result = await executeTool('delete_file', { filePath: targetPath }, { approved: true });
        if (!result.success) throw new Error(result.error || 'Delete failed');
      } else if (item.operation === 'added') {
        const result = await executeTool('create_file', { filePath: targetPath, content: item.newContent }, { approved: true });
        if (!result.success && result.error?.includes('already exists')) {
          const overwrite = await executeTool('write_file', { filePath: targetPath, content: item.newContent }, { approved: true });
          if (!overwrite.success) throw new Error(overwrite.error || 'Overwrite failed');
        } else if (!result.success) {
          throw new Error(result.error || 'Create failed');
        }
      } else {
        const result = await executeTool('write_file', { filePath: targetPath, content: item.newContent }, { approved: true });
        if (!result.success) throw new Error(result.error || 'Write failed');
      }

      item.status = 'applied';
      item.appliedAt = new Date();
      appliedItems.push(item);
      results.push({ path: item.path, success: true });
    } catch (err) {
      if (err.code === 'STALE_CHANGE') {
        await markStale(changeSet, item, err.message);
        results.push({ path: item.path, success: false, stale: true, error: err.message });
        continue;
      }
      item.status = 'failed';
      item.error = err.message;
      results.push({ path: item.path, success: false, error: err.message });
    }
  }

  const failedResults = results.filter((result) => result.success === false && !result.skipped);
  let rollbackResults = [];
  if (failedResults.length > 0 && appliedItems.length > 0) {
    rollbackResults = await rollbackAppliedChanges(appliedItems, repoBasePath);
  }

  if (failedResults.length > 0) {
    changeSet.status = rollbackResults.every((result) => result.success) ? 'failed' : 'failed';
  } else if (changeSet.changes.some(c => c.status === 'stale')) {
    changeSet.status = 'stale';
  } else {
    changeSet.status = changeSet.changes.every(c => c.status === 'applied') ? 'applied' : 'partially_approved';
  }
  await changeSet.save();

  // Resume the workflow only when every eligible change was applied successfully.
  const allAppliedSuccessfully = failedResults.length === 0 &&
    changeSet.changes.every((item) => item.status === 'applied' || item.status === 'rejected');
  if (allAppliedSuccessfully) try {
    const config = { configurable: { thread_id: executionId } };
    await getWorkflowApp().updateState(config, {
      approvalDecision: 'approved',
    });
    runWorkflowLive(executionId, null).catch(err => {
      console.warn('[Workspace] Workflow resume after approve-all note:', err.message);
    });
  } catch (_) {
    // If not paused in LangGraph, DB updates were sufficient
  }

  res.json({ message: 'All approved changes processed', results, rollbackResults, status: changeSet.status });
};

/**
 * POST /projects/:projectId/executions/:executionId/changes/reject-all
 * Rejects all pending changes in the execution without touching disk.
 */
export const rejectAllChanges = async (req, res) => {
  const { projectId, executionId } = req.params;

  const project = await Project.findOne({ _id: projectId, user: req.user._id });
  if (!project) return res.status(404).json({ message: 'Project not found' });

  const changeSet = await Change.findOne({ projectId, executionId });
  if (!changeSet) return res.status(404).json({ message: 'Change set not found' });

  for (const item of changeSet.changes) {
    if (item.status === 'pending') {
      item.status = 'rejected';
      item.rejectedAt = new Date();
    }
  }

  changeSet.status = 'rejected';
  await changeSet.save();

  // Resume workflow with 'rejected' decision
  try {
    const config = { configurable: { thread_id: executionId } };
    await getWorkflowApp().updateState(config, {
      approvalDecision: 'rejected',
    });
    runWorkflowLive(executionId, null).catch(err => {
      console.warn('[Workspace] Workflow resume after reject-all note:', err.message);
    });
  } catch (_) {}

  res.json({ message: 'All pending changes rejected', status: 'rejected' });
};
