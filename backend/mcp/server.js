import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load env vars from backend/.env
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../.env') });

// Import all tool handlers and schemas
import { analyzeRepositorySchema, analyzeRepositoryTool } from './tools/analyze_repository.js';
import { generateArchitectureSchema, generateArchitectureTool } from './tools/generate_architecture.js';
import { generateReadmeSchema, generateReadmeTool } from './tools/generate_readme.js';
import { generateTestsSchema, generateTestsTool } from './tools/generate_tests.js';
import { generateApiDocsSchema, generateApiDocsTool } from './tools/generate_api_docs.js';
import { reviewCodeSchema, reviewCodeTool } from './tools/review_code.js';

// File System Tools
import { readFileToolSchema, readFileTool } from './tools/read_file_tool.js';
import { writeFileToolSchema, writeFileTool } from './tools/write_file_tool.js';
import { createFileToolSchema, createFileTool } from './tools/create_file_tool.js';
import { editFileToolSchema, editFileTool } from './tools/edit_file_tool.js';
import { listDirectoryToolSchema, listDirectoryTool } from './tools/list_directory_tool.js';
import { deleteFileToolSchema, deleteFileTool } from './tools/delete_file_tool.js';

// Repository Tools
import { readRepositoryToolSchema, readRepositoryTool } from './tools/read_repository_tool.js';
import { searchRepositoryToolSchema, searchRepositoryTool } from './tools/search_repository_tool.js';
import { generateDiffToolSchema, generateDiffTool } from './tools/generate_diff_tool.js';

// Execution Tools
import { runTestsToolSchema, runTestsTool } from './tools/run_tests_tool.js';
import { runLinterToolSchema, runLinterTool } from './tools/run_linter_tool.js';
import { executeTerminalCommandToolSchema, executeTerminalCommandTool } from './tools/execute_terminal_command_tool.js';

// IMPORTANT: In stdio mode, never use console.log — it corrupts JSON-RPC communication.
// Use console.error for all diagnostics.

const server = new McpServer({
  name: 'autodev-ai',
  version: '1.0.0',
});

// ─── Tool: analyze_repository ──────────────────────────────────────────────
server.tool(
  'analyze_repository',
  'Analyzes an indexed repository using RAG to identify framework, language, architecture, dependencies, and entry points. Returns structured JSON.',
  analyzeRepositorySchema,
  analyzeRepositoryTool
);

// ─── Tool: generate_architecture ───────────────────────────────────────────
server.tool(
  'generate_architecture',
  'Generates folder structure, REST API design, database schema, class diagram (Mermaid), and sequence diagram (Mermaid) in Markdown based on a development plan.',
  generateArchitectureSchema,
  generateArchitectureTool
);

// ─── Tool: generate_readme ─────────────────────────────────────────────────
server.tool(
  'generate_readme',
  'Generates a complete, professional README.md for a project in Markdown, enriched with RAG context from the project vector store.',
  generateReadmeSchema,
  generateReadmeTool
);

// ─── Tool: generate_tests ──────────────────────────────────────────────────
server.tool(
  'generate_tests',
  'Generates comprehensive unit tests for a specific source file using RAG to retrieve the source code context from ChromaDB.',
  generateTestsSchema,
  generateTestsTool
);

// ─── Tool: generate_api_docs ───────────────────────────────────────────────
server.tool(
  'generate_api_docs',
  'Generates OpenAPI-style REST API documentation in Markdown by retrieving route and controller context from ChromaDB via RAG.',
  generateApiDocsSchema,
  generateApiDocsTool
);

// ─── Tool: review_code ─────────────────────────────────────────────────────
server.tool(
  'review_code',
  'Performs a professional code review covering correctness, security, performance, and best practices. Returns a structured Markdown report with severity-graded issues.',
  reviewCodeSchema,
  reviewCodeTool
);

// ─── File System Tools ─────────────────────────────────────────────────────

server.tool('read_file', 'Read contents of a file', readFileToolSchema, readFileTool);
server.tool('write_file', 'Overwrite contents of a file', writeFileToolSchema, writeFileTool);
server.tool('create_file', 'Create a new file', createFileToolSchema, createFileTool);
server.tool('edit_file', 'Patch a file', editFileToolSchema, editFileTool);
server.tool('list_directory', 'List directory contents', listDirectoryToolSchema, listDirectoryTool);
server.tool('delete_file', 'Delete a file', deleteFileToolSchema, deleteFileTool);

// ─── Repository Tools ──────────────────────────────────────────────────────

server.tool('read_repository', 'Scan repository directory structure', readRepositoryToolSchema, readRepositoryTool);
server.tool('search_repository', 'Search code using regex', searchRepositoryToolSchema, searchRepositoryTool);
server.tool('generate_diff', 'Generate git diff', generateDiffToolSchema, generateDiffTool);

// ─── Execution Tools ───────────────────────────────────────────────────────

server.tool('run_tests', 'Run unit tests', runTestsToolSchema, runTestsTool);
server.tool('run_linter', 'Run linter', runLinterToolSchema, runLinterTool);
server.tool('execute_terminal_command', 'Execute arbitrary shell commands', executeTerminalCommandToolSchema, executeTerminalCommandTool);

// ─── Start Server ──────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
console.error('[AutoDev AI MCP Server] Running on stdio transport...');
