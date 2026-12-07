import { z } from 'zod';
import { ChatOpenAI } from '@langchain/openai';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallProjectMemory } from '../../memory/memory.service.js';

// Input schema
export const generateReadmeSchema = {
  projectId: z.string().describe('The MongoDB project ID.'),
  projectName: z.string().describe('The name of the project.'),
  description: z.string().describe('A brief description of what the project does.'),
  repositoryAnalysis: z.object({
    framework: z.string(),
    language: z.string(),
    architecture: z.string(),
    dependencies: z.array(z.string()),
    entryPoints: z.array(z.string()),
  }).optional().describe('Optional structured repository analysis to enrich the README.'),
};

/**
 * MCP Tool: generate_readme
 * Generates a complete, professional README.md in Markdown for the project.
 */
export const generateReadmeTool = async ({ projectId, projectName, description, repositoryAnalysis = null }) => {
  // Optional: Augment with RAG context
  let ragContext = '';
  try {
    const docs = await recallProjectMemory(projectId, 'project overview setup installation usage features', 5);
    if (docs.length > 0) {
      ragContext = docs.map(d => d.pageContent).join('\n\n---\n\n');
    }
  } catch (_) {
    // Gracefully skip if ChromaDB unavailable
  }

  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0.4 });

  const systemPrompt = new SystemMessage(`
    You are a technical writer. Generate a complete, professional README.md for a software project.
    The README must include the following sections in order:
    - Project Title with a short tagline
    - Description
    - Features
    - Tech Stack
    - Folder Structure (if available from analysis)
    - Installation & Setup
    - Usage / Running Locally
    - API Overview (if available)
    - Contributing
    - License

    Output ONLY the raw Markdown. Do not wrap in code fences. Do not add commentary.
    
    === PROJECT INFO ===
    Name: ${projectName}
    Description: ${description}
    
    === TECH STACK / ANALYSIS ===
    ${repositoryAnalysis ? JSON.stringify(repositoryAnalysis, null, 2) : 'Not provided.'}
    
    === ADDITIONAL CONTEXT (via RAG) ===
    ${ragContext || 'Not available.'}
  `);

  const userPrompt = new HumanMessage('Generate the complete README.md for this project.');

  const response = await llm.invoke([systemPrompt, userPrompt]);

  return {
    content: [{ type: 'text', text: response.content }],
  };
};
