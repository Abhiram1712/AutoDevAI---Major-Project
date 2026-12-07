import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory, recallProjectMemory } from '../../memory/memory.service.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';

// ─── Output Schema ─────────────────────────────────────────────────────────────

const testCaseSchema = z.object({
  name: z.string(),
  type: z.enum(['unit', 'integration']),
  targetFile: z.string(),
  targetFunction: z.string().optional(),
  description: z.string(),
  code: z.string(),
  mocks: z.array(z.string()),
});

const edgeCaseSchema = z.object({
  category: z.enum(['boundary', 'error', 'edge']),
  description: z.string(),
  inputCondition: z.string(),
  expectedBehavior: z.string(),
  testSuggestion: z.string(),
});

const coverageEstimateSchema = z.object({
  statements: z.number().min(0).max(100),
  branches: z.number().min(0).max(100),
  functions: z.number().min(0).max(100),
  lines: z.number().min(0).max(100),
  uncoveredAreas: z.array(z.string()),
});

// ─── Failure classification ─────────────────────────────────────────────────────
// CODE_FAILURE          → Developer revision
// TEST_FAILURE          → may be a test issue, still send to Developer
// ENVIRONMENT_FAILURE   → do not send to Developer (infra/config issue)
// REQUIREMENT_AMBIGUITY → human intervention
// EXTERNAL_SERVICE      → retry/recovery only

const failedTestSchema = z.object({
  testName: z.string().describe('Name of the failing test.'),
  status: z.enum(['failed', 'error', 'timeout']),
  expected: z.string().describe('What the test expected.'),
  actual: z.string().describe('What the code actually produced.'),
  file: z.string().optional().describe('Source file related to this failure.'),
  line: z.number().optional().describe('Approximate line number.'),
  errorMessage: z.string().optional(),
});

const testerOutputSchema = z.object({
  // ── Test-generation fields (existing) ────────────────────────────────────────
  summary: z.string(),
  testFramework: z.string(),
  testFile: z.string(),
  unitTests: z.array(testCaseSchema),
  integrationTests: z.array(testCaseSchema),
  edgeCases: z.array(edgeCaseSchema),
  coverageEstimate: coverageEstimateSchema,
  setupCode: z.string(),

  // ── Structured failure report (new) ──────────────────────────────────────────
  overallStatus: z.enum(['passed', 'failed', 'partial']).describe('Overall test run result.'),
  testsPassed: z.number().min(0),
  testsFailed: z.number().min(0),

  // Structured list of concrete failures found via failure analysis
  failedTests: z.array(failedTestSchema).describe('Tests that are predicted/confirmed to fail.'),

  failureSummary: z.string().describe('One-sentence summary of what is broken.'),
  rootCause: z.string().describe('Root cause analysis of the failure(s).'),
  expectedBehavior: z.string().describe('What the code should do.'),
  actualBehavior: z.string().describe('What the code actually does.'),
  errorLogs: z.array(z.string()).describe('Relevant error log lines.'),
  affectedFiles: z.array(z.string()).describe('Files that need to be fixed.'),
  affectedLines: z.array(z.object({ file: z.string(), line: z.number() })).describe('Specific lines to inspect.'),
  suggestedFix: z.string().describe('Targeted suggestion for the Developer.'),

  // Failure classification: determines graph routing
  failureType: z.enum([
    'CODE_FAILURE',
    'TEST_FAILURE',
    'ENVIRONMENT_FAILURE',
    'REQUIREMENT_AMBIGUITY',
    'EXTERNAL_SERVICE_FAILURE',
    'NONE',
  ]).describe('Type of failure — drives routing decision.'),

  revisionRequired: z.boolean().describe('Whether a Developer revision is needed.'),
  recommendation: z.string().describe('High-level recommendation for the workflow.'),
});

// ─── Node ──────────────────────────────────────────────────────────────────────

const MAX_REVISIONS = parseInt(process.env.MAX_REVISIONS || '20', 10);
const CODE_FAILURE_TYPES = new Set(['CODE_FAILURE', 'TEST_FAILURE']);

