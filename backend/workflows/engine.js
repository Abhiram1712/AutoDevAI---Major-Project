import { getWorkflowApp } from './runner.js';
import { getThreadConfig } from '../memory/memory.service.js';

/**
 * Executes the LangGraph workflow given an initial state.
 * @param {object} initialState - The initial values for the agentStateChannels.
 * @param {string} threadId - Unique identifier for the conversation/execution
 */
export const executeWorkflow = async (initialState, threadId = 'default_thread') => {
  try {
    const app = getWorkflowApp();
    const config = getThreadConfig(threadId);

    console.log(`--- Starting LangGraph Workflow [Thread: ${threadId}] ---`);
    console.log('Initial State:', initialState);

    // Invoke the graph passing the thread config
    // The graph returns the final accumulated state once it reaches the END node.
    const finalState = await app.invoke(initialState, config);

    console.log('--- Workflow Completed ---');
    
    return finalState;
  } catch (error) {
    console.error('Workflow Execution Error:', error);
    throw new Error(`Failed to execute workflow: ${error.message}`);
  }
};
