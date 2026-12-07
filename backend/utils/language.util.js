const extensionToLanguage = {
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.py': 'python',
  '.java': 'java',
  '.c': 'c',
  '.cpp': 'cpp',
  '.h': 'c',
  '.hpp': 'cpp',
  '.go': 'go',
  '.rs': 'rust',
  '.rb': 'ruby',
  '.php': 'php',
  '.html': 'html',
  '.css': 'css',
  '.json': 'json',
  '.md': 'markdown',
  '.sh': 'shell',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.sql': 'sql',
};

const binaryExtensions = new Set([
  // Images
  '.png', '.jpg', '.jpeg', '.gif', '.ico', '.svg', '.webp', '.bmp', '.tiff',
  // Audio/Video
  '.mp4', '.mov', '.avi', '.mp3', '.wav', '.flac', '.ogg', '.mkv',
  // Archives
  '.zip', '.tar', '.gz', '.rar', '.7z', '.bz2',
  // Binaries/Executables
  '.exe', '.dll', '.so', '.dylib', '.bin', '.dat', '.class', '.o', '.obj',
  // Fonts
  '.ttf', '.woff', '.woff2', '.eot', '.otf',
  // Other
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.pyc', '.DS_Store'
]);

/**
 * Returns a human-readable language string based on the file extension.
 * Defaults to 'plaintext' if unknown.
 */
export const getLanguageFromExtension = (ext) => {
  if (!ext) return 'plaintext';
  return extensionToLanguage[ext.toLowerCase()] || 'plaintext';
};

/**
 * Checks if an extension belongs to a known binary/non-text file format.
 */
export const isBinaryExtension = (ext) => {
  if (!ext) return false;
  return binaryExtensions.has(ext.toLowerCase());
};
