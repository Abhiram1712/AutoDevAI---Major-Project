import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory, recallProjectMemory } from '../../memory/memory.service.js';
import { executeTool } from '../../mcp/tool.executor.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';
import { sanitizeUntrustedContext, UNTRUSTED_DATA_POLICY, trimContext } from '../../utils/promptSafety.js';
import { buildStructuredChange } from '../../services/diff.service.js';
import path from 'path';
import crypto from 'crypto';

/** Deterministic SHA-256 fingerprint of proposed changes (detects duplicate implementations) */
const computeChangeHash = (changes) => {
  if (!changes?.length) return null;
  const normalized = changes
    .map(c => `${c.path}:${c.operation}:${(c.newContent ?? '').trim()}`)
    .sort()
    .join('||');
  return crypto.createHash('sha256').update(normalized).digest('hex');
};

// ─── Output Schema ────────────────────────────────────────────────────────────

const fileChangeItemSchema = z.object({
  path: z.string().describe('Relative path to the file from repository root (e.g., "backend/routes/api.js").'),
  operation: z.enum(['added', 'modified', 'deleted', 'renamed']).describe('Type of change operation.'),
  newContent: z.string().default('').describe('The complete proposed content for added or modified files. Empty for deleted files.'),
  whatChanged: z.string().default('').describe('Clear summary of what was changed in this file.'),
  why: z.string().default('').describe('Architectural rationale for this specific change.'),
});

const developerOutputSchema = z.object({
  summary: z.string().describe('A concise summary of what this implementation accomplishes.'),
  reasoning: z.string().describe('Why this approach was chosen over alternatives.'),
  confidence: z.number().min(0).max(1).describe('Confidence score from 0.0 (uncertain) to 1.0 (fully confident).'),
  changes: z.array(fileChangeItemSchema).describe('List of all structured file modifications, additions, and deletions.'),
  filesToModify: z.array(z.object({
    path: z.string(),
    description: z.string().optional(),
  })).optional().default([]),
  newFiles: z.array(z.object({
    path: z.string(),
    description: z.string().optional(),
    content: z.string().optional(),
  })).optional().default([]),
  patches: z.array(z.any()).optional().default([]),
});

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * Developer Agent Node
 *
 * Pipeline:
 * 1. Validate plan exists in state
 * 2. Retrieve relevant code context via RAG (ChromaDB)
 * 3. List the project directory structure via MCP list_directory
 * 4. Generate structured implementation plan via LLM
 * 5. Read current content of files to be modified via MCP read_file
 * 6. Compute real unified diffs and line stats (additions/deletions)
 * 7. Return structured developerOutput — NEVER writes files directly
 */
const MAX_REVISIONS = parseInt(process.env.MAX_REVISIONS || '20', 10);

