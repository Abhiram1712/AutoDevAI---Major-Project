import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { recallRepositoryMemory, recallProjectMemory } from '../../memory/memory.service.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';

// ─── Output Schema ────────────────────────────────────────────────────────────

const securityFindingSchema = z.object({
  id: z.string().describe('A unique finding ID (e.g., "SEC-001", "SEC-002").'),
  category: z.enum([
    'hardcoded_secret',
    'api_key_exposure',
    'sql_injection',
    'nosql_injection',
    'xss',
    'authentication',
    'authorization',
    'dependency_vulnerability',
    'insecure_configuration',
    'sensitive_data_exposure',
  ]).describe('The OWASP/security category of the finding.'),
  severity: z.enum(['critical', 'high', 'medium', 'low', 'informational'])
    .describe('Risk severity. Critical = exploit immediately, Informational = best practice note.'),
  file: z.string().describe('File path where the vulnerability was found.'),
  lineNumber: z.number().optional().describe('Approximate line number of the vulnerable code.'),
  title: z.string().describe('Short, descriptive title (e.g., "JWT Secret Hardcoded in Source").'),
  description: z.string().describe('Detailed explanation of the vulnerability and its exploitability.'),
  codeSnippet: z.string().optional().describe('The exact vulnerable code snippet.'),
  recommendation: z.string().describe('Specific remediation steps to fix this vulnerability.'),
  cweId: z.string().optional().describe('CWE ID if applicable (e.g., "CWE-89" for SQL Injection).'),
  confidence: z.number().min(0).max(1)
    .describe('Confidence in this finding from 0.0 (possible FP) to 1.0 (confirmed vulnerability).'),
});

const dependencyRiskSchema = z.object({
  package: z.string().describe('The npm package name.'),
  installedVersion: z.string().optional().describe('The version detected in package.json or code.'),
  risk: z.enum(['critical', 'high', 'medium', 'low']).describe('Risk level of this dependency.'),
  reason: z.string().describe('Why this dependency is risky (known CVE, deprecated, etc.).'),
  recommendation: z.string().describe('What to do — update, replace, or remove.'),
});

