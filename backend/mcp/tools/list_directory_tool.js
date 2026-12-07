import { z } from 'zod';
import { readDirectoryRecursive } from '../../services/fs.service.js';

export const listDirectoryToolSchema = {
  dirPath: z.string().describe('The absolute path to the directory to scan recursively.'),
};

export const listDirectoryTool = async ({ dirPath }, context = {}) => {
  try {
    const root = context?.repositoryRoot || dirPath;
    const target = context?.repositoryRoot ? dirPath : '.';
    const items = await readDirectoryRecursive(root, target);

    const tree = items.map(item => {
      const prefix = item.isDirectory ? '📁' : '📄';
      const relativePath = item.path.replace(/\\/g, '/').replace(/^\//, '');
      return `${prefix} ${relativePath}`;
    }).join('\n');

    return {
      content: [{
        type: 'text',
        text: `Directory: ${dirPath}\n\n${tree}\n\nTotal items: ${items.length}`,
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to list directory: ${error.message}` }],
      isError: true,
    };
  }
};
