import { z } from 'zod';
import { readDirectoryRecursive } from '../../services/fs.service.js';

export const readRepositoryToolSchema = {
  dirPath: z.string().describe('The absolute path to the repository directory to scan.'),
};

export const readRepositoryTool = async ({ dirPath }, context = {}) => {
  try {
    const root = context?.repositoryRoot || dirPath;
    const target = context?.repositoryRoot ? dirPath : '.';
    const items = await readDirectoryRecursive(root, target);

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          directory: dirPath,
          totalItems: items.length,
          items: items.map(i => ({
            path: i.path,
            isDirectory: i.isDirectory,
            size: i.size,
          })),
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to read repository: ${error.message}` }],
      isError: true,
    };
  }
};
