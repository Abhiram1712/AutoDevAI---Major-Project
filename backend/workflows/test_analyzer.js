import { repositoryAnalyzerNode } from './nodes/analyzer.js';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' }); // Adjust path based on where you run this from

const testAnalyzer = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the analyzer.');
    return;
  }

  // To truly test RAG, we would need a valid projectId and repositoryId that have been embedded into Chroma.
  // For the sake of this mock execution, if no vectors exist, it will fallback gracefully.
  const mockState = {
    projectId: 'mock_project_id',
    repositoryId: 'mock_repo_id',
    repositoryAnalysis: { framework: '', language: '', architecture: '', dependencies: [], entryPoints: [] },
  };

  console.log('Invoking Repository Analyzer Node...\n');
  const result = await repositoryAnalyzerNode(mockState);
  
  console.log('\n--- Analyzer Result ---');
  if (result.repositoryAnalysis) {
    console.log(JSON.stringify(result.repositoryAnalysis, null, 2));
  } else {
    console.log(result);
  }
};

testAnalyzer();