export const developerNode = async (state) => {
  const revisionCount = state.revisionCount ?? 0;
  const isRevisionMode = state.revisionRequired === true && !!state.testerFeedback;

  if (isRevisionMode) {
    console.log(`[Agent: Developer] [Status: revision] [Revision: ${revisionCount + 1}/${MAX_REVISIONS}] Starting tester-driven revision.`);
    console.log(`[DEVELOPER] Revision ${revisionCount + 1} started`);
  } else {
    console.log('[Agent: Developer] [Status: started]');
  }

  try {
    // ── Step 1: Validate ────────────────────────────────────────────────────
    if (!state.plan?.overview) {
      console.warn('[Developer] No plan found. Skipping.');
      return { currentStep: 'Developer skipped' };
    }

    const isRetry = !isRevisionMode && state.feedback && state.feedback.length > 0;
    const currentRetryCount = state.retryCount || 0;

    if (isRetry) {
      console.log(`[Agent: Developer] [Status: retry] Retry ${currentRetryCount + 1}. Processing reviewer/security feedback.`);
    }

    // ── Step 2: RAG Context Retrieval ───────────────────────────────────────
    console.log('[Developer] Fetching RAG context from ChromaDB...');
    let ragContext = 'No relevant code context found in vector store.';

    try {
      const query = `${state.plan.overview} ${state.plan.subtasks?.join(' ') ?? ''}`;
      const docs = state.repositoryId
        ? await recallRepositoryMemory(state.projectId, state.repositoryId, query, 8)
        : await recallProjectMemory(state.projectId, query, 8);

      if (docs && docs.length > 0) {
        ragContext = docs.map(d =>
          `[File: ${d.metadata.filepath ?? 'unknown'} | Lang: ${d.metadata.language ?? 'unknown'}]\n${d.pageContent}`
        ).join('\n\n---\n\n');
      }
    } catch (ragErr) {
      console.warn('[Developer] RAG retrieval failed, proceeding without context:', ragErr.message);
    }

    // ── Step 3: Directory Listing & Repo Path via MCP ─────────────────────────
    console.log('[Developer] Fetching directory structure via MCP...');
    let directoryListing = 'Directory listing unavailable.';
    let repoBasePath = '';

    if (state.repositoryId) {
      const analyzeResult = state.toolResults?.find(r => r.toolName === 'analyze_repository');
      const repoPath = analyzeResult?.result?.content?.[0]?.localPath || state.repositoryPath;

      if (repoPath) {
        repoBasePath = repoPath;
        const listResult = await executeTool('list_directory', { dirPath: repoPath }, { threadId: state.threadId });
        if (listResult.success) {
          directoryListing = listResult.result.content[0].text;
        }
      }
    }

    // ── Step 4: LLM Implementation Planning ─────────────────────────────────
    console.log('[Developer] Generating structured implementation plan via LLM...');

    const techStack = state.repositoryAnalysis
      ? `Framework: ${state.repositoryAnalysis.framework}, Language: ${state.repositoryAnalysis.language}, Architecture: ${state.repositoryAnalysis.architecture}`
      : 'Unknown stack';

    const architectureContext = state.architecture?.apiDesign
      ? `\n=== ARCHITECTURE DESIGN ===\n${state.architecture.apiDesign}\n\n=== DATABASE SCHEMA ===\n${state.architecture.databaseSchema}`
      : '';

    // ── Build tester feedback block for revision mode ────────────────────────
    const tf = state.testerFeedback;
    const previousImpl = state.developerOutput?.changes?.map(c =>
      `[${c.operation}] ${c.path}:\n${(c.newContent ?? '').slice(0, 800)}`
    ).join('\n\n') ?? '';

    // Duplicate-change warning
    const prevHash = state.previousChangeHash;
    const duplicateWarning = prevHash
      ? `\n⚠️  WARNING: Your previous proposed changes produced the SAME implementation and FAILED the same test.\nYou MUST take a DIFFERENT approach. Do NOT regenerate the same code.\n`
      : '';

    const testerFeedbackBlock = isRevisionMode && tf ? `
=== TESTER FAILURE REPORT (Revision ${revisionCount + 1}/${MAX_REVISIONS}) ===
Failure Summary : ${tf.failureSummary}
Root Cause      : ${tf.rootCause}
Expected        : ${tf.expectedBehavior}
Actual          : ${tf.actualBehavior}
Failure Type    : ${tf.failureType}
Suggested Fix   : ${tf.suggestedFix}

Failed Tests:
${tf.failedTests?.map(t => `  ✗ ${t.testName} — expected ${t.expected}, got ${t.actual}${t.errorMessage ? ` | ${t.errorMessage}` : ''}`).join('\n') ?? 'None'}

Error Logs:
${tf.errorLogs?.map(l => `  ${l}`).join('\n') ?? 'None'}

Affected Files:
${tf.affectedFiles?.map(f => `  - ${f}`).join('\n') ?? 'None'}

Previous Implementation (DO NOT reproduce this verbatim):
${previousImpl.slice(0, 2000)}
${duplicateWarning}` : '';

    const reviewerFeedbackBlock = isRetry
      ? `\n=== REVIEWER/SECURITY FEEDBACK ===\n${state.feedback.join('\n')}\n`
      : '';

    const systemPrompt = new SystemMessage(`
      You are the elite Developer Agent of the AutoDev AI ecosystem.
      ${isRevisionMode
        ? `You are in REVISION MODE (attempt ${revisionCount + 1}/${MAX_REVISIONS}).\n      The previous implementation FAILED automated testing.\n      Do NOT regenerate the original implementation blindly.\n      Analyse the tester feedback below, inspect the affected files, identify the root cause, and produce a TARGETED fix.`
        : 'Your responsibility is to produce complete, production-quality structured file modifications.'}
      
      CRITICAL CONSTRAINTS:
      1. You MUST NOT modify files directly. Only produce structured output.
      2. Provide the COMPLETE new file content in "newContent" (NO placeholders, NO truncated lines).
      3. For deleted files, set operation to "deleted" and newContent to "".
      4. All file paths must be relative to the repository root.
      5. Follow the existing tech stack and architecture patterns.
      6. ${UNTRUSTED_DATA_POLICY}
      ${isRevisionMode ? '7. Fix ONLY the reported failure. Do not rewrite unrelated code.' : ''}
      
      === TECH STACK ===
      ${techStack}
      
      === ORIGINAL TASK (keep this in mind) ===
      Overview: ${state.plan.overview}
      Subtasks:
      ${state.plan.subtasks?.map((t, i) => `  ${i + 1}. ${t}`).join('\n') ?? 'None'}
      ${architectureContext}
      
      === DIRECTORY STRUCTURE ===
      ${sanitizeUntrustedContext(directoryListing, 'directory_listing', 8000)}
      
      === RELEVANT CODE CONTEXT (via RAG) ===
      ${sanitizeUntrustedContext(ragContext, 'rag_context', 18000)}
      ${testerFeedbackBlock}
      ${reviewerFeedbackBlock}
    `);

    const userPrompt = new HumanMessage(
      isRevisionMode
        ? `You are fixing a tester failure (revision ${revisionCount + 1}). Inspect the affected files, identify the root cause from the failure report, and produce a targeted correction. Do NOT reproduce the previous failing implementation.`
        : isRetry
          ? 'Based on the reviewer/security feedback, produce a revised implementation with complete file contents.'
          : 'Produce the complete structured changes for this plan. Include all modified, added, and deleted files with their complete production-ready code.'
    );

    const rawResult = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: developerOutputSchema,
      schemaOptions: { method: 'functionCalling' },
      temperature: 0.2,
      operationName: 'Developer',
      executionId: state.threadId || null,
      agentName: 'Developer',
    });

    // ── Step 5 & 6: Read Original Files and Compute Real Diff & Stats ─────────
    const structuredChanges = [];
    const filesToModify = [];
    const newFiles = [];

    const rawChangesList = (rawResult.changes && rawResult.changes.length > 0)
      ? rawResult.changes
      : [
          ...(rawResult.newFiles || []).map(f => ({ path: f.path, operation: 'added', newContent: f.content || '', whatChanged: f.description || '', why: 'New file required by plan' })),
          ...(rawResult.filesToModify || []).map(f => ({ path: f.path, operation: 'modified', newContent: '', whatChanged: f.description || '', why: 'Modification required by plan' })),
        ];

    for (const change of rawChangesList) {
      const relPath = change.path.replace(/^[\\\/]+/, '');
      let oldContent = '';

      if (change.operation === 'modified' || change.operation === 'deleted' || change.operation === 'renamed') {
        try {
          const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;
          const readRes = await executeTool('read_file', { filePath: targetPath }, { threadId: state.threadId });
          if (readRes.success) {
            const parsed = JSON.parse(readRes.result.content[0].text);
            oldContent = parsed.content || '';
          }
        } catch (readErr) {
          console.warn(`[Developer] Could not read original content for ${relPath}: ${readErr.message}`);
        }
      }

      const structured = buildStructuredChange({
        path: relPath,
        operation: change.operation || 'modified',
        oldContent: oldContent,
        newContent: change.newContent || '',
        whatChanged: change.whatChanged || '',
        why: change.why || '',
      });

      structuredChanges.push(structured);

      if (structured.operation === 'added') {
        newFiles.push({ path: structured.path, content: structured.newContent, description: structured.explanation?.whatChanged });
      } else {
        filesToModify.push({ path: structured.path, description: structured.explanation?.whatChanged });
      }
    }

    const totalAdditions = structuredChanges.reduce((sum, c) => sum + (c.additions || 0), 0);
    const totalDeletions = structuredChanges.reduce((sum, c) => sum + (c.deletions || 0), 0);

    const finalDeveloperOutput = {
      summary: rawResult.summary || 'Implementation plan generated.',
      reasoning: rawResult.reasoning || '',
      confidence: rawResult.confidence ?? 0.9,
      changes: structuredChanges,
      filesToModify,
      newFiles,
      patches: structuredChanges.map(c => ({
        filePath: c.path,
        operation: c.operation,
        diff: c.diff,
        description: c.explanation?.whatChanged,
        additions: c.additions,
        deletions: c.deletions,
      })),
      totalAdditions,
      totalDeletions,
    };

    // ── Compute change fingerprint ────────────────────────────────────────────
    const newChangeHash = computeChangeHash(structuredChanges);
    const isDuplicateChange = prevHash && newChangeHash === prevHash;

    if (isDuplicateChange) {
      console.warn(`[DEVELOPER] Repeated implementation detected (hash: ${newChangeHash?.slice(0, 12)}). Flagging for human intervention.`);
      console.log('[WORKFLOW] Duplicate change detected — human intervention required');
    } else {
      console.log(`[DEVELOPER] Change hash: ${newChangeHash?.slice(0, 12)}`);
    }

    console.log(`[Developer] Implementation complete. Changes: ${structuredChanges.length} (+${totalAdditions} / -${totalDeletions})`);

    if (isRevisionMode) {
      console.log(`[DEVELOPER] Revision ${revisionCount + 1} completed`);
    }

    // ── Append to revision history ────────────────────────────────────────────
    const historyEntry = isRevisionMode ? [{
      iteration: revisionCount + 1,
      agent: 'developer',
      changes: structuredChanges.map(c => ({ path: c.path, operation: c.operation })),
      changeHash: newChangeHash,
      isDuplicate: isDuplicateChange,
      testerResult: 'pending',
      failureSummary: tf?.failureSummary ?? null,
    }] : [];

    // ── Step 7: Return structured state update ───────────────────────────────
    console.log('[Agent: Developer] [Status: completed]');
    return {
      developerOutput: finalDeveloperOutput,
      retryCount: isRetry ? currentRetryCount + 1 : currentRetryCount,
      // Clear revision fields after completing — Tester will set them again if still failing
      revisionRequired: false,
      testerFeedback: null,
      previousChangeHash: newChangeHash,
      revisionHistory: historyEntry,
      feedback: [],
      currentStep: isRevisionMode
        ? `Developer revision ${revisionCount + 1} completed`
        : 'Developer completed',
      status: isDuplicateChange ? 'needs_human' : 'in_progress',
    };

  } catch (error) {
    console.log(`[Agent: Developer] [Status: failed] Error: ${error.message}`);
    return { 
      currentStep: 'Developer failed',
      status: 'failed',
      error: `Developer failed: ${error.message}`,
      errorNode: 'Developer',
    };
  }
};
