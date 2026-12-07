import { MongoCheckpointer } from '../workflows/mongoCheckpointer.js';
import { storeDocuments, searchDocuments } from '../services/vectorstore.service.js';
import { Document } from '@langchain/core/documents';

// 1. Episodic / Conversation Memory (LangGraph Checkpoints)

/**
 * Initializes and returns a durable MongoDB-backed LangGraph checkpointer.
 */
export const initializeCheckpointer = () => {
  return new MongoCheckpointer();
};

/**
 * Generates the config object required by LangGraph to track a thread.
 * @param {string} threadId - Unique identifier for the conversation/execution
 */
export const getThreadConfig = (threadId) => {
  return {
    configurable: {
      thread_id: threadId,
    },
  };
};

// 2. Semantic / Long-Term Memory (Vector Store Integration)

/**
 * Stores a specific fact or thought into ChromaDB.
 * @param {string} projectId - The project namespace
 * @param {string} text - The content to remember
 * @param {object} metadata - Additional tags (e.g., repositoryId, author)
 */
export const rememberFact = async (projectId, text, metadata = {}) => {
  const doc = new Document({
    pageContent: text,
    metadata: {
      type: 'agent_memory',
      timestamp: new Date().toISOString(),
      ...metadata,
    },
  });

  await storeDocuments(projectId, [doc]);
  return true;
};

/**
 * Recalls project-level context by searching the vector store.
 * @param {string} projectId - The project namespace
 * @param {string} query - What the agent is looking for
 * @param {number} k - Number of results
 */
export const recallProjectMemory = async (projectId, query, k = 4) => {
  // Can be extended with metadata filters in Langchain if needed
  return await searchDocuments(projectId, query, k);
};

/**
 * Retrieves highly specific context scoped only to a particular repository.
 * Note: Langchain Chroma integration supports metadata filtering depending on the implementation.
 * We'll fetch results and filter in-memory if native filtering isn't passed down.
 */
export const recallRepositoryMemory = async (projectId, repositoryId, query, k = 4) => {
  // Ideally, use a metadata filter in Chroma. For simplicity and robustness across versions,
  // we fetch slightly more and filter manually, or pass a filter object if supported.
  
  // Note: searchDocuments doesn't currently support passing filters down.
  // A robust implementation would update vectorstore.service to accept filters.
  // For now, we perform a standard search and filter the array.
  const rawResults = await searchDocuments(projectId, query, k * 2);
  
  const filtered = rawResults.filter(
    (doc) => doc.metadata.repositoryId === repositoryId.toString()
  );

  return filtered.slice(0, k);
};
