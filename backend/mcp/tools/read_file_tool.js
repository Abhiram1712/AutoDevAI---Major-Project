import { z } from 'zod';
import { readFile } from '../../services/fs.service.js';
import { resolveToolFsArgs } from './path.helper.js';

export const readFileToolSchema = {
  filePath: z.string().describe('The absolute or repository-relative path to the file to read.'),
};

export const readFileTool = async ({ filePath }, context = {}) => {
  try {
    const { root, relPath } = resolveToolFsArgs(filePath, context);
    const data = await readFile(root, relPath);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          path: data.path,
          name: data.name,
          extension: data.extension,
          size: data.size,
          updatedAt: data.updatedAt,
          content: data.content,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to read file: ${error.message}` }],
      isError: true,
    };
  }
};
