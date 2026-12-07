import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallProjectMemory } from '../../memory/memory.service.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';
import { trimContext } from '../../utils/promptSafety.js';

// ─── Schema ───────────────────────────────────────────────────────────────────

const architectSchema = z.object({
  folderStructure: z
    .string()
    .describe('A markdown code block showing the recommended folder/file structure for the project changes.'),
  apiDesign: z
    .string()
    .describe('A markdown table or list documenting proposed REST API endpoints (method, path, description, request/response).'),
  databaseSchema: z
    .string()
    .describe('A markdown code block or table describing the proposed MongoDB collections and their fields.'),
  classDiagram: z
    .string()
    .describe('A Mermaid classDiagram block (```mermaid) representing the main classes and their relationships.'),
  sequenceDiagram: z
    .string()
    .describe('A Mermaid sequenceDiagram block (```mermaid) illustrating the main request/response flow or interaction sequence.'),
});

// ─── Safe output normalizer ───────────────────────────────────────────────────

/**
 * Safely normalizes LLM output into a validated architect schema object.
 * Handles:
 *   1. Already a plain object  → use directly
 *   2. Serialized JSON string  → parse once
 *   3. JSON wrapped in ```json fences → strip fence, parse once
 *   4. Malformed JSON          → return controlled error object
 */
export const parseArchitectOutput = (raw) => {
  console.log('[Architect] Output type before parse:', typeof raw);

  // Case 1: already an object (withStructuredOutput worked correctly)
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    console.log('[Architect] Output already an object — using directly.');
    return architectSchema.parse(raw);
  }

  if (typeof raw !== 'string') {
    throw new Error(`Unexpected architect output type: ${typeof raw}`);
  }

  console.log('[Architect] Raw string (first 200 chars):', raw.slice(0, 200));

  // Case 3: strip ```json ... ``` or ``` ... ``` fences
  let jsonStr = raw.trim();
  const fenceMatch = jsonStr.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/);
  if (fenceMatch) {
    jsonStr = fenceMatch[1].trim();
    console.log('[Architect] Stripped JSON code fence.');
  }

  // Case 2 / Case 4: parse once
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (e) {
    throw new Error(`Architect output is not valid JSON: ${e.message}`);
  }

  return architectSchema.parse(parsed);
};

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * Architect Agent Node
 * Uses the plan and repository analysis from prior nodes to generate
 * architectural design artifacts in Markdown. Does NOT write code.
 */
export const architectNode = async (state) => {
  console.log('[Node] Architect executing...');

  try {
    // 1. Validate required context
    if (!state.plan || !state.plan.overview) {
      console.warn('[Architect Warning] No plan found in state. Skipping.');
      return { currentStep: 'Architect skipped' };
    }

    // 2. Pull additional project memory via RAG for broader context
    let ragContext = '';
    if (state.projectId) {
      try {
        const contextDocs = await recallProjectMemory(
          state.projectId,
          `${state.plan.overview} architecture design patterns API endpoints database schema`,
          6
        );
        if (contextDocs && contextDocs.length > 0) {
          ragContext = contextDocs.map(doc =>
            `[File: ${doc.metadata.filepath || 'unknown'}]\n${doc.pageContent}`
          ).join('\n\n---\n\n');
        }
      } catch (_) {
        console.warn('[Architect] Could not fetch RAG context. Proceeding without it.');
      }
    }

    // 3. Serialize the plan and repository analysis for the prompt
    const planJson = JSON.stringify(state.plan, null, 2);
    const analysisJson = JSON.stringify(state.repositoryAnalysis || {}, null, 2);

    // 4. Build prompt
    const systemPrompt = new SystemMessage(`
      You are the elite Architect Agent of the AutoDev AI ecosystem.
      You receive a structured development plan and the repository analysis, then generate 
      high-quality architectural design artifacts in Markdown format.
      
      CRITICAL INSTRUCTIONS:
      1. You must ONLY output the structured JSON containing Markdown strings.
      2. Do NOT write any source code or implementation logic. Your role is design and architecture only.
      3. All diagrams (classDiagram, sequenceDiagram) MUST use valid Mermaid syntax inside fenced code blocks.
      4. The API design should be well-structured and REST-compliant.
      5. The database schema should reflect MongoDB collections with clear field names and types.
      
      === DEVELOPMENT PLAN ===
      ${planJson}
      
      === REPOSITORY ANALYSIS ===
      ${analysisJson}
      
      === ADDITIONAL PROJECT CONTEXT (via RAG) ===
      ${trimContext(ragContext || 'No additional context available.', 12000)}
    `);

    const userPrompt = new HumanMessage(
      'Generate the complete architectural design based on the plan and repository context provided.'
    );

    // 5. Invoke the model with retry, fallback & deterministic caching
    const rawResult = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: architectSchema,
      schemaOptions: { method: 'functionCalling' },
      temperature: 0.3,
      operationName: 'Architect',
      useCache: true,
      executionId: state.threadId || null,
      agentName: 'Architect',
    });

    // 7. Normalize + validate (handles object, string, or fenced string from Gemini)
    const architectureResult = parseArchitectOutput(rawResult);

    console.log('[Architect] Successfully parsed architect output.');

    // 8. Return the updated state
    return {
      architecture: architectureResult,
      currentStep: 'Architect completed',
      status: 'in_progress',
    };

  } catch (error) {
    console.error('[Architect Error]:', error.message);
    return {
      success: false,
      currentStep: 'Architect failed',
      status: 'failed',
      error: `Architect failed: ${error.message}`,
      errorNode: 'Architect',
    };
  }
};
