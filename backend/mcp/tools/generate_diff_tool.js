import { z } from 'zod';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export const generateDiffToolSchema = {
  dirPath: z.string().describe('The root directory of the repository.'),
  filePath: z.string().optional().describe('Optional specific file to diff.'),
};

/**
 * MCP Tool: generate_diff
 * Executes git diff to show uncommitted changes.
 */
export const generateDiffTool = async ({ dirPath, filePath }) => {
  try {
    let cmd = 'git diff';
    if (filePath) {
      cmd += ` -- "${filePath}"`;
    }

    const { stdout } = await execAsync(cmd, { cwd: dirPath, timeout: 10000 });
    
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'success',
          hasChanges: stdout.length > 0,
          diff: stdout,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to generate diff: ${error.message}` }],
      isError: true,
    };
  }
};