const securityOutputSchema = z.object({
  riskScore: z.number().min(0).max(10)
    .describe('Overall security risk score from 0 (clean) to 10 (critically vulnerable).'),
  verdict: z.enum(['secure', 'needs_attention', 'insecure', 'critical_risk'])
    .describe('Overall security verdict for this code change.'),
  summary: z.string().describe('Executive summary of the security assessment.'),
  findings: z.array(securityFindingSchema)
    .describe('All security findings ordered by severity (critical first).'),
  dependencyRisks: z.array(dependencyRiskSchema)
    .describe('Risky dependencies detected in the code or imports.'),
  attackSurface: z.array(z.string())
    .describe('List of exposed attack surface points (e.g., "Unauthenticated POST /api/users").'),
  positives: z.array(z.string())
    .describe('Security best practices correctly implemented in the code.'),
  immediateActions: z.array(z.string())
    .describe('Ordered list of actions to take immediately before merging (critical/high only).'),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const serializeCodeForSecurityScan = (devOutput) => {
  const sections = [];

  if (devOutput.newFiles?.length) {
    sections.push('=== NEW FILES ===');
    devOutput.newFiles.forEach(f =>
      sections.push(`\n--- ${f.path} ---\n${f.content}`)
    );
  }

  if (devOutput.patches?.length) {
    sections.push('\n=== PATCHES (replacement snippets) ===');
    devOutput.patches.forEach(p =>
      sections.push(`\n--- ${p.filePath} ---\n${p.replacementSnippet}`)
    );
  }

  if (devOutput.filesToModify?.length) {
    sections.push('\n=== FILES TO MODIFY (descriptions) ===');
    devOutput.filesToModify.forEach(f =>
      sections.push(`- ${f.path}: ${f.description}`)
    );
  }

  return sections.join('\n') || 'No concrete code available for scanning.';
};

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * Security Agent Node
 *
 * Pipeline:
 * 1. Validate developerOutput has code to scan
 * 2. RAG — pull auth, config, and env context from existing codebase
 * 3. Build a comprehensive prompt with all OWASP categories mandated
 * 4. GPT-4o structured scan with CWE mapping, risk score, and remediation
 * 5. Return securityOutput — NO repository changes
 */
export const securityNode = async (state) => {
  console.log('[Agent: Security] [Status: started]');

  try {
    // ── Step 1: Validate ────────────────────────────────────────────────────
    const devOutput = state.developerOutput;

    if (!devOutput?.summary && !devOutput?.newFiles?.length && !devOutput?.patches?.length) {
      console.warn('[Security] No developer output to scan. Skipping.');
      return {
        securityOutput: {
          riskScore: 0,
          verdict: 'secure',
          summary: 'No code was generated by the Developer Agent. Nothing to scan.',
          findings: [],
          dependencyRisks: [],
          attackSurface: [],
          positives: ['No code changes = no new attack surface.'],
          immediateActions: [],
        },
        currentStep: 'Security skipped',
      };
    }

    // ── Step 2: RAG — pull auth, config, env context ─────────────────────────
    console.log('[Security] Fetching authentication and configuration context via RAG...');
    let ragContext = 'No existing auth/config patterns found in vector store.';

    try {
      const query = [
        state.plan?.overview ?? '',
        'authentication authorization JWT secret key environment variable middleware validation sanitize',
      ].join(' ');

      const docs = state.repositoryId
        ? await recallRepositoryMemory(state.projectId, state.repositoryId, query, 6)
        : await recallProjectMemory(state.projectId, query, 6);

      if (docs && docs.length > 0) {
        ragContext = docs.map(d =>
          `[File: ${d.metadata.filepath ?? 'unknown'} | Lang: ${d.metadata.language ?? 'unknown'}]\n${d.pageContent}`
        ).join('\n\n---\n\n');
      }
    } catch (ragErr) {
      console.warn('[Security] RAG retrieval failed:', ragErr.message);
    }

    // ── Step 3: Serialize code under scan ────────────────────────────────────
    const codeToScan = serializeCodeForSecurityScan(devOutput);
    const techStack = state.repositoryAnalysis
      ? `Framework: ${state.repositoryAnalysis.framework}, Language: ${state.repositoryAnalysis.language}, Dependencies: ${state.repositoryAnalysis.dependencies?.join(', ')}`
      : 'Unknown stack';

    // ── Step 4: LLM Security Scan ─────────────────────────────────────────────
    console.log('[Security] Running structured security scan via LLM...');

    const systemPrompt = new SystemMessage(`
      You are the elite Security Agent of the AutoDev AI ecosystem — an OWASP-certified application security expert.
      Perform a comprehensive security analysis of the provided code changes.
      
      You MUST analyze for ALL of the following vulnerability classes:
      
      1. **Hardcoded Secrets** (CWE-798)
         - API keys, tokens, passwords, private keys embedded directly in source code
         - .env values accidentally logged or returned in responses
      
      2. **API Key Exposure** (CWE-312)  
         - Keys passed in query strings, logged, or stored insecurely
         - Missing key rotation mechanisms
      
      3. **SQL/NoSQL Injection** (CWE-89, CWE-943)
         - Unsanitized user input in queries
         - MongoDB operator injection ($where, $gt in user-controlled fields)
         - Missing parameterized queries
      
      4. **Cross-Site Scripting (XSS)** (CWE-79)
         - Reflected or stored XSS via unsanitized output
         - Missing Content-Security-Policy headers
         - Dangerous use of innerHTML or dangerouslySetInnerHTML
      
      5. **Authentication Issues** (CWE-287, CWE-384)
         - Missing authentication on sensitive routes
         - Weak session management
         - JWT algorithm confusion (alg: none)
         - Missing token expiry or rotation
      
      6. **Authorization Issues** (CWE-285, CWE-639)
         - Missing ownership checks (IDOR vulnerabilities)
         - Privilege escalation paths
         - Insecure direct object references
      
      7. **Dependency Vulnerabilities**
         - Known vulnerable package versions
         - Deprecated or abandoned packages
         - Packages with excessive permissions
      
      CRITICAL INSTRUCTIONS:
      1. Assign finding IDs sequentially: SEC-001, SEC-002, etc.
      2. Map each finding to its CWE ID where possible.
      3. Confidence should be 0.9+ only if you see explicit vulnerable code, lower for inferred risks.
      4. immediateActions must only contain critical/high severity fixes.
      5. Do NOT suggest repository changes — only produce the report.
      6. riskScore: 0-2 = clean, 3-4 = low, 5-6 = medium, 7-8 = high, 9-10 = critical.
      
      === TECH STACK ===
      ${techStack}
      
      === EXISTING CODEBASE SECURITY PATTERNS (via RAG) ===
      ${ragContext}
      
      === DEVELOPER IMPLEMENTATION CONTEXT ===
      ${devOutput.summary}
    `);

    const userPrompt = new HumanMessage(
      `Perform a full security scan of the following code:\n\n${codeToScan}`
    );

    const result = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: securityOutputSchema,
      temperature: 0,
      operationName: 'Security',
      executionId: state.threadId || null,
      agentName: 'Security',
    });

    const criticalCount = result.findings.filter(f => f.severity === 'critical').length;
    const highCount = result.findings.filter(f => f.severity === 'high').length;

    console.log(
      `[Security] Scan complete. Risk score: ${result.riskScore}/10. Verdict: ${result.verdict}. ` +
      `Findings: ${result.findings.length} (${criticalCount} critical, ${highCount} high). ` +
      `Dependency risks: ${result.dependencyRisks.length}.`
    );

    // ── Step 5: Return — NO repository changes ────────────────────────────────
    console.log('[Agent: Security] [Status: completed]');
    return {
      securityOutput: result,
      // Append critical/high findings to shared feedback channel for downstream agents
      feedback: result.findings
        .filter(f => ['critical', 'high'].includes(f.severity))
        .map(f => `[SECURITY:${f.severity.toUpperCase()}] ${f.file}: ${f.title} (${f.cweId ?? 'CWE-?'})`),
      currentStep: 'Security completed',
      status: 'in_progress',
    };

  } catch (error) {
    console.log(`[Agent: Security] [Status: failed] Error: ${error.message}`);
    return { 
      currentStep: 'Security failed',
      status: 'failed',
      error: `Security failed: ${error.message}`,
      errorNode: 'Security',
    };
  }
};
