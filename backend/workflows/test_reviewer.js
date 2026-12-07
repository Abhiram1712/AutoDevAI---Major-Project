import { reviewerNode } from './nodes/reviewer.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testReviewer = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the reviewer agent.');
    return;
  }

  // Mock state with a pre-filled developerOutput containing intentional issues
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
      summary: 'Created a rate limiter middleware and applied it globally in app.js.',
      reasoning: 'Used express-rate-limit with a fixed window of 15 minutes, 100 requests max.',
      confidence: 0.88,
      filesToModify: [
        { path: 'backend/app.js', description: 'Apply the rate limiter as global middleware before routes.' },
      ],
      newFiles: [
        {
          path: 'backend/middlewares/rateLimiter.middleware.js',
          description: 'Express rate limiter middleware using express-rate-limit.',
          content: `import rateLimit from 'express-rate-limit';

// TODO: move limit values to environment variables
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
});

// NOTE: no per-route limits defined; all routes share the same limiter
export default limiter;
`,
        },
      ],
      patches: [
        {
          filePath: 'backend/app.js',
          originalSnippet: "app.use('/api/auth', authRoutes);",
          replacementSnippet: "app.use(limiter);\napp.use('/api/auth', authRoutes);",
          description: 'Apply global rate limiter before all API routes.',
        },
      ],
    },
  };

  console.log('Invoking Reviewer Node...\n');
  const result = await reviewerNode(mockState);

  if (result.reviewOutput) {
    const r = result.reviewOutput;
    console.log('\n=== REVIEW RESULT ===');
    console.log(`Verdict:    ${r.verdict}`);
    console.log(`Confidence: ${r.confidence}`);
    console.log(`Summary:    ${r.summary}`);

    if (r.issues.length > 0) {
      console.log(`\nIssues (${r.issues.length}):`);
      r.issues.forEach((issue, i) => {
        console.log(`\n  [${i + 1}] [${issue.severity.toUpperCase()}] ${issue.category} — ${issue.title}`);
        console.log(`      File: ${issue.file}${issue.lineNumber ? `, Line ~${issue.lineNumber}` : ''}`);
        console.log(`      Problem: ${issue.description}`);
        console.log(`      Fix:     ${issue.recommendation}`);
      });
    }

    if (r.positives.length > 0) {
      console.log('\nPositives:');
      r.positives.forEach(p => console.log(`  ✓ ${p}`));
    }
  } else {
    console.log(result);
  }
};

testReviewer();
