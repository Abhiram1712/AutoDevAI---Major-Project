import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory, recallProjectMemory } from '../../memory/memory.service.js';
import { executeTool } from '../../mcp/tool.executor.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';

// ─── Output Schema ────────────────────────────────────────────────────────────

const documentSchema = z.object({
  title: z.string().describe('The document title (e.g., "README", "API Reference").'),
  filename: z.string().describe('The suggested filename with path (e.g., "README.md", "docs/api.md").'),
  content: z.string().describe('The complete Markdown content of the document.'),
  description: z.string().describe('A one-line description of what this document covers.'),
});

const documentationOutputSchema = z.object({
  summary: z.string().describe('A brief summary of all documentation generated.'),
  readme: documentSchema.describe('The main project README.md.'),
  apiDocs: documentSchema.describe('REST API reference documentation.'),
  architectureSummary: documentSchema.describe('High-level architecture overview document.'),
  installationGuide: documentSchema.describe('Step-by-step installation and environment setup guide.'),
  developerGuide: documentSchema.describe('Developer-focused guide covering contribution, structure, and patterns.'),
});

/**
 * Robust parser for documentation LLM responses that cleanly handles both JavaScript objects
 * and raw string responses without corrupting nested Markdown or code fences.
 * @param {any} rawResponse - The output from the LLM or structured output pipeline
 * @returns {object} The validated documentation object
 */
