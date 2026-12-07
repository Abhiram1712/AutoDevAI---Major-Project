import { buildGraph } from './graph.js';
import { MongoCheckpointer } from './mongoCheckpointer.js';
import { liveExecutionEvents } from '../socket.js';
import WorkflowThread from '../models/WorkflowThread.js';
import Execution from '../models/Execution.js';
import AgentExecution from '../models/AgentExecution.js';

let checkpointerInstance = null;
let workflowAppInstance = null;
const cancelledThreads = new Set();

export const cancelWorkflow = (threadId) => {
  cancelledThreads.add(threadId);
};

/**
 * Lazily initializes and returns the compiled LangGraph workflow application
 * backed by a durable MongoDB checkpointer.
 */
export const getWorkflowApp = () => {
  if (!workflowAppInstance) {
    checkpointerInstance = new MongoCheckpointer();
    workflowAppInstance = buildGraph(checkpointerInstance);
  }
  return workflowAppInstance;
};

/**
 * Allows injecting a custom checkpointer (e.g., in tests) or resetting the cached instance.
 */
export const initWorkflowEngine = (customCheckpointer = null) => {
  checkpointerInstance = customCheckpointer || new MongoCheckpointer();
  workflowAppInstance = buildGraph(checkpointerInstance);
  return workflowAppInstance;
};

/**
 * Updates WorkflowThread metadata in MongoDB (best-effort, non-blocking for stream).
 */
const syncThreadMetadata = async (threadId, updates) => {
  try {
    await WorkflowThread.updateOne({ threadId }, { $set: updates });
  } catch (err) {
    console.warn(`[Runner] Failed to sync thread metadata for ${threadId}: ${err.message}`);
  }
};

const syncExecution = async (executionId, updates, event = null) => {
  try {
    const update = { $set: updates };
    if (event) update.$push = { events: { ...event, timestamp: new Date() } };
    await Execution.updateOne({ executionId }, update);
  } catch (err) {
    console.warn(`[Runner] Failed to sync execution ${executionId}: ${err.message}`);
  }
};

/**
 * Runs a LangGraph workflow thread and streams state transitions via Socket.IO
 * @param {string} threadId - Unique ID for this workflow run (used as Socket room)
 * @param {object|null} initialState - The starting state, or null to resume from checkpoint
 */
export const runWorkflowLive = async (threadId, initialState) => {
  const workflowApp = getWorkflowApp();
  const config = { configurable: { thread_id: threadId } };

  console.log(`[Runner] Starting workflow live execution for thread: ${threadId}`);
  await syncThreadMetadata(threadId, { status: 'running' });
  const startedAt = new Date();
  await syncExecution(threadId, { status: 'running', startedAt, currentStep: 'Starting' }, { type: 'execution_started', message: 'Workflow started' });
  liveExecutionEvents.emit('log_entry', {
    threadId,
    level: 'success',
    msg: 'Workflow started',
  });

  try {
    const stream = await workflowApp.stream(initialState, { ...config, subgraphs: false });

    for await (const chunk of stream) {
      if (cancelledThreads.has(threadId)) {
        await syncThreadMetadata(threadId, { status: 'cancelled', currentStep: 'Cancelled' });
        await syncExecution(threadId, { status: 'cancelled', currentStep: 'Cancelled', completedAt: new Date(), durationMs: Date.now() - startedAt.getTime() }, { type: 'execution_cancelled', message: 'Workflow cancelled by user' });
        cancelledThreads.delete(threadId);
        return;
      }

      const nodeName = Object.keys(chunk)[0];
      const nodeState = chunk[nodeName];
      const step = nodeState.currentStep || `Completed ${nodeName}`;

      console.log(`[Runner] Finished node: ${nodeName}. Current step: ${step}`);
      await syncThreadMetadata(threadId, { currentStep: step });
      await AgentExecution.create({
        executionId: threadId,
        agentName: nodeName,
        status: nodeState.status === 'failed' ? 'failed' : 'completed',
        step,
        revisionCount: nodeState.revisionCount ?? 0,
        error: nodeState.error || null,
      }).catch(() => {});
      await syncExecution(threadId, { currentAgent: nodeName, currentStep: step, revisionCount: nodeState.revisionCount ?? 0 }, { type: 'agent_completed', nodeName, step, message: `Completed ${nodeName}` });

      liveExecutionEvents.emit('agent_active', {
        threadId,
        nodeName,
        step,
      });
      liveExecutionEvents.emit('log_entry', {
        threadId,
        level: nodeState.status === 'failed' ? 'error' : 'info',
        msg: nodeState.status === 'failed'
          ? `Agent ${nodeName} failed: ${nodeState.error || 'Unknown error'}`
          : `Agent ${nodeName} completed: ${step}`,
        meta: { nodeName, step },
      });

      if (nodeState.status === 'failed') {
        console.warn(`[Runner] Workflow halted due to fatal failure in ${nodeName}: ${nodeState.error}`);
        await syncThreadMetadata(threadId, { status: 'failed', currentStep: step });
        await syncExecution(threadId, { status: 'failed', currentStep: step, error: nodeState.error, completedAt: new Date(), durationMs: Date.now() - startedAt.getTime() }, { type: 'execution_failed', nodeName, step, message: nodeState.error || `Failed in ${nodeName}` });
        liveExecutionEvents.emit('log_entry', {
          threadId,
          level: 'error',
          msg: nodeState.error || `Workflow stopped due to failure in ${nodeName}`,
          meta: { errorNode: nodeState.errorNode || nodeName },
        });
        return;
      }

      if (nodeName === 'Approval' && nodeState.pendingApproval) {
        console.log(`[Runner] Paused at Approval gate for thread: ${threadId}`);
        await syncThreadMetadata(threadId, { status: 'paused', currentStep: step });
        await syncExecution(threadId, { status: 'needs_approval', currentStep: step }, { type: 'approval_required', nodeName, step, message: 'Workflow paused for approval' });
        liveExecutionEvents.emit('log_entry', {
          threadId,
          level: 'warn',
          msg: 'Workflow paused — awaiting human approval',
          meta: { pendingApproval: nodeState.pendingApproval },
        });
        return;
      }
    }

    await syncThreadMetadata(threadId, { status: 'completed', currentStep: 'Completed' });
    await syncExecution(threadId, { status: 'completed', currentStep: 'Completed', completedAt: new Date(), durationMs: Date.now() - startedAt.getTime() }, { type: 'execution_completed', message: 'Workflow completed' });
    console.log(`[Runner] Workflow stream ended for thread: ${threadId}`);
    liveExecutionEvents.emit('log_entry', {
      threadId,
      level: 'success',
      msg: 'Workflow execution phase completed',
    });
  } catch (error) {
    console.error(`[Runner] Workflow error for thread ${threadId}:`, error.message);
    await syncThreadMetadata(threadId, { status: 'failed' });
    await syncExecution(threadId, { status: 'failed', error: error.message, completedAt: new Date(), durationMs: Date.now() - startedAt.getTime() }, { type: 'execution_failed', message: error.message });
    liveExecutionEvents.emit('log_entry', {
      threadId,
      level: 'error',
      msg: `Workflow failed: ${error.message}`,
      meta: { error: error.message },
    });
  }
};
