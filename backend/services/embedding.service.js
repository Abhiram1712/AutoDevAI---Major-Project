import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { Document } from '@langchain/core/documents';
import { readFile, readDirectoryRecursive } from './fs.service.js';
import { storeDocuments } from './vectorstore.service.js';
import Repository from '../models/Repository.js';

/**
 * Reads a single file, splits it into chunks, and stores them in ChromaDB.
 * @param {string} projectId - The namespace / project ID
 * @param {string} filePath - Absolute path to the file
 * @param {object} additionalMetadata - Extra metadata to attach to the vectors
 */
export const embedFile = async (projectId, filePath, additionalMetadata = {}) => {
  try {
    const fileData = await readFile(filePath);

    // Initialize the splitter
    const splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 1000,
      chunkOverlap: 200,
    });

    // Split the file content into smaller chunks
    const texts = await splitter.splitText(fileData.content);

    // Convert string chunks into LangChain Documents with metadata
    const docs = texts.map((text) => new Document({
      pageContent: text,
      metadata: {
        source: fileData.path,
        name: fileData.name,
        extension: fileData.extension,
        ...additionalMetadata,
      },
    }));

    // Store the documents in the project's vector store namespace
    await storeDocuments(projectId, docs);

    return { status: 'success', chunks: docs.length, file: fileData.name };
  } catch (error) {
    console.error(`Failed to embed file ${filePath}:`, error);
    throw new Error(`Failed to embed file: ${error.message}`);
  }
};

/**
 * Recursively reads a folder, extracts all files, and embeds them.
 * @param {string} projectId - The namespace / project ID
 * @param {string} folderPath - Absolute path to the folder
 * @param {object} baseMetadata - Extra metadata to attach to all files in this folder
 */
export const embedFolder = async (projectId, folderPath, baseMetadata = {}) => {
  try {
    const items = await readDirectoryRecursive(folderPath);
    
    // Filter out directories, we only want the files
    const files = items.filter((item) => !item.isDirectory);

    let totalChunks = 0;
    const embeddedFiles = [];

    // Process each file sequentially to avoid memory spikes
    for (const file of files) {
      try {
        const result = await embedFile(projectId, file.path, baseMetadata);
        totalChunks += result.chunks;
        embeddedFiles.push(file.name);
      } catch (fileError) {
        // Log individual file errors but continue embedding the rest
        console.warn(`Skipping file ${file.path} due to error: ${fileError.message}`);
      }
    }

    return {
      status: 'success',
      filesProcessed: embeddedFiles.length,
      totalChunksStored: totalChunks,
    };
  } catch (error) {
    throw new Error(`Failed to embed folder ${folderPath}: ${error.message}`);
  }
};

/**
 * Fetches a repository from the DB and embeds its entire local contents.
 * @param {string} projectId - The namespace / project ID
 * @param {string} repositoryId - The ID of the repository to embed
 */
export const embedRepository = async (projectId, repositoryId) => {
  try {
    const repository = await Repository.findOne({ _id: repositoryId, project: projectId });

    if (!repository) {
      throw new Error('Repository not found or does not belong to this project');
    }

    if (!repository.localPath) {
      throw new Error('Repository localPath is missing. Was it cloned successfully?');
    }

    // Embed the entire folder structure corresponding to the repository
    const result = await embedFolder(projectId, repository.localPath, {
      repositoryId: repository._id.toString(),
      repositoryName: repository.name,
      owner: repository.owner,
    });

    return {
      ...result,
      repository: repository.name,
    };
  } catch (error) {
    throw new Error(`Failed to embed repository: ${error.message}`);
  }
};
