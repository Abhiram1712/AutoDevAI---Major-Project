import { documentationNode, approveAndWriteDocs } from './nodes/documentation.js';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testDocumentation = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the documentation agent.');
    return;
  }

  // Mock state with full pipeline outputs from prior agents
  const mockState = {
    projectId: 'test_project_id',
    repositoryId: null,
    plan: {
      overview: 'Build a production-ready AI-powered software engineering assistant named AutoDev AI.',
      subtasks: [
        'Set up Express + MongoDB backend with clean architecture',
        'Implement JWT authentication',
        'Create LangGraph workflow with 7 specialized agents',
        'Integrate ChromaDB for vector memory',
        'Build an MCP server exposing AI tools',
      ],
    },
    repositoryAnalysis: {
      framework: 'Express + React (Vite)',
      language: 'JavaScript (ESM)',
      architecture: 'Clean Architecture (Controller → Service → Model) + LangGraph Agent Pipeline',
      dependencies: ['express', 'mongoose', 'langchain', '@langchain/langgraph', 'chromadb', 'react', 'tailwindcss'],
      entryPoints: ['backend/server.js', 'frontend/src/main.jsx'],
    },
    architecture: {
      folderStructure: '```\nbackend/\n  agents/\n  controllers/\n  services/\n  models/\n  workflows/\n    nodes/\n  mcp/\nfrontend/\n  src/\n    pages/\n    components/\n```',
      apiDesign: '| Method | Path | Description |\n|---|---|---|\n| POST | /api/auth/signup | Register user |\n| POST | /api/auth/login | Authenticate user |',
      databaseSchema: '### User\n- email: String\n- passwordHash: String\n### Project\n- name: String\n- userId: ObjectId',
    },
    developerOutput: {
      summary: 'Implemented rate limiting middleware and applied it globally to all Express routes.',
      newFiles: [{ path: 'backend/middlewares/rateLimiter.middleware.js', description: 'Rate limiter using express-rate-limit.' }],
      filesToModify: [{ path: 'backend/app.js', description: 'Apply rate limiter before routes.' }],
    },
    reviewOutput: {
      verdict: 'approved_with_changes',
      issues: [{ severity: 'minor', title: 'Hardcoded RATE_LIMIT_MAX fallback', file: 'rateLimiter.middleware.js' }],
    },
    testerOutput: {
      summary: 'Generated 4 unit tests and 2 integration tests for the rate limiter middleware.',
      coverageEstimate: { lines: 85 },
    },
  };

  console.log('Invoking Documentation Node...\n');
  const result = await documentationNode(mockState);

  if (result.documentationOutput) {
    const d = result.documentationOutput;
    console.log('\n=== DOCUMENTATION GENERATED ===');
    console.log(`Summary: ${d.summary}\n`);

    const docs = [d.readme, d.apiDocs, d.architectureSummary, d.installationGuide, d.developerGuide];
    docs.forEach(doc => {
      console.log(`📄 ${doc.title} → ${doc.filename}`);
      console.log(`   ${doc.description}`);
      console.log(`   Content length: ${doc.content.length} chars\n`);
    });

    // Demonstrate the approval-gated write (COMMENTED OUT — requires real directory)
    // To actually write files, uncomment and provide a real base path:
    //
    // console.log('\n--- Writing docs to disk (after approval) ---');
    // const writeResults = await approveAndWriteDocs(d, 'C:/Projects/Major Project');
    // writeResults.forEach(r => console.log(`  ${r.success ? '✓' : '✗'} ${r.document}: ${r.filePath}`));
  } else {
    console.log(result);
  }
};

testDocumentation();
