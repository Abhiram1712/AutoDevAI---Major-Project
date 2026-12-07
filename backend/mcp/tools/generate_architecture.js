import { z } from 'zod';
import { architectNode } from '../../workflows/nodes/architect.js';

// Input schema
export const generateArchitectureSchema = {
  projectId: z.string().describe('The MongoDB project ID.'),
  planOverview: z.string().describe('A high-level description of the feature or change to design.'),
  subtasks: z.array(z.string()).optional().describe('Optional list of subtasks from the planner.'),
  repositoryAnalysis: z.object({
    framework: z.string(),
    language: z.string(),
    architecture: z.string(),
    dependencies: z.array(z.string()),
    entryPoints: z.array(z.string()),
  }).optional().describe('Optional repository analysis from the analyzer tool.'),
};

/**
 * MCP Tool: generate_architecture
 * Generates folder structure, API design, database schema, class diagram,
 * and sequence diagram in Markdown. No code is generated.
 */
export const generateArchitectureTool = async ({ projectId, planOverview, subtasks = [], repositoryAnalysis = null }) => {
  const state = {
    projectId,
    plan: { overview: planOverview, subtasks },
    repositoryAnalysis: repositoryAnalysis || { framework: '', language: '', architecture: '', dependencies: [], entryPoints: [] },
    architecture: { folderStructure: '', apiDesign: '', databaseSchema: '', classDiagram: '', sequenceDiagram: '' },
  };

  const result = await architectNode(state);

  if (!result.architecture) {
    return {
      content: [{ type: 'text', text: 'Architecture generation failed.' }],
      isError: true,
    };
  }

  const { folderStructure, apiDesign, databaseSchema, classDiagram, sequenceDiagram } = result.architecture;

  const markdown = [
    '## Folder Structure\n', folderStructure,
    '\n\n## API Design\n', apiDesign,
    '\n\n## Database Schema\n', databaseSchema,
    '\n\n## Class Diagram\n', classDiagram,
    '\n\n## Sequence Diagram\n', sequenceDiagram,
  ].join('');

  return {
    content: [{ type: 'text', text: markdown }],
  };
};
