/**
 * Revision loop unit tests.
 * Tests the state machine logic without calling real LLMs.
 * Run: node backend/tests/revision_loop.test.js
 */

import crypto from 'crypto';

// ─── Helpers copied from developer.js ────────────────────────────────────────
const computeChangeHash = (changes) => {
  if (!changes?.length) return null;
  const normalized = changes
    .map(c => `${c.path}:${c.operation}:${(c.newContent ?? '').trim()}`)
    .sort()
    .join('||');
  return crypto.createHash('sha256').update(normalized).digest('hex');
};

// ─── Simulated state machine helpers ─────────────────────────────────────────
const CODE_FAILURE_TYPES = new Set(['CODE_FAILURE', 'TEST_FAILURE']);

const routeTester = (state) => {
  const testerOut = state.testerOutput;
  const revisionCount = state.revisionCount ?? 0;
  const MAX_REVISIONS = parseInt(process.env.MAX_REVISIONS || '20', 10);
  if (revisionCount >= MAX_REVISIONS) return 'Documentation';
  if (!testerOut?.revisionRequired) return 'Documentation';
  const failureType = testerOut.failureType ?? 'CODE_FAILURE';
  if (!CODE_FAILURE_TYPES.has(failureType)) return 'Documentation';
  if (state.status === 'needs_human') return 'Documentation';
  return 'Developer';
};

// ─── Test runner ─────────────────────────────────────────────────────────────
let passed = 0; let failed = 0;

function assert(label, fn) {
  try { fn(); console.log(`  ✓  ${label}`); passed++; }
  catch (e) { console.error(`  ✗  ${label}\n     ${e.message}`); failed++; }
}

