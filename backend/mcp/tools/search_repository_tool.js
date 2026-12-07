import { z } from 'zod';
import { exec } from 'child_process';
import util from 'util';

const execAsync = util.promisify(exec);

export const searchRepositoryToolSchema = {
  query: z.string().describe('The search query (regex supported).'),
  dirPath: z.string().describe('The directory to search in.'),
  filePattern: z.string().optional().describe('Optional file pattern (e.g., "*.js").'),
};

/**
 * MCP Tool: search_repository
 * Uses grep or ripgrep (if available) or standard find/grep combo to search across files.
 */
export const searchRepositoryTool = async ({ query, dirPath, filePattern }) => {
  try {
    // Use git grep since this is a git repository, it's fast and respects .gitignore
    // Fallback could be standard grep if not a git repo, but git grep is safer
    let cmd = `git grep -n -I -e "${query.replace(/"/g, '\\"')}"`;
    if (filePattern) {
      cmd += ` -- ${filePattern}`;
    }

    const { stdout, stderr } = await execAsync(cmd, { cwd: dirPath, timeout: 15000 });
    
    const results = stdout.split('\n').filter(line => line.trim() !== '').map(line => {
      // Parse git grep output: filename:lineNumber:content
      const match = line.match(/^([^:]+):(\d+):(.*)$/);
      if (match) {
        return { file: match[1], line: parseInt(match[2]), content: match[3] };
      }
      return { raw: line };
    });

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({ query, totalResults: results.length, results: results.slice(0, 100) }, null, 2),
      }],
    };
  } catch (error) {
    // git grep exits with code 1 if no results found
    if (error.code === 1) {
      return {
        content: [{ type: 'text', text: JSON.stringify({ query, totalResults: 0, results: [] }, null, 2) }],
      };
    }
    return {
      content: [{ type: 'text', text: `Search failed: ${error.message}` }],
      isError: true,
    };
  }
};