export const parseDocumentationResponse = (rawResponse) => {
  if (!rawResponse) {
    throw new Error('Received empty response from Documentation LLM');
  }

  // 1. If already an object matching the schema
  if (typeof rawResponse === 'object' && !Array.isArray(rawResponse)) {
    // If wrapped in a { raw, parsed } structure and parsed is available
    if (rawResponse.parsed && typeof rawResponse.parsed === 'object') {
      return documentationOutputSchema.parse(rawResponse.parsed);
    }
    // If it has the expected top-level fields directly
    if (rawResponse.summary && rawResponse.readme) {
      return documentationOutputSchema.parse(rawResponse);
    }
    // If it's a message object with content
    if (rawResponse.content) {
      rawResponse = rawResponse.content;
    }
  }

  // 2. If it is a string (or extracted string content)
  if (typeof rawResponse === 'string') {
    const trimmed = rawResponse.trim();
    // Extract JSON from potential Markdown code fences without corrupting internal escaped quotes/fences
    const jsonString = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```/)?.[1] || trimmed;
    
    try {
      const parsedObj = JSON.parse(jsonString);
      return documentationOutputSchema.parse(parsedObj);
    } catch (parseError) {
      throw new Error(`Documentation JSON parse failed: ${parseError.message} (response type was string, length: ${trimmed.length})`);
    }
  }

  throw new Error(`Unexpected Documentation response type: ${typeof rawResponse}`);
};

// ─── Approval-Gated Writer ────────────────────────────────────────────────────

/**
 * Called AFTER user approval to write all documentation files via MCP write_file.
 * This function is exported separately so the calling layer can gate it behind
 * explicit user confirmation before any file system changes occur.
 *
 * @param {object} documentationOutput - The structured output from documentationNode
 * @param {string} basePath - The root path to write docs into (e.g., "C:/Projects/MyProject")
 * @returns {Promise<Array>} Results from each write_file MCP call
 */
export const approveAndWriteDocs = async (documentationOutput, basePath) => {
  const documents = [
    documentationOutput.readme,
    documentationOutput.apiDocs,
    documentationOutput.architectureSummary,
    documentationOutput.installationGuide,
    documentationOutput.developerGuide,
  ];

  const writeResults = [];

  for (const doc of documents) {
    const filePath = `${basePath}/${doc.filename}`.replace(/\\/g, '/');
    console.log(`[Documentation] Writing approved file: ${filePath}`);

    const result = await executeTool('write_file', { filePath, content: doc.content }, {
      timeout: 10_000,
      maxRetries: 1,
      approved: true,
      threadId: state.threadId,
    });

    writeResults.push({
      document: doc.title,
      filePath,
      success: result.success,
      error: result.error ?? null,
    });
  }

  return writeResults;
};

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * Documentation Agent Node
 *
 * Pipeline:
 * 1. Validate: requires at minimum plan + repository analysis
 * 2. RAG: pull architectural context, existing docs, config files
 * 3. Aggregate all prior agent outputs into a unified context block
 * 4. Generates 5 full Markdown documents in one structured call using functionCalling
 * 5. Return documentationOutput — NO file writes until approveAndWriteDocs() is called
 */
export const documentationNode = async (state) => {
  console.log('[Agent: Documentation] [Status: started]');

  try {
    // ── Step 1: Validate ────────────────────────────────────────────────────
    if (!state.plan?.overview && !state.repositoryAnalysis?.framework) {
      console.warn('[Documentation] Insufficient context. Skipping documentation generation.');
      return { currentStep: 'Documentation skipped' };
    }

    // ── Step 2: RAG Context ─────────────────────────────────────────────────
    console.log('[Documentation] Fetching project context via RAG...');
    let ragContext = 'No additional project context found in vector store.';

    try {
      if (state.projectId) {
        const query = [
          state.plan?.overview ?? '',
          state.repositoryAnalysis?.framework ?? '',
          'setup installation dependencies readme configuration environment',
        ].join(' ');

        const docs = state.repositoryId
          ? await recallRepositoryMemory(state.projectId, state.repositoryId, query, 8)
          : await recallProjectMemory(state.projectId, query, 8);

        if (docs && docs.length > 0) {
          ragContext = docs.map(d =>
            `[File: ${d.metadata?.filepath ?? 'unknown'} | Lang: ${d.metadata?.language ?? 'unknown'}]\n${d.pageContent}`
          ).join('\n\n---\n\n');
        }
      }
    } catch (ragErr) {
      console.warn('[Documentation] RAG retrieval failed:', ragErr.message);
    }

    // ── Step 3: Aggregate all prior agent context ───────────────────────────
    const analysis = state.repositoryAnalysis ?? {};
    const plan = state.plan ?? {};
    const devOutput = state.developerOutput ?? {};
    const reviewOutput = state.reviewOutput ?? {};
    const testerOutput = state.testerOutput ?? {};
    const architecture = state.architecture ?? {};

    const agentContext = `
=== PROJECT PLAN ===
Overview: ${plan.overview ?? 'N/A'}
Subtasks:
${plan.subtasks?.map((t, i) => `  ${i + 1}. ${t}`).join('\n') ?? 'N/A'}

=== REPOSITORY ANALYSIS ===
Framework:    ${analysis.framework ?? 'N/A'}
Language:     ${analysis.language ?? 'N/A'}
Architecture: ${analysis.architecture ?? 'N/A'}
Dependencies: ${analysis.dependencies?.join(', ') ?? 'N/A'}
Entry Points: ${analysis.entryPoints?.join(', ') ?? 'N/A'}

=== ARCHITECTURE DESIGN ===
Folder Structure:
${architecture.folderStructure ?? 'N/A'}
API Design:
${architecture.apiDesign ?? 'N/A'}
Database Schema:
${architecture.databaseSchema ?? 'N/A'}

=== DEVELOPER IMPLEMENTATION SUMMARY ===
${devOutput.summary ?? 'N/A'}
New Files: ${devOutput.newFiles?.map(f => f.path).join(', ') ?? 'None'}
Modified Files: ${devOutput.filesToModify?.map(f => f.path).join(', ') ?? 'None'}

=== CODE REVIEW VERDICT ===
Verdict: ${reviewOutput.verdict ?? 'N/A'}
${reviewOutput.issues?.length ? `Key Issues: ${reviewOutput.issues.slice(0, 3).map(i => i.title).join('; ')}` : 'No major issues found.'}

=== TEST PLAN SUMMARY ===
${testerOutput.summary ?? 'N/A'}
Coverage (Lines): ${testerOutput.coverageEstimate?.lines ?? 'N/A'}%
    `.trim();

    // ── Step 4: LLM Documentation Generation ────────────────────────────────
    console.log('[Documentation] Generating all 5 Markdown documents via LLM...');

    const systemPrompt = new SystemMessage(`
      You are the elite Documentation Agent of the AutoDev AI ecosystem.
      Generate 5 complete, production-quality Markdown documents based on the full project context.
      
      DOCUMENT REQUIREMENTS:
      
      1. **README.md**
         - Project title with tagline
         - Badges (build, coverage, license placeholders)
         - Features list
         - Tech stack table
         - Quick start (3-5 commands max)
         - Link to full docs
      
      2. **docs/api.md** — REST API Reference
         - Group endpoints by resource (## Auth, ## Projects, etc.)
         - For each endpoint: Method + Path, Description, Auth required, Request body, Response example
         - Include error response codes
      
      3. **docs/architecture.md** — Architecture Summary
         - System overview diagram description (Mermaid if possible)
         - Layer breakdown (Controllers → Services → Models)
         - Data flow narrative
         - Key design decisions and rationale
      
      4. **docs/installation.md** — Installation Guide
         - Prerequisites (Node version, MongoDB, ChromaDB)
         - Step-by-step clone → install → configure → run
         - Environment variables table (key, description, example value)
         - Troubleshooting section
      
      5. **docs/developer-guide.md** — Developer Guide
         - Project structure with explanations
         - How to add a new agent/workflow node
         - Coding conventions and naming standards
         - Running tests
         - Contributing workflow (branch, PR, review checklist)
      
      CRITICAL INSTRUCTIONS:
      1. Output ONLY Markdown inside the content fields — no HTML, no JSX.
      2. All 5 documents must be complete — no "TBD" placeholders allowed.
      3. Use tables, code blocks, and headers to maximize readability.
      4. Tailor all content to the actual project described in the context below.
      5. Do NOT write files — only return the structured JSON.
      
      === PROJECT CONTEXT ===
      ${agentContext}
      
      === REPOSITORY CONTEXT (via RAG) ===
      ${ragContext}
    `);

    const userPrompt = new HumanMessage(
      'Generate all 5 complete project documentation files in Markdown.'
    );

    const result = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: documentationOutputSchema,
      schemaOptions: { method: 'functionCalling' },
      temperature: 0.2,
      operationName: 'Documentation',
      executionId: state.threadId || null,
      agentName: 'Documentation',
      invoke: async (runnable) => {
        const rawRes = await runnable.invoke([systemPrompt, userPrompt]);
        return parseDocumentationResponse(rawRes);
      },
    });

    console.log('[Documentation] All 5 documents generated and validated successfully.');
    console.log('[Documentation] ⚠️  Files NOT written. Call approveAndWriteDocs() after user approval.');

    // ── Step 5: Return — NO files written ────────────────────────────────────
    console.log('[Agent: Documentation] [Status: completed]');
    return {
      documentationOutput: result,
      currentStep: 'Documentation completed — pending approval to write files',
      status: 'in_progress',
    };

  } catch (error) {
    console.log(`[Agent: Documentation] [Status: failed] Error: ${error.message}`);
    return { 
      currentStep: 'Documentation failed',
      status: 'failed',
      error: `Documentation failed: ${error.message}`,
      errorNode: 'Documentation',
    };
  }
};
