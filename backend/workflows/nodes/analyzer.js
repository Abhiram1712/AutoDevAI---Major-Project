import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory } from '../../memory/memory.service.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';
import { sanitizeUntrustedContext, UNTRUSTED_DATA_POLICY, trimContext } from '../../utils/promptSafety.js';

// Define the precise schema for the expected JSON output using Zod
const analysisSchema = z.object({
  framework: z.string().describe('The primary web or application framework used (e.g., React, Express, Next.js, Spring). If none, state "None".'),
  language: z.string().describe('The primary programming language(s) used in the repository.'),
  architecture: z.string().describe('A brief description of the overarching architecture (e.g., MVC, Clean Architecture, Monolith, Microservices).'),
  dependencies: z.array(z.string()).describe('An array of the most critical dependencies/libraries used.'),
  entryPoints: z.array(z.string()).describe('An array of the main entry point files (e.g., index.js, main.go, App.jsx, server.js).'),
});

/**
 * Repository Analyzer Agent Node
 * Uses RAG to query ChromaDB for architectural context and extracts a structured analysis.
 */
export const repositoryAnalyzerNode = async (state) => {
  console.log('[Node] Repository Analyzer executing...');

  try {
    // 1. Validate required context
    if (!state.projectId || !state.repositoryId) {
      console.warn('[Analyzer Warning] Missing projectId or repositoryId. Skipping deep analysis.');
      return { currentStep: 'Repository Analyzer skipped' };
    }

    // 2. Perform RAG retrieval to get high-signal context
    console.log('[Node] Fetching repository context from ChromaDB vector store...');
    let contextDocs = [];
    try {
      contextDocs = await recallRepositoryMemory(
        state.projectId,
        state.repositoryId,
        'package.json configuration dependencies architecture main index entry',
        8
      );
    } catch (chromaErr) {
      console.warn('[Analyzer] ChromaDB search error (vector store issue):', chromaErr.message);
      return {
        currentStep: 'Repository Analyzer failed',
        status: 'failed',
        error: `Repository Analyzer: ChromaDB search failed - ${chromaErr.message}`,
        errorNode: 'Analyzer',
      };
    }

    // 3. Compile context into a single string for the prompt
    let contextString = '';
    if (contextDocs && contextDocs.length > 0) {
      contextString = contextDocs.map(doc => 
        `[File: ${doc.metadata.filepath || 'unknown'}]\n${doc.pageContent}`
      ).join('\n\n---\n\n');
    } else {
      contextString = 'No architectural files found in the vector store for this repository. Provide general analysis based on standard repository structures.';
    }

    // 4. Build prompt (trimmed + sanitized)
    const systemPrompt = new SystemMessage(`
      You are the elite Repository Analyzer Agent of the AutoDev AI ecosystem.
      Your responsibility is to analyze the provided source code context extracted from the user's repository via semantic search.
      
      Extract the framework, primary language, architectural pattern, key dependencies, and main entry points.
      
      CRITICAL INSTRUCTIONS:
      1. You must ONLY output the structured JSON.
      2. Base your analysis STRICTLY on the provided context below. If context is limited, provide reasonable defaults (e.g. None).
      3. Do NOT write any source code.
      4. ${UNTRUSTED_DATA_POLICY}
      
      === REPOSITORY CONTEXT ===
      ${sanitizeUntrustedContext(trimContext(contextString, 18000), 'repository_context')}
    `);

    const userPrompt = new HumanMessage("Analyze the repository context and provide the structured JSON overview.");

    // 5. Invoke model with retry, fallback & deterministic caching
    const analysisResult = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: analysisSchema,
      temperature: 0.1,
      operationName: 'Repository Analyzer',
      useCache: true,
      executionId: state.threadId || null,
      agentName: 'Analyzer',
    });

    // 7. Return updated state
    return { 
      repositoryAnalysis: analysisResult, 
      currentStep: 'Repository Analyzer completed',
      status: 'in_progress',
    };

  } catch (error) {
    console.error('[Analyzer Error]:', error.message);
    return {
      success: false,
      currentStep: 'Repository Analyzer failed',
      status: 'failed',
      error: `Repository Analyzer failed: ${error.message}`,
      errorNode: 'Analyzer',
    };
  }
};
