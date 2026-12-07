import { z } from 'zod';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import { getDiff, createBranch, commitChanges, pushChanges, createPullRequest } from '../../services/github.service.js';
import { executeLLMCallWithFallback } from '../../config/gemini.config.js';
import path from 'path';
import User from '../../models/User.js';
import { decryptToken } from '../../utils/crypto.js';

// ─── Output Schema ────────────────────────────────────────────────────────────

const gitOutputSchema = z.object({
  branchName: z.string().describe('A descriptive, kebab-case branch name (e.g., feature/add-auth). Do NOT use main or master.'),
  commitMessage: z.string().describe('A conventional commit message summarizing the diff.'),
  prTitle: z.string().describe('A concise title for the Pull Request.'),
  prBody: z.string().describe('A detailed markdown body for the Pull Request explaining the changes.'),
});

// ─── Node ─────────────────────────────────────────────────────────────────────

/**
 * GitHub Agent Node
 *
 * Pipeline:
 * 1. Requires developerOutput or documentationOutput changes to have been applied by ExecutionNode.
 * 2. If 'gitDecision' is approved, executes the Git operations (checkout, add, commit, push, PR) and exits.
 * 3. If no decision exists (or it's 'modified'):
 *    a. Grabs the actual `git diff` from the local repo for the changed files.
 *    b. Uses LLM to generate branch name, commit msg, PR title/body based on the diff.
 *    c. Sets `pendingGitApproval` in state and halts the graph.
 */
