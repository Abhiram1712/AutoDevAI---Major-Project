import { z } from 'zod';
import { ChatOpenAI } from '@langchain/openai';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';

// Input schema
export const reviewCodeSchema = {
  code: z.string().describe('The source code to review.'),
  language: z.string().optional().describe('The programming language (e.g., javascript, python). Default: javascript.'),
  context: z.string().optional().describe('Optional context about the file purpose or what the code is supposed to do.'),
};

/**
 * MCP Tool: review_code
 * Performs a detailed code review covering correctness, security, performance, and best practices.
 * Returns a structured Markdown review report.
 */
export const reviewCodeTool = async ({ code, language = 'javascript', context = '' }) => {
  const llm = new ChatOpenAI({ modelName: 'gpt-4o', temperature: 0.2 });

  const systemPrompt = new SystemMessage(`
    You are a senior software engineer conducting a professional code review.
    Analyze the provided ${language} code and generate a structured Markdown review report.
    
    Your review must cover the following sections:
    ## Summary
    A brief 2-3 sentence overview of the code's purpose and overall quality.
    
    ## Issues Found
    List each issue with:
    - **Severity**: Critical / Major / Minor / Suggestion
    - **Line (approx)**: Line number or range if known
    - **Description**: Clear explanation of the problem
    - **Recommendation**: How to fix it
    
    ## Security Concerns
    List any security vulnerabilities (e.g., injection, auth bypass, data leaks).
    
    ## Performance Notes
    Identify any bottlenecks, N+1 queries, or inefficiencies.
    
    ## Best Practices
    Note any violations of coding standards, naming conventions, or design patterns.
    
    ## Verdict
    One of: ✅ Approved | ⚠️ Approved with Changes | ❌ Needs Rework
    
    CRITICAL INSTRUCTIONS:
    1. Output ONLY the structured Markdown report. No preamble.
    2. Be specific — reference the code directly when possible.
    3. If the code is clean, say so clearly.
    
    ${context ? `=== CONTEXT ===\n${context}` : ''}
  `);

  const userPrompt = new HumanMessage(`Review the following ${language} code:\n\n\`\`\`${language}\n${code}\n\`\`\``);

  const response = await llm.invoke([systemPrompt, userPrompt]);

  return {
    content: [{ type: 'text', text: response.content }],
  };
};
