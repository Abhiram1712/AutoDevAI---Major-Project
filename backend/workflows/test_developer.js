import { developerNode } from './nodes/developer.js';
import { HumanMessage } from '@langchain/core/messages';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testDeveloper = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the developer agent.');
    return;
  }

  // Mock state simulating what the Planner and Analyzer would have populated
  const mockState = {
    projectId: 'test_project_id',
    repositoryId: null, // No real repo needed for this test
    messages: [
      new HumanMessage('Add a rate limiter middleware to all API routes using express-rate-limit.')
    ],
    plan: {
      overview: 'Add rate limiting to the Express backend to prevent API abuse.',
      subtasks: [
        'Install express-rate-limit package',
        'Create a reusable rate limiter middleware in backend/middlewares/',
        'Apply the middleware globally in backend/app.js',
      ],
    },
    repositoryAnalysis: {
      framework: 'Express',
      language: 'JavaScript',
      architecture: 'Clean Architecture (Controller → Service → Model)',
      dependencies: ['express', 'mongoose', 'jsonwebtoken'],
      entryPoints: ['backend/server.js', 'backend/app.js'],
    },
    architecture: {
      apiDesign: '',
      databaseSchema: '',
    },
    toolResults: [],
    developerOutput: {
      summary: '',
      reasoning: '',
      confidence: 0,
      filesToModify: [],
      newFiles: [],
      patches: [],
    },
  };

  console.log('Invoking Developer Node...\n');
  const result = await developerNode(mockState);

  console.log('\n--- Developer Output ---');
  if (result.developerOutput) {
    const o = result.developerOutput;
    console.log(`Summary: ${o.summary}`);
    console.log(`Confidence: ${o.confidence}`);
    console.log(`New Files (${o.newFiles.length}):`);
    o.newFiles.forEach(f => console.log(`  - ${f.path}: ${f.description}`));
    console.log(`Files to Modify (${o.filesToModify.length}):`);
    o.filesToModify.forEach(f => console.log(`  - ${f.path}: ${f.description}`));
    console.log(`Patches (${o.patches.length}):`);
    o.patches.forEach(p => console.log(`  - ${p.filePath}: ${p.description}`));
  } else {
    console.log(result);
  }
};

testDeveloper();
