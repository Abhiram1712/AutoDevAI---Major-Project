import { z } from 'zod';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export const runLinterToolSchema = {
  dirPath: z.string().describe('The root directory containing package.json or lint config.'),
  lintCommand: z.string().optional().default('npm run lint').describe('The lint command to run.'),
  targetFile: z.string().optional().describe('Optional specific file to lint.'),
};

/**
 * MCP Tool: run_linter
 * Spawns a child process to run the linter and returns the output.
 */
export const runLinterTool = async ({ dirPath, lintCommand = 'npm run lint', targetFile }) => {
  const allowed = /^(npm( run)? lint|npx (eslint|ruff|flake8)|ruff check(?:\s|$)|flake8(?:\s|$))/i;
  if (!allowed.test(lintCommand.trim())) return { content: [{ type: 'text', text: 'Security Error: unsupported linter command.' }], isError: true };
  try {
    let cmd = lintCommand;
    if (targetFile) {
      cmd += ` ${targetFile}`;
    }

    const { stdout, stderr } = await execAsync(cmd, { cwd: dirPath, timeout: 15000, maxBuffer: 2 * 1024 * 1024 });
    
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'success',
          passed: true,
          output: stdout || stderr,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'completed_with_lint_errors',
          passed: false,
          output: error.stdout || error.stderr || error.message,
        }, null, 2),
      }],
      isError: false, 
    };
  }
};
