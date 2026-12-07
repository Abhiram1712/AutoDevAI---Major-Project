import { z } from 'zod';
import { writeFile } from '../../services/fs.service.js';
import { resolveToolFsArgs } from './path.helper.js';

export const writeFileToolSchema = {
  filePath: z.string().describe('The path to the file to write. Creates parent directories if needed.'),
  content: z.string().describe('The full UTF-8 content to write to the file. Overwrites existing content.'),
};

export const writeFileTool = async ({ filePath, content }, context = {}) => {
  try {
    const { root, relPath } = resolveToolFsArgs(filePath, context);
    const result = await writeFile(root, relPath, content);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          path: result.path,
          name: result.name,
          size: result.size,
          updatedAt: result.updatedAt,
          status: result.status,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to write file: ${error.message}` }],
      isError: true,
    };
  }
};
