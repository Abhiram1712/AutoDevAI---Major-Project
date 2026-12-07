import { z } from 'zod';
import { ChatOpenAI } from '@langchain/openai';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory } from '../../memory/memory.service.js';

// Input schema
export const generateTestsSchema = {
  projectId: z.string().describe('The MongoDB project ID.'),
  repositoryId: z.string().describe('The MongoDB repository ID.'),
  targetFile: z.string().describe('The relative path of the file to generate tests for (e.g., services/auth.service.js).'),
  testFramework: z.string().optional().describe('The test framework to use (default: Jest).'),
};

/**
 * MCP Tool: generate_tests
 * Uses RAG to retrieve the source file context and generates unit test stubs.
 */
export const generateTestsTool = async ({ projectId, repositoryId, targetFile, testFramework = 'Jest' }) => {
  // 1. Fetch relevant source code via RAG
  let sourceContext = '';
  try {
    const docs = await recallRepositoryMemory(
      projectId,
      repositoryId,
      `${targetFile} functions exports methods`,
      6
    );
    if (docs.length > 0) {
      sourceContext = docs
        .filter(d => d.metadata.filepath && d.metadata.filepath.includes(targetFile.replace(/\//g, '\\')))
        .map(d => d.pageContent)
        .join('\n\n');
    }
    if (!sourceContext) {
      // Fallback: use all retrieved docs as broad context
      sourceContext = docs.map(d => `[${d.metadata.filepath}]\n${d.pageContent}`).join('\n\n');
    }
  } catch (err) {
    sourceContext = 'Could not retrieve source file from vector store.';
  }

  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0.2 });

  const systemPrompt = new SystemMessage(`
    You are a senior software engineer specializing in test automation.
    Generate comprehensive unit tests for the provided source code.
    
    CRITICAL INSTRUCTIONS:
    1. Use ${testFramework} syntax (describe, it/test, expect).
    2. Cover happy paths, edge cases, and error handling.
    3. Mock all external dependencies (database, API calls, file system).
    4. Use modern async/await patterns.
    5. Output ONLY the test file code — no explanations.
    
    === SOURCE CODE CONTEXT ===
    File: ${targetFile}
    ${sourceContext}
  `);

  const userPrompt = new HumanMessage(`Generate a complete test file for: ${targetFile}`);

  const response = await llm.invoke([systemPrompt, userPrompt]);

  return {
    content: [{ type: 'text', text: response.content }],
  };
};
