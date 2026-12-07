import { z } from 'zod';
import { ChatOpenAI } from '@langchain/openai';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallProjectMemory } from '../../memory/memory.service.js';

// Input schema
export const generateApiDocsSchema = {
  projectId: z.string().describe('The MongoDB project ID.'),
  apiOverview: z.string().optional().describe('Optional description of the API (e.g., "REST API for user authentication and project management").'),
};

/**
 * MCP Tool: generate_api_docs
 * Uses RAG to retrieve route and controller context and generates OpenAPI-style Markdown docs.
 */
export const generateApiDocsTool = async ({ projectId, apiOverview = '' }) => {
  // 1. Fetch route/controller context from ChromaDB
  let ragContext = '';
  try {
    const docs = await recallProjectMemory(
      projectId,
      'routes controllers endpoints HTTP GET POST PUT DELETE request response body params',
      8
    );
    if (docs.length > 0) {
      ragContext = docs.map(d => `[${d.metadata.filepath || 'unknown'}]\n${d.pageContent}`).join('\n\n---\n\n');
    }
  } catch (_) {
    ragContext = 'No route/controller context found in vector store.';
  }

  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0.3 });

  const systemPrompt = new SystemMessage(`
    You are a technical documentation expert.
    Your task is to generate professional REST API documentation in Markdown based on the provided route and controller source code context.
    
    Format the docs as follows:
    - Group endpoints by resource (e.g., ## Auth, ## Projects, ## Repositories).
    - For each endpoint, document:
      - HTTP Method + Path (e.g., \`POST /api/auth/signup\`)
      - Description
      - Request Body (JSON schema table)
      - Success Response (status code + example JSON)
      - Error Responses (status codes)
    
    CRITICAL INSTRUCTIONS:
    1. Output ONLY Markdown. No preamble or commentary.
    2. Do NOT invent endpoints that don't exist in the context.
    3. If context is insufficient, document what is available.
    
    === API OVERVIEW ===
    ${apiOverview || 'Not provided.'}
    
    === SOURCE CODE CONTEXT (Routes & Controllers) ===
    ${ragContext}
  `);

  const userPrompt = new HumanMessage('Generate the complete API documentation in Markdown.');

  const response = await llm.invoke([systemPrompt, userPrompt]);

  return {
    content: [{ type: 'text', text: response.content }],
  };
};