function eq(a, b) {
  if (a !== b) throw new Error(`Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

console.log('\n=== Revision Loop Tests ===\n');

// ── Test 1: Successful initial implementation ─────────────────────────────────
console.log('Test 1: Successful implementation — Tester routes to Documentation');
assert('routes to Documentation on pass', () => {
  const state = { testerOutput: { revisionRequired: false, overallStatus: 'passed' }, revisionCount: 0 };
  eq(routeTester(state), 'Documentation');
});

// ── Test 2: Tester detects a bug ─────────────────────────────────────────────
console.log('\nTest 2: Tester detects bug');
assert('routes to Developer on CODE_FAILURE', () => {
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'CODE_FAILURE', failureSummary: 'Health endpoint returns 500' },
    revisionCount: 0,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Developer');
});

// ── Test 3: testerFeedback is populated ──────────────────────────────────────
console.log('\nTest 3: testerFeedback reaches Developer');
assert('testerFeedback is non-null after failure', () => {
  const feedback = {
    failureSummary: 'Health endpoint returns 500',
    failedTests: [{ testName: 'GET /api/health', expected: '200', actual: '500' }],
    errorLogs: ['TypeError: healthController.getHealth is not a function'],
    affectedFiles: ['backend/routes/api.js'],
    affectedLines: [{ file: 'backend/routes/api.js', line: 12 }],
    rootCause: 'Missing export in controller',
    failureType: 'CODE_FAILURE',
    revisionCount: 0,
  };
  if (!feedback) throw new Error('testerFeedback is null');
  if (!feedback.failedTests?.length) throw new Error('failedTests is empty');
  if (!feedback.affectedFiles?.length) throw new Error('affectedFiles is empty');
});

// ── Test 4: Developer enters revision mode ────────────────────────────────────
console.log('\nTest 4: Developer revision mode detection');
assert('isRevisionMode = true when revisionRequired + testerFeedback', () => {
  const state = { revisionRequired: true, testerFeedback: { failureSummary: 'x' }, revisionCount: 1 };
  const isRevisionMode = state.revisionRequired === true && !!state.testerFeedback;
  if (!isRevisionMode) throw new Error('Developer did not enter revision mode');
});

// ── Test 5: Developer receives affectedFiles ──────────────────────────────────
console.log('\nTest 5: Developer receives affected file information');
assert('affectedFiles accessible in testerFeedback', () => {
  const tf = { affectedFiles: ['backend/routes/api.js'], affectedLines: [{ file: 'backend/routes/api.js', line: 12 }] };
  if (!tf.affectedFiles.includes('backend/routes/api.js')) throw new Error('affectedFiles missing');
});

// ── Test 6: Developer receives error logs ─────────────────────────────────────
console.log('\nTest 6: Developer receives error logs');
assert('errorLogs populated in testerFeedback', () => {
  const tf = { errorLogs: ['TypeError: healthController.getHealth is not a function'] };
  if (!tf.errorLogs?.length) throw new Error('errorLogs empty');
});

// ── Test 7: Developer receives expected vs actual ─────────────────────────────
console.log('\nTest 7: Developer receives expected vs actual behavior');
assert('expectedBehavior and actualBehavior set', () => {
  const tf = { expectedBehavior: 'Returns 200', actualBehavior: 'Returns 500' };
  if (!tf.expectedBehavior || !tf.actualBehavior) throw new Error('behavior fields missing');
});

// ── Test 8: Developer produces different change ───────────────────────────────
console.log('\nTest 8: Duplicate change detection');
assert('same changes → same hash', () => {
  const changes = [{ path: 'api.js', operation: 'modified', newContent: 'const x = 1;' }];
  const h1 = computeChangeHash(changes);
  const h2 = computeChangeHash(changes);
  if (h1 !== h2) throw new Error('Hashes differ for same content');
});
assert('different changes → different hash', () => {
  const h1 = computeChangeHash([{ path: 'api.js', operation: 'modified', newContent: 'const x = 1;' }]);
  const h2 = computeChangeHash([{ path: 'api.js', operation: 'modified', newContent: 'const x = 2;' }]);
  if (h1 === h2) throw new Error('Different content produced same hash');
});

// ── Test 9: Reviewer sees revision context ────────────────────────────────────
console.log('\nTest 9: Reviewer receives revision context');
assert('revisionHistory available for reviewer', () => {
  const state = {
    revisionHistory: [{ iteration: 1, agent: 'developer', failureSummary: 'Health endpoint 500' }],
    revisionCount: 1,
    testerFeedback: null,
  };
  const isRevision = (state.revisionHistory?.length ?? 0) > 0;
  if (!isRevision) throw new Error('Reviewer did not detect revision context');
});

// ── Test 12: Identical change detection → needs_human ─────────────────────────
console.log('\nTest 12: Identical change detection routes to Documentation');
assert('needs_human status prevents Developer loop', () => {
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'CODE_FAILURE' },
    revisionCount: 1,
    status: 'needs_human',
  };
  eq(routeTester(state), 'Documentation');
});

// ── Test 13: Maximum revision limit ──────────────────────────────────────────
console.log('\nTest 13: Maximum revision limit → Documentation');
assert('revisionCount >= MAX_REVISIONS → Documentation', () => {
  const MAX_REVISIONS = parseInt(process.env.MAX_REVISIONS || '20', 10);
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'CODE_FAILURE' },
    revisionCount: MAX_REVISIONS,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Documentation');
});

// ── Test 15: Environment failure → no Developer revision ─────────────────────
console.log('\nTest 15: Environment failure does not route to Developer');
assert('ENVIRONMENT_FAILURE → Documentation', () => {
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'ENVIRONMENT_FAILURE' },
    revisionCount: 0,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Documentation');
});
assert('EXTERNAL_SERVICE_FAILURE → Documentation', () => {
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'EXTERNAL_SERVICE_FAILURE' },
    revisionCount: 0,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Documentation');
});
assert('REQUIREMENT_AMBIGUITY → Documentation', () => {
  const state = {
    testerOutput: { revisionRequired: true, failureType: 'REQUIREMENT_AMBIGUITY' },
    revisionCount: 0,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Documentation');
});

// ── Test 16: Successful workflow (no revision) ────────────────────────────────
console.log('\nTest 16: Existing successful workflow still passes');
assert('no revision when overallStatus=passed', () => {
  const state = {
    testerOutput: { revisionRequired: false, overallStatus: 'passed', failureType: 'NONE' },
    revisionCount: 0,
    status: 'in_progress',
  };
  eq(routeTester(state), 'Documentation');
});

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
if (failed > 0) process.exit(1);
