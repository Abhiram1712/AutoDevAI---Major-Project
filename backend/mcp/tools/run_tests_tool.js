import { z } from 'zod';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export const runTestsToolSchema = {
  dirPath: z.string().describe('The root directory containing package.json or tests.'),
  testCommand: z.string().optional().default('npm test').describe('The test command to run (e.g., "npm test", "jest").'),
  targetFile: z.string().optional().describe('Optional specific test file to run.'),
};

/**
 * MCP Tool: run_tests
 * Spawns a child process to run tests and returns the output and exit code.
 */
export const runTestsTool = async ({ dirPath, testCommand = 'npm test', targetFile }) => {
  const allowed = /^(npm( run)? (test|ci)|npx (jest|vitest)|pytest(?:\s|$)|cargo test(?:\s|$)|go test(?:\s|$))/i;
  if (!allowed.test(testCommand.trim())) return { content: [{ type: 'text', text: 'Security Error: unsupported test command.' }], isError: true };
  try {
    let cmd = testCommand;
    if (targetFile) {
      cmd += ` ${targetFile}`;
    }

    // 30 second timeout for tests
    const { stdout, stderr } = await execAsync(cmd, { cwd: dirPath, timeout: 30000, maxBuffer: 2 * 1024 * 1024 });
    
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
    // If tests fail, exec throws an error but it contains stdout/stderr
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          status: 'completed_with_failures',
          passed: false,
          output: error.stdout || error.stderr || error.message,
          code: error.code
        }, null, 2),
      }],
      isError: false, // Return the test failure as a structured result, not a tool execution error
    };
  }
};
