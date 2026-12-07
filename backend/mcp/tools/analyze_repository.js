import { z } from 'zod';
import { repositoryAnalyzerNode } from '../../workflows/nodes/analyzer.js';

// Input schema
export const analyzeRepositorySchema = {
  projectId: z.string().describe('The MongoDB project ID the repository belongs to.'),
  repositoryId: z.string().describe('The MongoDB repository ID to analyze.'),
};

/**
 * MCP Tool: analyze_repository
 * Triggers the Repository Analyzer agent to extract framework, language,
 * architecture, dependencies, and entry points via RAG.
 */
export const analyzeRepositoryTool = async ({ projectId, repositoryId }) => {
  const state = {
    projectId,
    repositoryId,
    repositoryAnalysis: { framework: '', language: '', architecture: '', dependencies: [], entryPoints: [] },
  };

  const result = await repositoryAnalyzerNode(state);

  if (!result.repositoryAnalysis) {
    return {
      content: [{ type: 'text', text: 'Repository analysis failed or was skipped. Ensure the repository has been indexed into ChromaDB first.' }],
      isError: true,
    };
  }

  return {
    content: [{
      type: 'text',
      text: JSON.stringify(result.repositoryAnalysis, null, 2),
    }],
  };
};
