import Approval from '../../models/Approval.js';
import Change from '../../models/Change.js';
import { HumanMessage } from '@langchain/core/messages';

/**
 * Approval Node
 *
 * Pipeline:
 * 1. Gather outputs from Developer, Security, Reviewer, and Documentation nodes.
 * 2. If a decision has already been made in this graph invocation, route accordingly.
 * 3. If no decision exists, save/update a pending approval and structured changes record in MongoDB.
 * 4. Halt execution waiting for human input.
 */
export const approvalNode = async (state) => {
  console.log('[Node] Approval executing...');

  try {
    const { developerOutput, securityOutput, reviewOutput, documentationOutput, approvalDecision, approvalFeedback } = state;

    // 1. If there's no developer output, there's nothing to execute/approve
    const hasChanges = (developerOutput?.changes && developerOutput.changes.length > 0) ||
      (developerOutput?.newFiles && developerOutput.newFiles.length > 0) ||
      (developerOutput?.patches && developerOutput.patches.length > 0);

    if (!developerOutput || !hasChanges) {
      console.log('[Approval] No file modifications proposed. Skipping approval gate.');
      return { currentStep: 'Approval skipped - no changes' };
    }

    // 2. If a decision is already in state (i.e. the human resumed the graph)
    if (approvalDecision) {
      console.log(`[Approval] Decision present: ${approvalDecision}`);

      if (approvalDecision === 'modified') {
        const feedbackMsg = new HumanMessage(`I have reviewed the proposed changes. Please modify them according to this feedback: ${approvalFeedback}`);
        
        return {
          messages: [feedbackMsg],
          approvalDecision: null,
          approvalFeedback: null,
          currentStep: 'Approval returned for modifications'
        };
      }

      return { currentStep: `Approval decision processed: ${approvalDecision}` };
    }

    // 3. No decision yet. Create the pending approval object with structured changes.
    const structuredChanges = developerOutput.changes || [];
    const pendingApproval = {
      summary: developerOutput.summary || 'No summary provided.',
      reasoning: developerOutput.reasoning || '',
      riskLevel: securityOutput?.riskScore ?? 0,
      filesToModify: developerOutput.filesToModify ?? [],
      newFiles: developerOutput.newFiles ?? [],
      patches: developerOutput.patches ?? [],
      changes: structuredChanges,
      totalAdditions: developerOutput.totalAdditions || 0,
      totalDeletions: developerOutput.totalDeletions || 0,
      reviewerFeedback: {
        verdict: reviewOutput?.verdict || 'approved',
        summary: reviewOutput?.summary || '',
        issuesCount: reviewOutput?.issues?.length || 0,
      },
      documentation: documentationOutput?.summary ? 'Documentation generated.' : 'No documentation changes.',
    };

    // Try to persist it to MongoDB if projectId exists
    if (state.projectId) {
      try {
        const threadId = state.threadId || 'current_thread';
        
        await Approval.findOneAndUpdate(
          { projectId: state.projectId, threadId, status: 'pending' },
          { ...pendingApproval, projectId: state.projectId, threadId, status: 'pending' },
          { upsert: true, new: true }
        );

        await Change.findOneAndUpdate(
          { projectId: state.projectId, executionId: threadId },
          {
            projectId: state.projectId,
            repositoryId: state.repositoryId || undefined,
            executionId: threadId,
            summary: developerOutput.summary || '',
            reasoning: developerOutput.reasoning || '',
            confidence: developerOutput.confidence || 1,
            totalAdditions: developerOutput.totalAdditions || 0,
            totalDeletions: developerOutput.totalDeletions || 0,
            status: 'pending',
            changes: structuredChanges,
            reviewerFeedback: {
              verdict: reviewOutput?.verdict || 'approved',
              summary: reviewOutput?.summary || '',
              issuesCount: reviewOutput?.issues?.length || 0,
            },
          },
          { upsert: true, new: true }
        );

        console.log('[Approval] Saved pending approval and Change record to MongoDB.');
      } catch (dbErr) {
        console.warn('[Approval] Could not save to MongoDB:', dbErr.message);
      }
    }

    // 4. Return state update to halt execution
    console.log('[Approval] Halting graph. Awaiting human decision...');
    return {
      pendingApproval,
      currentStep: 'Awaiting human approval',
    };

  } catch (error) {
    console.error('[Approval Error]:', error);
    return { currentStep: 'Approval failed' };
  }
};
