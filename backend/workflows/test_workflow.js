import { executeWorkflow } from './engine.js';

const runTest = async () => {
  const threadId = 'thread_123';
  
  const initialState = {
    projectId: 'test_project_123',
    repositoryId: 'test_repo_456',
    plan: 'Implement initial authentication flow',
  };

  console.log('\n>>> FIRST INVOCATION <<<');
  const result1 = await executeWorkflow(initialState, threadId);
  console.log('\nResult 1 Current Step:', result1.currentStep);

  console.log('\n>>> SECOND INVOCATION (Using same Thread ID) <<<');
  // Pass null or partial state; the checkpointer should remember the rest
  const result2 = await executeWorkflow({ currentStep: 'Restarted' }, threadId);
  
  console.log('\n--- Final State Result ---');
  console.log('Retained Project ID from Memory:', result2.projectId);
  console.log('Current Step:', result2.currentStep);
};

runTest();
