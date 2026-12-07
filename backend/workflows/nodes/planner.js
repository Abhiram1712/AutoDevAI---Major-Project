import { z } from 'zod';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { executeToolsParallel, executeTool } from '../../mcp/tool.executor.js';
import { getAvailableTools } from '../../mcp/tool.registry.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';

// ─── Schema ───────────────────────────────────────────────────────────────────

// Describes a single tool invocation the planner wants to make.
// Use an array of key-value pairs instead of z.record(z.any()) to ensure full compatibility with Gemini JSON Schema.
const toolArgumentSchema = z.object({
  key: z.string().describe('The parameter name/key.'),
  value: z.string().describe('The parameter value as a string or JSON string.'),
});

const toolCallSchema = z.object({
  toolName: z.string().describe('The exact name of the MCP tool to invoke.'),
  args: z.array(toolArgumentSchema).describe('The argument key-value pairs to pass to the tool.'),
  runParallel: z.boolean().describe('Whether this tool can run in parallel with others (true), or must run after sequential results (false).'),
});

// Full planner output schema
const planSchema = z.object({
  overview: z
    .string()
    .describe('A high-level overview of the work required to fulfill the user request.'),
  subtasks: z
    .array(z.string())
    .describe('An ordered array of discrete subtasks. Do NOT include code.'),
  toolCalls: z
    .array(toolCallSchema)
    .describe('An ordered list of MCP tool invocations to execute as part of this plan.'),
});

// Helper to convert [{key: 'x', value: 'y'}] to {x: 'y'} or parse JSON values if applicable
const parseToolArgs = (argsArray) => {
  if (!argsArray || !Array.isArray(argsArray)) return {};
  const argsObj = {};
  for (const item of argsArray) {
    if (item && item.key) {
      try {
        argsObj[item.key] = JSON.parse(item.value);
      } catch (_) {
        argsObj[item.key] = item.value;
      }
    }
  }
  return argsObj;
};

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * Planner Agent Node
 * 1. Generates a structured plan (overview + subtasks + toolCalls) using the LLM.
 * 2. Executes the planned tool calls via the Tool Executor (parallel where possible).
 * 3. Stores the aggregated tool results back into the state for downstream agents.
 */
export const plannerNode = async (state) => {
  console.log('[Agent: Planner] [Status: started]');

  try {
    // 1. List available tools so the LLM knows what it can invoke
    const availableTools = getAvailableTools();

    const systemPrompt = new SystemMessage(`
      You are the elite Planner Agent of the AutoDev AI ecosystem.
      Your job is to:
      1. Read the user's request and produce a structured plan (overview + subtasks).
      2. Decide which MCP tools to invoke as part of this plan, and in what order.
      
      Available MCP tools you may invoke:
      ${availableTools.map(t => `  - ${t}`).join('\n')}
      
      Tool guidance:
      - "analyze_repository": Use when the user wants to understand an existing codebase. Requires projectId + repositoryId.
      - "generate_architecture": Use when planning a new feature or module. Requires projectId + planOverview.
      - "generate_readme": Use when the user requests documentation.
      - "generate_tests": Use when tests are needed for a specific file.
      - "generate_api_docs": Use when API documentation is requested.
      - "review_code": Use when code needs to be reviewed.
      
      Set "runParallel: true" for tool calls that don't depend on each other's results.
      Set "runParallel: false" for sequential/dependent calls.
      
      CRITICAL INSTRUCTIONS:
      1. Output ONLY the structured JSON.
      2. Do NOT write any source code or file contents.
      3. Only include toolCalls that are truly relevant to the user's request.
      4. If no tools are relevant, return an empty toolCalls array.
      5. Always use exact tool names from the list above.
    `);

    const messages = [systemPrompt, ...state.messages];

    // 2. Generate the plan with retry, exponential backoff & model fallback
    console.log('[Planner] Generating plan via LLM...');
    const planResult = await executeLLMCallWithFallback({
      messages,
      schema: planSchema,
      temperature: 0.2,
      operationName: 'Planner',
      executionId: state.threadId || null,
      agentName: 'Planner',
    });
    console.log(`[Planner] Plan generated: ${planResult.subtasks.length} subtasks, ${planResult.toolCalls.length} tool calls.`);

    // 4. Execute tool calls from the plan
    let toolResults = [];

    if (planResult.toolCalls && planResult.toolCalls.length > 0) {
      const parallelCalls = planResult.toolCalls.filter(tc => tc.runParallel);
      const sequentialCalls = planResult.toolCalls.filter(tc => !tc.runParallel);

      // Run parallel calls first
      if (parallelCalls.length > 0) {
        console.log(`[Planner] Running ${parallelCalls.length} parallel tool call(s)...`);
        const parallelResults = await executeToolsParallel(
          parallelCalls.map(tc => ({
            name: tc.toolName,
            args: parseToolArgs(tc.args),
            options: { threadId: state.threadId },
          }))
        );
        toolResults = toolResults.concat(parallelResults);
      }

      // Run sequential calls in order
      for (const tc of sequentialCalls) {
        console.log(`[Planner] Running sequential tool call: ${tc.toolName}...`);
        const result = await executeTool(tc.toolName, parseToolArgs(tc.args), { threadId: state.threadId });
        toolResults.push(result);
      }
    }

    // 5. Return updated state
    console.log('[Agent: Planner] [Status: completed]');
    return {
      plan: { overview: planResult.overview, subtasks: planResult.subtasks },
      toolResults,
      currentStep: 'Planner completed',
      status: 'in_progress',
    };

  } catch (error) {
    console.log(`[Agent: Planner] [Status: failed] Error: ${error.message}`);
    return {
      success: false,
      currentStep: 'Planner failed',
      status: 'failed',
      error: `Planner failed: ${error.message}`,
      errorNode: 'Planner',
    };
  }
};
