import crypto from 'crypto';
import fs from 'fs/promises';

export const hashContent = (content = '') =>
  crypto.createHash('sha256').update(content, 'utf8').digest('hex');

export const hashFile = async (filePath) => {
  try {
    return hashContent(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};
