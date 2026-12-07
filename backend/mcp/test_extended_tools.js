import { executeTerminalCommandTool } from './tools/execute_terminal_command_tool.js';
import { generateDiffTool } from './tools/generate_diff_tool.js';
import { searchRepositoryTool } from './tools/search_repository_tool.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '../../');

const testTools = async () => {
  console.log('--- Testing Extended MCP Tools ---\n');

  console.log('1. Testing search_repository (query: "execute_terminal_command")');
  const searchResult = await searchRepositoryTool({
    query: 'execute_terminal_command',
    dirPath: rootDir
  });
  console.log(searchResult.content[0].text.substring(0, 500) + '...\n');

  console.log('2. Testing generate_diff');
  const diffResult = await generateDiffTool({ dirPath: rootDir });
  const parsedDiff = JSON.parse(diffResult.content[0].text);
  console.log(`Has changes: ${parsedDiff.hasChanges}`);
  console.log(parsedDiff.diff.substring(0, 300) + '...\n');

  console.log('3. Testing execute_terminal_command (ls -la / echo dir)');
  // We'll run a safe command that works cross-platform or use a simple node command
  const execResult = await executeTerminalCommandTool({
    command: 'node -v',
    cwd: rootDir
  });
  console.log(execResult.content[0].text + '\n');
  
  console.log('4. Testing execute_terminal_command (Security Blacklist)');
  const badExecResult = await executeTerminalCommandTool({
    command: 'rm -rf /',
    cwd: rootDir
  });
  console.log(badExecResult.content[0].text + '\n');
};

testTools();
