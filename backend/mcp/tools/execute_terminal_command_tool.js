import { z } from 'zod';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export const executeTerminalCommandToolSchema = {
  command: z.string().describe('The raw terminal command to execute.'),
  cwd: z.string().describe('The working directory (MUST be within the project root).'),
};

/**
 * MCP Tool: execute_terminal_command
 * Extremely powerful tool that executes raw shell commands.
 * Protected by a hard 30-second timeout.
 */
export const executeTerminalCommandTool = async ({ command, cwd }) => {
  if (process.env.ALLOW_TERMINAL_COMMANDS !== 'true') {
    return {
      content: [{ type: 'text', text: 'Security Error: terminal execution is disabled. Use an isolated execution worker and explicitly enable it for a trusted environment.' }],
      isError: true,
    };
  }

  if (typeof cwd !== 'string' || !cwd.trim()) {
    return {
      content: [{ type: 'text', text: 'Security Error: a working directory is required.' }],
      isError: true,
    };
  }

  // Security block list (can be expanded based on user preferences)
  const blacklist = ['rm -rf /', 'mkfs', 'dd'];
  if (blacklist.some(b => command.includes(b))) {
    return {
      content: [{ type: 'text', text: `Security Error: Command contains blacklisted pattern.` }],
      isError: true,
    };
  }

  try {
    console.warn(`[MCP Security Warning] Executing terminal command: ${command} in ${cwd}`);
    
    // Strict 30-second timeout to prevent hanging the server
    const { stdout, stderr } = await execAsync(command, { cwd, timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
    
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'success',
          stdout: stdout.trim(),
          stderr: stderr.trim(),
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'failed',
          error: error.message,
          stdout: error.stdout?.trim(),
          stderr: error.stderr?.trim(),
          code: error.code
        }, null, 2),
      }],
      isError: true, // Mark as tool error if the command itself fails critically
    };
  }
};
