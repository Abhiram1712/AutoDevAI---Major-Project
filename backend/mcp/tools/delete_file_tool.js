import { z } from 'zod';
import { deleteFile } from '../../services/fs.service.js';
import { resolveToolFsArgs } from './path.helper.js';

export const deleteFileToolSchema = {
  filePath: z.string().describe('The path to the file to delete.'),
};

export const deleteFileTool = async ({ filePath }, context = {}) => {
  try {
    const { root, relPath } = resolveToolFsArgs(filePath, context);
    const result = await deleteFile(root, relPath);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          path: result.path,
          status: 'deleted',
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to delete file: ${error.message}` }],
      isError: true,
    };
  }
};
