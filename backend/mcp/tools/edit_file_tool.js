import { z } from 'zod';
import { readFile, writeFile } from '../../services/fs.service.js';
import { resolveToolFsArgs } from './path.helper.js';

export const editFileToolSchema = {
  filePath: z.string().describe('The path to the file to edit.'),
  originalSnippet: z.string().describe('The exact string to find in the file. Must be unique within the file.'),
  replacementSnippet: z.string().describe('The string to replace the originalSnippet with.'),
  description: z.string().optional().describe('A brief description of what this edit accomplishes.'),
};

export const editFileTool = async ({ filePath, originalSnippet, replacementSnippet, description = '' }, context = {}) => {
  try {
    const { root, relPath } = resolveToolFsArgs(filePath, context);
    const fileData = await readFile(root, relPath);
    const currentContent = fileData.content;

    const occurrences = currentContent.split(originalSnippet).length - 1;

    if (occurrences === 0) {
      return {
        content: [{
          type: 'text',
          text: `Edit failed: The original snippet was not found in "${filePath}". Verify the snippet matches exactly, including whitespace.`,
        }],
        isError: true,
      };
    }

    if (occurrences > 1) {
      return {
        content: [{
          type: 'text',
          text: `Edit failed: The original snippet appears ${occurrences} times in "${filePath}". Provide a more specific snippet to avoid ambiguous replacements.`,
        }],
        isError: true,
      };
    }

    const newContent = currentContent.replace(originalSnippet, replacementSnippet);
    await writeFile(root, relPath, newContent);

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          path: filePath,
          status: 'patched',
          description,
          linesChanged: replacementSnippet.split('\n').length,
        }, null, 2),
      }],
    };
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Failed to edit file: ${error.message}` }],
      isError: true,
    };
  }
};
