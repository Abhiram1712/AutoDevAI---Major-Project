import { buildGraph } from './graph.js';
import { MemorySaver } from '@langchain/langgraph';

const testGithubApprovalFlow = async () => {
  const checkpointer = new MemorySaver();
  const app = buildGraph(checkpointer);

  const threadId = 'test-git-approval-' + Date.now();
  const config = { configurable: { thread_id: threadId } };

  // 1. Setup a fake state that is already at the Github node
  // By omitting a decision, it should generate a plan and halt.
  const initialState = {
    messages: [],
    developerOutput: {
      summary: 'Added JWT Authentication',
      newFiles: [{ path: 'test_auth.js', description: 'auth test', content: '// test' }]
    },
    // Bypass previous approval
    approvalDecision: 'approved'
  };

  console.log('--- RUNNING GRAPH TO GITHUB PLAN ---');
  // We use node filtering or just let it run.
  // Actually, to just test the node isolation:
  const stream1 = await app.stream(initialState, { ...config, streamMode: 'values' });
  let finalState1;
  for await (const chunk of stream1) {
    finalState1 = chunk;
  }
  
  // Notice that finalState1 should now have `pendingGitApproval` populated.
  console.log('\n--- GRAPH HALTED ---');
  console.log('Pending Git Approval:', JSON.stringify(finalState1.pendingGitApproval, null, 2));

  if (!finalState1.pendingGitApproval) {
    console.error('Test Failed: Graph did not halt with a pending git approval.');
    return;
  }

  // 2. Simulate user approving the git plan
  console.log('\n--- SIMULATING USER APPROVAL ---');
  const stream2 = await app.stream({
    gitDecision: 'approved',
    // Note: in a real app, github.service will fail here unless test_auth.js actually exists in the git repo.
    // So we expect an error or a failure log during checkout/commit if it doesn't match real files.
  }, config);

  for await (const chunk of stream2) {
    console.log(Object.keys(chunk));
  }
};

testGithubApprovalFlow().catch(console.error);
