import { StateGraph, END } from '@langchain/langgraph';
import { agentStateChannels } from './state.js';
import {
  repositoryAnalyzerNode,
  plannerNode,
  architectNode,
  developerNode,
  reviewerNode,
  securityNode,
  testerNode,
  documentationNode,
  approvalNode,
  executionNode,
  githubNode
} from './nodes/index.js';

/**
 * Custom routing logic for the Approval node.
 * Routes to:
 * - 'Execution' if decision is 'approved'
 * - 'Planner' if decision is 'modified' (cycles back)
 * - END if decision is 'rejected' or null (pending)
 */
const routeApproval = (state) => {
  const decision = state.approvalDecision;
  if (decision === 'approved') return 'Execution';
  if (decision === 'modified') return 'Planner';
  return END;
};

/**
 * Initializes and compiles the core workflow graph.
 * @param {object} checkpointer - The LangGraph checkpointer instance
 */
export const buildGraph = (checkpointer) => {
  // 1. Initialize the StateGraph with our defined state schema
  const workflow = new StateGraph({ channels: agentStateChannels });

  // 2. Add all nodes to the graph
  workflow.addNode('Analyzer', repositoryAnalyzerNode);
  workflow.addNode('Planner', plannerNode);
  workflow.addNode('Architect', architectNode);
  workflow.addNode('Developer', developerNode);
  workflow.addNode('Reviewer', reviewerNode);
  workflow.addNode('Security', securityNode);
  workflow.addNode('Tester', testerNode);
  workflow.addNode('Documentation', documentationNode);
  workflow.addNode('Approval', approvalNode);
  workflow.addNode('Execution', executionNode);
  workflow.addNode('Github', githubNode);

  // 3. Define the edges (linear flow for now, without conditional routing logic)
  // Entry point
  workflow.setEntryPoint('Analyzer');

  // Analyzer routing: if Analyzer failed fatally, stop workflow early
  workflow.addConditionalEdges('Analyzer', (state) => {
    if (state.status === 'failed' || state.errorNode === 'Analyzer') {
      console.log('[Router] Workflow halted at Analyzer failure.');
      return END;
    }
    return 'Planner';
  }, {
    Planner: 'Planner',
    [END]: END,
  });

  // Planner routing: if Planner failed fatally, stop workflow early
  workflow.addConditionalEdges('Planner', (state) => {
    if (state.status === 'failed' || state.errorNode === 'Planner') {
      console.log('[Router] Workflow halted at Planner failure.');
      return END;
    }
    return 'Architect';
  }, {
    Architect: 'Architect',
    [END]: END,
  });

  // Architect routing: if Architect failed fatally, stop workflow early
  workflow.addConditionalEdges('Architect', (state) => {
    if (state.status === 'failed' || state.errorNode === 'Architect') {
      console.log('[Router] Workflow halted at Architect failure.');
      return END;
    }
    return 'Developer';
  }, {
    Developer: 'Developer',
    [END]: END,
  });

  // Developer routing to Reviewer
  workflow.addConditionalEdges('Developer', (state) => {
    if (state.status === 'failed' || state.errorNode === 'Developer') {
      console.log('[Router] Workflow halted at Developer failure.');
      return END;
    }
    return 'Reviewer';
  }, {
    Reviewer: 'Reviewer',
    [END]: END,
  });

  // ─── Autonomous Collaboration Loops ────────────────────────────────────────

  const MAX_RETRIES = 15;
  const MAX_REVISIONS = parseInt(process.env.MAX_REVISIONS || '20', 10);

  workflow.addConditionalEdges('Reviewer', (state) => {
    if (state.retryCount >= MAX_RETRIES) {
      console.log(`[Agent: Reviewer] [Status: recovery] Max retries reached (${MAX_RETRIES}). Falling back to human approval.`);
      return 'Security'; // Fallthrough to human if stuck
    }
    if (state.reviewOutput?.verdict === 'needs_rework') {
      console.log(`[Router] Reviewer rejected code (Retry ${state.retryCount + 1}/${MAX_RETRIES}). Looping back to Developer.`);
      return 'Developer';
    }
    return 'Security';
  });

  workflow.addConditionalEdges('Security', (state) => {
    if (state.retryCount >= MAX_RETRIES) {
      console.log(`[Agent: Security] [Status: recovery] Max retries reached (${MAX_RETRIES}). Falling back to human approval.`);
      return 'Tester';
    }
    if (['insecure', 'critical_risk'].includes(state.securityOutput?.verdict)) {
      console.log(`[Router] Security rejected code (Retry ${state.retryCount + 1}/${MAX_RETRIES}). Looping back to Developer.`);
      return 'Developer';
    }
    return 'Tester';
  });

  const CODE_FAILURE_TYPES = new Set(['CODE_FAILURE', 'TEST_FAILURE']);

  workflow.addConditionalEdges('Tester', (state) => {
    const testerOut = state.testerOutput;
    const revisionCount = state.revisionCount ?? 0;

    // Max revisions reached → human approval
    if (revisionCount >= MAX_REVISIONS) {
      console.log(`[WORKFLOW] Maximum revisions reached (${MAX_REVISIONS}). Human intervention required.`);
      console.log('[WORKFLOW] Human intervention required');
      return 'Documentation';
    }

    // No failure or passed → continue
    if (!testerOut?.revisionRequired) {
      console.log(`[TESTER] ${testerOut?.overallStatus === 'passed' ? 'PASSED' : 'completed'} — routing to Documentation.`);
      return 'Documentation';
    }

    const failureType = testerOut.failureType ?? 'CODE_FAILURE';

    // Non-code failures → do NOT send to Developer
    if (!CODE_FAILURE_TYPES.has(failureType)) {
      console.log(`[TESTER] FAILED (type: ${failureType}) — not routing to Developer (infrastructure/env/ambiguity issue).`);
      console.log('[WORKFLOW] Non-code failure — skipping Developer revision, routing to Documentation.');
      return 'Documentation';
    }

    // Duplicate change detected → human intervention
    if (state.status === 'needs_human') {
      console.log('[WORKFLOW] Duplicate change detected — routing to human approval via Documentation.');
      return 'Documentation';
    }

    // Code failure → Developer revision
    console.log(`[TESTER] FAILED — ${testerOut.failureSummary}`);
    console.log(`[REVISION] Requested (revision ${revisionCount + 1}/${MAX_REVISIONS}, type: ${failureType})`);

    return 'Developer';
  }, {
    Developer: 'Developer',
    Documentation: 'Documentation',
  });

  workflow.addEdge('Documentation', 'Approval');

  // Conditional routing after Approval
  workflow.addConditionalEdges('Approval', routeApproval, {
    Execution: 'Execution',
    Planner: 'Planner',
    [END]: END,
  });

  // Execution node performs the file changes, then transitions to Github
  workflow.addEdge('Execution', 'Github');

  // ─── Phase 5: Github Conditional Routing ──────────────────────────────────
  // The Github node halts for its own approval.
  // If approved -> executes git and ends.
  // If pending -> ends (graph halts, waiting for resume).
  // If rejected -> ends (or loops back if we want to cancel).

  const routeGithub = (state) => {
    if (state.pendingGitApproval && !state.gitDecision) {
      console.log('[Router] Halting for Git approval...');
      return '__end__';
    }

    if (state.gitDecision === 'rejected') {
      console.log('[Router] Git operations rejected. Ending workflow.');
      return '__end__';
    }

    if (state.gitDecision === 'modified' || state.gitDecision === 'approved') {
      console.log(`[Router] Resuming Github node (Decision: ${state.gitDecision})...`);
      return 'Github';
    }

    // If Github node completed its execution phase, it clears pendingGitApproval and decision
    return '__end__';
  };

  workflow.addConditionalEdges('Github', routeGithub);

  // 4. Compile the graph into an executable application, attaching the checkpointer
  const app = workflow.compile({ checkpointer });

  return app;
};
