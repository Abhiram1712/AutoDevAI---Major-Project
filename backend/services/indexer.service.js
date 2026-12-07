import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { Document } from '@langchain/core/documents';
import { readFile, readDirectoryRecursive } from './fs.service.js';
import { storeDocuments } from './vectorstore.service.js';
import Repository from '../models/Repository.js';
import { getLanguageFromExtension, isBinaryExtension } from '../utils/language.util.js';

/**
 * Reads a repository, skips binaries, chunks source code, and stores in ChromaDB.
 * @param {string} projectId - The ID of the project namespace
 * @param {string} repositoryId - The ID of the repository to index
 */
export const indexRepository = async (projectId, repositoryId) => {
  try {
    // 1. Fetch Repository from DB to get local path
    const repository = await Repository.findOne({ _id: repositoryId, project: projectId });
    if (!repository || !repository.localPath) {
      throw new Error('Repository not found or has not been cloned locally.');
    }

    // 2. Read directory recursively (fs.service ignores node_modules, .git, etc.)
    const items = await readDirectoryRecursive(repository.localPath);
    const files = items.filter(item => !item.isDirectory);

    // Initialize the text splitter for chunking source code
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });

    let totalChunks = 0;
    let indexedFiles = 0;

    for (const file of files) {
      try {
        // 3. Skip binary files based on extension
        if (isBinaryExtension(file.extension)) {
          continue;
        }

        // 4. Read file content
        const fileData = await readFile(repository.localPath, file.path);
        
        // Ensure content exists and isn't empty
        if (!fileData.content || fileData.content.trim() === '') {
          continue;
        }

        // Determine programming language
        const language = getLanguageFromExtension(fileData.extension);

        // 5. Chunk source code
        const texts = await splitter.splitText(fileData.content);

        // 6. Generate embeddings and format metadata
        const docs = texts.map((text) => new Document({
          pageContent: text,
          metadata: {
            language: language,
            filepath: file.path,
            filename: file.name,
            projectId: projectId.toString(),
            repositoryId: repositoryId.toString(),
          }
        }));

        // 7. Store in ChromaDB
        if (docs.length > 0) {
          await storeDocuments(projectId, docs);
          totalChunks += docs.length;
          indexedFiles++;
        }
      } catch (fileErr) {
        console.warn(`[Indexer] Skipping file ${file.path} due to error: ${fileErr.message}`);
      }
    }

    return {
      status: 'success',
      repository: repository.name,
      filesIndexed: indexedFiles,
      totalChunksGenerated: totalChunks,
    };
  } catch (error) {
    throw new Error(`Failed to index repository: ${error.message}`);
  }
};
