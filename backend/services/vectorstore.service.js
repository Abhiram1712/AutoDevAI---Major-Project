import { Chroma } from '@langchain/community/vectorstores/chroma';
import { ChromaClient } from 'chromadb';
import { createEmbeddings } from '../config/gemini.config.js';

// Parse Chroma URL properly into host, port, and ssl
const parseChromaUrl = (rawUrl = process.env.CHROMA_URL || 'http://localhost:8000') => {
  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname || 'localhost',
      port: parsed.port ? parseInt(parsed.port, 10) : parsed.protocol === 'https:' ? 443 : 8000,
      ssl: parsed.protocol === 'https:',
    };
  } catch (_) {
    return { host: 'localhost', port: 8000, ssl: false };
  }
};

const chromaConnectionConfig = parseChromaUrl(process.env.CHROMA_URL);

// Initialize a shared ChromaDB client using modern client configuration
export const chromaClient = new ChromaClient({
  host: chromaConnectionConfig.host,
  port: chromaConnectionConfig.port,
  ssl: chromaConnectionConfig.ssl,
});

/**
 * Checks connectivity and health of the ChromaDB instance.
 * @returns {Promise<{ ok: boolean, version?: string, error?: string }>}
 */
export const checkChromaHealth = async () => {
  try {
    const version = await chromaClient.version();
    return { ok: true, version };
  } catch (error) {
    return { ok: false, error: error.message };
  }
};

/**
 * Returns an instance of GoogleGenerativeAIEmbeddings.
 */
const getEmbeddings = () => {
  return createEmbeddings();
};

/**
 * Helper to get the collection name for a specific project namespace
 */
const getCollectionName = (projectId) => {
  return `project_${projectId.toString().replace(/[^a-zA-Z0-9_-]/g, '_')}`;
};

/**
 * Retrieves a LangChain Chroma vector store instance bound to a specific project.
 * Passing the shared client as `index` prevents LangChain from re-instantiating ChromaClient with deprecated 'path'.
 * @param {string} projectId - The ID of the project namespace
 * @returns {Promise<Chroma>}
 */
const getVectorStore = async (projectId) => {
  const collectionName = getCollectionName(projectId);
  
  return new Chroma(getEmbeddings(), {
    collectionName,
    index: chromaClient,
  });
};

/**
 * Stores an array of LangChain Document objects into the project's namespace.
 * @param {string} projectId - The namespace / project ID
 * @param {Array<import('@langchain/core/documents').Document>} documents - The parsed documents to store
 */
export const storeDocuments = async (projectId, documents) => {
  if (!documents || documents.length === 0) {
    return { status: 'empty', count: 0 };
  }
  try {
    const vectorStore = await getVectorStore(projectId);
    await vectorStore.addDocuments(documents);
    return { status: 'success', count: documents.length };
  } catch (error) {
    throw new Error(`Failed to store documents in ChromaDB: ${error.message}`);
  }
};

/**
 * Performs a semantic similarity search within a project's namespace.
 * Handles empty or missing collections gracefully.
 * @param {string} projectId - The namespace / project ID
 * @param {string} query - The search query
 * @param {number} k - Number of top results to return (default: 4)
 * @returns {Promise<Array<import('@langchain/core/documents').Document>>} Search results
 */
export const searchDocuments = async (projectId, query, k = 4) => {
  try {
    const vectorStore = await getVectorStore(projectId);
    const results = await vectorStore.similaritySearch(query, k);
    return results || [];
  } catch (error) {
    // If collection does not exist or Chroma returns empty/not found, handle gracefully
    if (
      error.message &&
      (error.message.includes('does not exist') ||
       error.message.includes('not found') ||
       error.message.includes('Collection') ||
       error.message.includes('empty'))
    ) {
      console.warn(`[ChromaDB] Collection for project ${projectId} is empty or not initialized yet.`);
      return [];
    }
    throw new Error(`ChromaDB similarity search error: ${error.message}`);
  }
};

/**
 * Completely deletes the vectors/collection associated with a project.
 * @param {string} projectId - The namespace / project ID
 */
export const deleteProjectVectors = async (projectId) => {
  try {
    const collectionName = getCollectionName(projectId);
    await chromaClient.deleteCollection({ name: collectionName });
    return { status: 'deleted', collection: collectionName };
  } catch (error) {
    if (error.message && (error.message.includes('does not exist') || error.message.includes('not found'))) {
      return { status: 'already_deleted' };
    }
    throw new Error(`Failed to delete project vectors: ${error.message}`);
  }
};
