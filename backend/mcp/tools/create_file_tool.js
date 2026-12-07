import { z } from 'zod';
import { writeFile, readFile } from '../../services/fs.service.js';
import { resolveToolFsArgs } from './path.helper.js';

export const createFileToolSchema = {
  filePath: z.string().describe('The path for the new file. Must not already exist.'),
  content: z.string().describe('The initial UTF-8 content for the new file.'),
};

export const createFileTool = async ({ filePath, content }, context = {}) => {
  try {
    const { root, relPath } = resolveToolFsArgs(filePath, context);

    // Guard: check if file already exists
    try {
      await readFile(root, relPath);
      return {
        content: [{ type: 'text', text: `Cannot create file: "${filePath}" already exists. Use write_file to overwrite or edit_file to patch it.` }],
        isError: true,
      };
    } catch (_) {
      // File doesn't exist — safe to create
    }

    const result = await writeFile(root, relPath, content);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          path: result.path,
          name: result.name,
          status: 'created',
          size: result.size,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to create file: ${error.message}` }],
      isError: true,
    };
  }
};