export const testerNode = async (state) => {
  const revisionCount = state.revisionCount ?? 0;
  console.log(`[Agent: Tester] [Status: started] [Revision: ${revisionCount}]`);

  try {
    const devOutput = state.developerOutput;

    if (!devOutput?.summary && !devOutput?.newFiles?.length && !devOutput?.patches?.length) {
      console.warn('[Tester] No developer output to test. Skipping.');
      return { testerOutput: null, currentStep: 'Tester skipped' };
    }

    // ── RAG context ─────────────────────────────────────────────────────────────
    let ragContext = 'No existing test patterns found.';
    try {
      const query = `${state.plan?.overview ?? ''} test jest describe it expect mock`;
      const docs = state.repositoryId
        ? await recallRepositoryMemory(state.projectId, state.repositoryId, query, 6)
        : await recallProjectMemory(state.projectId, query, 6);
      if (docs?.length > 0) {
        ragContext = docs.map(d =>
          `[File: ${d.metadata.filepath ?? 'unknown'}]\n${d.pageContent}`
        ).join('\n\n---\n\n');
      }
    } catch (_) {
      console.warn('[Tester] RAG retrieval failed. Continuing without context.');
    }

    // ── Serialize code under test ────────────────────────────────────────────────
    const codeUnderTest = [
      devOutput.newFiles?.map(f => `=== NEW FILE: ${f.path} ===\n${f.content}`).join('\n\n') ?? '',
      devOutput.patches?.map(p =>
        `=== PATCH: ${p.filePath} ===\n${p.description}\n${p.replacementSnippet ?? p.diff ?? ''}`
      ).join('\n\n') ?? '',
      devOutput.changes?.map(c =>
        `=== CHANGE [${c.operation}]: ${c.path} ===\n${c.newContent ?? ''}`
      ).join('\n\n') ?? '',
    ].filter(Boolean).join('\n\n') || 'No concrete code available.';

    const reviewSummary = state.reviewOutput?.issues?.length
      ? state.reviewOutput.issues.map(i =>
          `[${i.severity.toUpperCase()}] ${i.category} in ${i.file}: ${i.title} — ${i.recommendation}`
        ).join('\n')
      : 'No review issues.';

    const techStack = state.repositoryAnalysis
      ? `Framework: ${state.repositoryAnalysis.framework}, Language: ${state.repositoryAnalysis.language}`
      : 'Unknown stack';

    // ── Revision history context ─────────────────────────────────────────────────
    const revisionHistoryText = state.revisionHistory?.length
      ? `\n=== REVISION HISTORY ===\n${state.revisionHistory.map(r =>
          `Iteration ${r.iteration}: ${r.testerResult} — ${r.failureSummary ?? 'N/A'}`
        ).join('\n')}\n`
      : '';

    // ── LLM call ─────────────────────────────────────────────────────────────────
    const systemPrompt = new SystemMessage(`
      You are the elite Tester Agent of the AutoDev AI ecosystem.
      This is revision attempt ${revisionCount} (max: ${MAX_REVISIONS}).
      
      Your job:
      1. Generate unit + integration tests for the code produced by the Developer.
      2. Analyse the code against review findings to predict/confirm failures.
      3. Classify each failure by type (CODE_FAILURE, ENVIRONMENT_FAILURE, etc.).
      4. Produce a structured failure report — do NOT use free-form text.
      
      FAILURE CLASSIFICATION GUIDE:
      - CODE_FAILURE: wrong logic, missing handler, incorrect response → Developer revision
      - TEST_FAILURE: the test expectation itself may be wrong → Developer revision with note
      - ENVIRONMENT_FAILURE: missing env var, port conflict, Docker issue → do NOT route to Developer
      - REQUIREMENT_AMBIGUITY: unclear spec → human intervention
      - EXTERNAL_SERVICE_FAILURE: third-party API down → retry only
      
      If there are NO failures, set overallStatus="passed", revisionRequired=false, failureType="NONE".
      
      === TECH STACK ===
      ${techStack}
      
      === CODE REVIEW FINDINGS ===
      ${reviewSummary}
      
      === EXISTING TEST PATTERNS (RAG) ===
      ${ragContext}
      ${revisionHistoryText}
      === DEVELOPER SUMMARY ===
      ${devOutput.summary}
    `);

    const userPrompt = new HumanMessage(
      `Analyse and generate tests for:\n\n${codeUnderTest}`
    );

    const result = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: testerOutputSchema,
      schemaOptions: { method: 'functionCalling' },
      temperature: 0.2,
      operationName: 'Tester',
      executionId: state.threadId || null,
      agentName: 'Tester',
    });

    const failedCount = result.failedTests?.length ?? 0;
    console.log(
      `[Agent: Tester] [Status: ${result.overallStatus}] ` +
      `[Revision: ${revisionCount}] ` +
      `Passed: ${result.testsPassed}, Failed: ${result.testsFailed}, ` +
      `FailureType: ${result.failureType}, RevisionRequired: ${result.revisionRequired}`
    );

    if (result.revisionRequired) {
      console.log(`[TESTER] FAILED — ${result.failureSummary}`);
      console.log(`[REVISION] Requested (type: ${result.failureType})`);
    }

    // ── Build structured testerFeedback for Developer ────────────────────────────
    const testerFeedback = result.revisionRequired ? {
      failureSummary: result.failureSummary,
      failedTests: result.failedTests,
      errorLogs: result.errorLogs,
      expectedBehavior: result.expectedBehavior,
      actualBehavior: result.actualBehavior,
      affectedFiles: result.affectedFiles,
      affectedLines: result.affectedLines,
      suggestedFix: result.suggestedFix,
      rootCause: result.rootCause,
      failureType: result.failureType,
      revisionCount,
    } : null;

    return {
      testerOutput: result,
      testerFeedback,
      revisionRequired: result.revisionRequired,
      // Increment revisionCount when a Developer revision is needed
      ...(result.revisionRequired && CODE_FAILURE_TYPES.has(result.failureType ?? 'CODE_FAILURE')
        ? { revisionCount: revisionCount + 1 }
        : {}),
      currentStep: result.revisionRequired
        ? `Tester failed — revision ${revisionCount + 1} requested`
        : 'Tester completed',
      status: 'in_progress',
    };

  } catch (error) {
    console.error(`[Agent: Tester] [Status: failed] Error: ${error.message}`);
    return {
      currentStep: 'Tester failed',
      status: 'failed',
      error: `Tester failed: ${error.message}`,
      errorNode: 'Tester',
    };
  }
};
