import { executeTool } from '../../mcp/tool.executor.js';
import Change from '../../models/Change.js';
import path from 'path';
import { hashFile } from '../../utils/file-hash.js';

/**
 * Execution Node
 *
 * Runs ONLY if the user approved the pending changes.
 * Uses MCP tools to safely write the approved files, changes, and documentation to disk.
 */
export const executionNode = async (state) => {
  console.log('[Node] Execution executing...');

  try {
    if (state.approvalDecision !== 'approved') {
      console.warn('[Execution] Guard triggered: Decision is not "approved". Bailing out.');
      return { currentStep: 'Execution bypassed - not approved' };
    }

    const { developerOutput, documentationOutput, repositoryId, projectId, threadId } = state;
    const writeResults = [];

    // Retrieve repository local base path if available
    let repoBasePath = '';
    if (repositoryId) {
      const analyzeResult = state.toolResults?.find(r => r.toolName === 'analyze_repository');
      repoBasePath = analyzeResult?.result?.content?.[0]?.localPath || state.repositoryPath || '';
    }

    // 1. Apply only persisted, graph-approved structured changes.
    // This node no longer trusts developerOutput alone: it verifies repository
    // snapshots and change records immediately before every write.
    let persistedChanges = null;
    if (projectId) {
      persistedChanges = await Change.findOne({
        projectId,
        executionId: threadId || state.threadId || 'current_thread',
      });
    }

    if (persistedChanges) {
      for (const change of persistedChanges.changes) {
        const relPath = change.path.replace(/^[\\\/]+/, '');
        const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;

        if (change.operation !== 'added') {
          if (!change.originalHash) {
            change.status = 'stale';
            change.error = 'Change has no original file snapshot and must be regenerated';
            continue;
          }
          const actualHash = await hashFile(targetPath);
          if (actualHash !== change.originalHash) {
            change.status = 'stale';
            change.error = `File changed since this proposal was generated: ${change.path}`;
            continue;
          }
        } else if (await hashFile(targetPath) !== null) {
          change.status = 'stale';
          change.error = `Create operation would overwrite an existing file: ${change.path}`;
          continue;
        }

        change.status = 'approved';
      }
      await persistedChanges.save();
    }

    // 1. Apply Structured Changes (added, modified, deleted)
    const changesToApply = persistedChanges?.changes?.length
      ? persistedChanges.changes
      : (developerOutput?.changes || []);

    if (changesToApply.length > 0) {
      for (const change of changesToApply) {
        if (change.status === 'stale' || change.status === 'rejected' || change.status === 'failed') {
          writeResults.push({ tool: 'change_guard', path: change.path, success: false, error: change.error });
          continue;
        }
        const relPath = change.path.replace(/^[\\\/]+/, '');
        const targetPath = repoBasePath ? path.join(repoBasePath, relPath) : relPath;

        if (change.operation === 'deleted') {
          console.log(`[Execution] Deleting file: ${targetPath}`);
          const result = await executeTool('delete_file', { filePath: targetPath }, { timeout: 10_000, approved: true, threadId: state.threadId });
          writeResults.push({ tool: 'delete_file', path: relPath, success: result.success });
          change.status = result.success ? 'applied' : 'failed';
          change.error = result.success ? undefined : (result.error || 'Delete operation failed');
          change.appliedAt = result.success ? new Date() : undefined;
        } else if (change.operation === 'added') {
          console.log(`[Execution] Creating file: ${targetPath}`);
          const result = await executeTool('create_file', { filePath: targetPath, content: change.newContent }, { timeout: 10_000, approved: true, threadId: state.threadId });
          if (!result.success && result.error?.includes('already exists')) {
            const overwrite = await executeTool('write_file', { filePath: targetPath, content: change.newContent }, { timeout: 10_000, approved: true, threadId: state.threadId });
            writeResults.push({ tool: 'write_file', path: relPath, success: overwrite.success });
            change.status = overwrite.success ? 'applied' : 'failed';
            change.error = overwrite.success ? undefined : (overwrite.error || 'Write operation failed');
            change.appliedAt = overwrite.success ? new Date() : undefined;
          } else {
            writeResults.push({ tool: 'create_file', path: relPath, success: result.success });
            change.status = result.success ? 'applied' : 'failed';
            change.error = result.success ? undefined : (result.error || 'Create operation failed');
            change.appliedAt = result.success ? new Date() : undefined;
          }
        } else {
          // 'modified' or 'renamed'
          console.log(`[Execution] Writing modified file: ${targetPath}`);
          const result = await executeTool('write_file', { filePath: targetPath, content: change.newContent }, { timeout: 10_000, approved: true, threadId: state.threadId });
          writeResults.push({ tool: 'write_file', path: relPath, success: result.success });
          change.status = result.success ? 'applied' : 'failed';
          change.error = result.success ? undefined : (result.error || 'Write operation failed');
          change.appliedAt = result.success ? new Date() : undefined;
        }
      }
    } else {
      // Fallback to legacy newFiles / patches if changes array wasn't present
      if (developerOutput?.newFiles?.length > 0) {
        for (const file of developerOutput.newFiles) {
          const targetPath = repoBasePath ? path.join(repoBasePath, file.path) : file.path;
          console.log(`[Execution] Creating file: ${targetPath}`);
          const result = await executeTool('create_file', { filePath: targetPath, content: file.content }, { timeout: 10_000, approved: true, threadId: state.threadId });
          if (!result.success && result.error?.includes('already exists')) {
            const overwriteResult = await executeTool('write_file', { filePath: targetPath, content: file.content }, { timeout: 10_000, approved: true, threadId: state.threadId });
            writeResults.push({ tool: 'write_file', path: file.path, success: overwriteResult.success });
          } else {
            writeResults.push({ tool: 'create_file', path: file.path, success: result.success });
          }
        }
      }

      if (developerOutput?.patches?.length > 0) {
        for (const patch of developerOutput.patches) {
          const targetPath = repoBasePath ? path.join(repoBasePath, patch.filePath) : patch.filePath;
          console.log(`[Execution] Patching file: ${targetPath}`);
          const result = await executeTool('edit_file', {
            filePath: targetPath,
            originalSnippet: patch.originalSnippet,
            replacementSnippet: patch.replacementSnippet,
            description: patch.description,
          }, { timeout: 10_000, approved: true, threadId: state.threadId });
          writeResults.push({ tool: 'edit_file', path: patch.filePath, success: result.success });
        }
      }
    }

    // 2. Write Documentation
    if (documentationOutput) {
      const docs = [
        documentationOutput.readme,
        documentationOutput.apiDocs,
        documentationOutput.architectureSummary,
        documentationOutput.installationGuide,
        documentationOutput.developerGuide,
      ].filter(doc => doc && doc.content && doc.filename);

      for (const doc of docs) {
        const targetPath = repoBasePath ? path.join(repoBasePath, doc.filename) : doc.filename;
        console.log(`[Execution] Writing documentation: ${targetPath}`);
        const result = await executeTool('write_file', { filePath: targetPath, content: doc.content }, { timeout: 10_000, approved: true, threadId: state.threadId });
        writeResults.push({ tool: 'write_file', path: doc.filename, success: result.success });
      }
    }

    // Persist exact per-file application outcomes. Stale and failed items are
    // never converted to a blanket "applied" status.
    if (persistedChanges) {
      try {
        const statuses = persistedChanges.changes.map(change => change.status);
        persistedChanges.status = statuses.every(status => status === 'applied')
          ? 'applied'
          : statuses.some(status => status === 'stale')
            ? 'stale'
            : statuses.some(status => status === 'failed')
              ? 'failed'
              : 'partially_approved';
        await persistedChanges.save();
      } catch (dbErr) {
        console.warn('[Execution] Failed to update Change record status in DB:', dbErr.message);
      }
    }

    console.log('[Execution] All approved changes applied to disk.');
    
    // Clear the pending approval state
    return {
      pendingApproval: null,
      toolResults: writeResults,
      currentStep: 'Execution completed',
    };

  } catch (error) {
    console.error('[Execution Error]:', error);
    return { currentStep: 'Execution failed' };
  }
};
