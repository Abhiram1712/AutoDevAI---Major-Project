import { testerNode } from './nodes/tester.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testTester = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the tester agent.');
    return;
  }

  // Mock state simulating outputs from Planner, Developer, and Reviewer
  const mockState = {
    projectId: 'test_project_id',
    repositoryId: null,
    plan: {
      overview: 'Add rate limiting middleware to Express routes.',
    },
    repositoryAnalysis: {
      framework: 'Express',
      language: 'JavaScript',
      architecture: 'Clean Architecture',
    },
    developerOutput: {
      summary: 'Created rateLimiter middleware and applied it globally in app.js.',
      reasoning: 'Uses express-rate-limit with a 15 min / 100 req window.',
      confidence: 0.88,
      filesToModify: [
        { path: 'backend/app.js', description: 'Import and apply rateLimiter before route mounting.' },
      ],
      newFiles: [
        {
          path: 'backend/middlewares/rateLimiter.middleware.js',
          description: 'Rate limiter using express-rate-limit.',
          content: `import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});

export default limiter;
`,
        },
      ],
      patches: [
        {
          filePath: 'backend/app.js',
          originalSnippet: "app.use('/api/auth', authRoutes);",
          replacementSnippet: "app.use(limiter);\napp.use('/api/auth', authRoutes);",
          description: 'Apply rate limiter globally.',
        },
      ],
    },
    // Include a sample review output so failure analysis can cross-reference
    reviewOutput: {
      verdict: 'approved_with_changes',
      issues: [
        {
          severity: 'minor',
          category: 'code_smell',
          file: 'backend/middlewares/rateLimiter.middleware.js',
          title: 'Hardcoded fallback for RATE_LIMIT_MAX',
          recommendation: 'Document the env variable in .env.example.',
        },
      ],
    },
  };

  console.log('Invoking Tester Node...\n');
  const result = await testerNode(mockState);

  if (result.testerOutput) {
    const t = result.testerOutput;
    console.log('\n=== TEST PLAN ===');
    console.log(`Framework:   ${t.testFramework}`);
    console.log(`Output File: ${t.testFile}`);
    console.log(`Summary:     ${t.summary}`);

    console.log(`\nUnit Tests (${t.unitTests.length}):`);
    t.unitTests.forEach((tc, i) => console.log(`  [${i + 1}] ${tc.name}`));

    console.log(`\nIntegration Tests (${t.integrationTests.length}):`);
    t.integrationTests.forEach((tc, i) => console.log(`  [${i + 1}] ${tc.name}`));

    console.log(`\nEdge Cases (${t.edgeCases.length}):`);
    t.edgeCases.forEach((ec, i) =>
      console.log(`  [${i + 1}] [${ec.category.toUpperCase()}] ${ec.description}`)
    );

    console.log('\nCoverage Estimate:');
    const cov = t.coverageEstimate;
    console.log(`  Statements: ${cov.statements}%`);
    console.log(`  Branches:   ${cov.branches}%`);
    console.log(`  Functions:  ${cov.functions}%`);
    console.log(`  Lines:      ${cov.lines}%`);
    if (cov.uncoveredAreas.length) {
      console.log(`  Uncovered:  ${cov.uncoveredAreas.join(', ')}`);
    }

    const fa = t.failureAnalysis;
    if (fa.likelyFailures.length || fa.blockers.length) {
      console.log('\nFailure Analysis:');
      fa.likelyFailures.forEach(f =>
        console.log(`  ⚠ "${f.testName}": ${f.reason}\n    Fix: ${f.fix}`)
      );
      fa.blockers.forEach(b => console.log(`  🚫 Blocker: ${b}`));
    }
  } else {
    console.log(result);
  }
};

testTester();
