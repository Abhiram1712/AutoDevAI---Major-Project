/**
 * Tool Registry: maps MCP tool names to their direct handler functions.
 * This allows the Tool Executor to call tools in-process (without stdio overhead)
 * while still maintaining full MCP spec compliance on the server side.
 */
import { analyzeRepositoryTool } from './tools/analyze_repository.js';
import { generateArchitectureTool } from './tools/generate_architecture.js';
import { generateReadmeTool } from './tools/generate_readme.js';
import { generateTestsTool } from './tools/generate_tests.js';
import { generateApiDocsTool } from './tools/generate_api_docs.js';
import { reviewCodeTool } from './tools/review_code.js';
// File system tools
import { readFileTool } from './tools/read_file_tool.js';
import { writeFileTool } from './tools/write_file_tool.js';
import { createFileTool } from './tools/create_file_tool.js';
import { editFileTool } from './tools/edit_file_tool.js';
import { listDirectoryTool } from './tools/list_directory_tool.js';
import { deleteFileTool } from './tools/delete_file_tool.js';
// Repository tools
import { readRepositoryTool } from './tools/read_repository_tool.js';
import { searchRepositoryTool } from './tools/search_repository_tool.js';
import { generateDiffTool } from './tools/generate_diff_tool.js';
// Execution tools
import { runTestsTool } from './tools/run_tests_tool.js';
import { runLinterTool } from './tools/run_linter_tool.js';
import { executeTerminalCommandTool } from './tools/execute_terminal_command_tool.js';

export const toolRegistry = {
  // AI generation tools
  analyze_repository: analyzeRepositoryTool,
  generate_architecture: generateArchitectureTool,
  generate_readme: generateReadmeTool,
  generate_tests: generateTestsTool,
  generate_api_docs: generateApiDocsTool,
  review_code: reviewCodeTool,
  // File system tools
  read_file: readFileTool,
  write_file: writeFileTool,
  create_file: createFileTool,
  edit_file: editFileTool,
  list_directory: listDirectoryTool,
  delete_file: deleteFileTool,
  // Repository tools
  read_repository: readRepositoryTool,
  search_repository: searchRepositoryTool,
  generate_diff: generateDiffTool,
  // Execution tools
  run_tests: runTestsTool,
  run_linter: runLinterTool,
  execute_terminal_command: executeTerminalCommandTool,
};

/**
 * Returns the list of all registered tool names.
 */
export const getAvailableTools = () => Object.keys(toolRegistry);

/**
 * Retrieves a single tool handler by name. Throws if not found.
 */
export const getTool = (name) => {
  const tool = toolRegistry[name];
  if (!tool) {
    throw new Error(`Tool "${name}" is not registered. Available tools: ${getAvailableTools().join(', ')}`);
  }
  return tool;
};