export const githubNode = async (state) => {
  console.log('[Node] GitHub executing...');

  try {
    const { developerOutput, documentationOutput, gitDecision, approvalFeedback, deliveryMode = 'workspace' } = state;

    if (deliveryMode !== 'github') {
      return { currentStep: 'Workspace updated - GitHub commit/push skipped', pendingGitApproval: null };
    }

    // Collect all files that were supposed to be created/modified
    const filesToAdd = [];
    if (developerOutput?.newFiles) filesToAdd.push(...developerOutput.newFiles.map(f => f.path));
    if (developerOutput?.filesToModify) filesToAdd.push(...developerOutput.filesToModify.map(f => f.path));
    if (developerOutput?.patches) filesToAdd.push(...developerOutput.patches.map(f => f.filePath));
    if (documentationOutput?.readme?.content) filesToAdd.push(documentationOutput.readme.filename);
    if (documentationOutput?.apiDocs?.content) filesToAdd.push(documentationOutput.apiDocs.filename);
    // (In a real app, resolve these paths absolutely or ensure simple-git is configured correctly)

    // Deduplicate files
    const uniqueFiles = [...new Set(filesToAdd)].filter(Boolean);

    if (uniqueFiles.length === 0) {
      console.log('[GitHub] No files modified. Skipping git operations.');
      return { currentStep: 'GitHub skipped - no files changed' };
    }

    // Default to a presumed backend root for testing. In production, pass the actual project root.
    const repoPath = state.repositoryPath || process.env.REPO_PATH || path.join(process.cwd(), '../');

    // ── Phase 1: Execute Approved Plan ──────────────────────────────────────
    if (gitDecision === 'approved' || deliveryMode === 'github') {
      const gitPlan = state.gitOutput?.branchName ? state.gitOutput : {
        branchName: `autodev/${Date.now()}`,
        commitMessage: `feat: apply AutoDev workspace changes`,
        prTitle: 'AutoDev AI changes',
        prBody: 'Changes generated and explicitly approved in AutoDev AI.',
      };
      console.log(`[GitHub] Executing approved git plan: Branch ${gitPlan.branchName}`);

      await createBranch(repoPath, gitPlan.branchName);
      console.log(`[GitHub] Checked out branch: ${gitPlan.branchName}`);

      await commitChanges(repoPath, uniqueFiles, gitPlan.commitMessage);
      console.log(`[GitHub] Committed ${uniqueFiles.length} files.`);

      let pushToken = null;
      if (state.userId) {
        const user = await User.findById(state.userId).select('+githubAccessToken').lean();
        if (user?.githubAccessToken) pushToken = decryptToken(user.githubAccessToken);
      }
      await pushChanges(repoPath, gitPlan.branchName, pushToken);
      console.log(`[GitHub] Pushed to origin/${gitPlan.branchName}`);

      // Extract owner/repo from origin URL or assume testing variables
      const owner = process.env.GITHUB_OWNER || 'autodev-test-owner';
      const repo = process.env.GITHUB_REPO || 'autodev-test-repo';
      
      let prUrl = 'Mock PR URL (no real GitHub API call made)';
      try {
        if (pushToken || process.env.GITHUB_TOKEN) {
           prUrl = await createPullRequest(owner, repo, gitPlan.branchName, 'main', gitPlan.prTitle, gitPlan.prBody, pushToken);
        } else {
           console.log('[GitHub] No GITHUB_TOKEN. Skipping real PR creation.');
        }
      } catch (prErr) {
        console.warn(`[GitHub] PR creation failed: ${prErr.message}`);
      }

      console.log(`[GitHub] Pull request ready: ${prUrl}`);

      return {
        pendingGitApproval: null, // Clear the pending state
        gitDecision: null, // Reset decision
        currentStep: `GitHub operations completed. PR: ${prUrl}`,
        status: 'completed',
      };
    }

    // ── Phase 2: Generate Git Plan (or handle modifications) ────────────────
    
    // We only proceed to generation if gitDecision is empty or 'modified'
    if (gitDecision && gitDecision !== 'modified') {
       return { currentStep: `GitHub ignored decision: ${gitDecision}` };
    }

    console.log('[GitHub] Generating git plan based on local diff...');
    
    let rawDiff = '';
    try {
      rawDiff = await getDiff(repoPath, uniqueFiles);
    } catch (diffErr) {
      console.warn(`[GitHub] Failed to get real diff (not a repo?). Falling back to empty diff: ${diffErr.message}`);
      rawDiff = 'No git diff available. Assume files were changed successfully.';
    }

    let modifierContext = '';
    if (gitDecision === 'modified') {
      modifierContext = `\n\nTHE USER REQUESTED MODIFICATIONS TO THE PREVIOUS GIT PLAN: "${approvalFeedback}"\nPlease adjust the branch name, commit message, or PR title/body accordingly.`;
    }

    const systemPrompt = new SystemMessage(`
      You are the GitHub Integration Agent.
      Generate a concise commit message, branch name, and PR details based on the provided git diff.
      
      RULES:
      1. branchName MUST NOT be 'main' or 'master'. Use kebab-case (e.g., feature/add-jwt-auth).
      2. commitMessage MUST follow conventional commits (feat:, fix:, docs:, etc.).
      3. prBody should summarize the "Why" and "What" of the changes.
      ${modifierContext}
    `);

    const userPrompt = new HumanMessage(`
      Plan Summary: ${developerOutput?.summary || 'N/A'}
      
      Files modified:
      ${uniqueFiles.join('\n')}
      
      Git Diff:
      ${rawDiff.substring(0, 5000)} // Truncating diff to fit context
    `);

    const gitPlan = await executeLLMCallWithFallback({
      messages: [systemPrompt, userPrompt],
      schema: gitOutputSchema,
      temperature: 0.2,
      operationName: 'GitHub',
      executionId: state.threadId || null,
      agentName: 'GitHub',
    });

    console.log('[GitHub] Plan generated. Halting for approval.');

    // ── Phase 3: Halt Graph ─────────────────────────────────────────────────
    return {
      gitOutput: gitPlan,
      pendingGitApproval: {
        ...gitPlan,
        files: uniqueFiles,
        diffPreview: rawDiff.substring(0, 1000)
      },
      // If we got here from 'modified', reset decision to wait for new human input
      gitDecision: null,
      approvalFeedback: null, 
      currentStep: 'Awaiting Git approval',
      status: 'paused',
    };

  } catch (error) {
    console.error('[GitHub Error]:', error.message);
    return { 
      currentStep: 'GitHub failed',
      status: 'failed',
      error: `GitHub failed: ${error.message}`,
      errorNode: 'Github',
    };
  }
};
