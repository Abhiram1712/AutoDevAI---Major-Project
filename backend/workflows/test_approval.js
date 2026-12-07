import { buildGraph } from './graph.js';
import { MemorySaver } from '@langchain/langgraph';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' });

const testApprovalFlow = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the graph.');
    return;
  }

  // Connect to DB to test the Approval model persistence
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');
  } catch (err) {
    console.warn('Could not connect to MongoDB. Proceeding without persistence.');
  }

  const checkpointer = new MemorySaver();
  const app = buildGraph(checkpointer);
  
  // We use a fixed threadId so we can "resume" the state later
  const threadConfig = { configurable: { thread_id: "test_approval_thread_1" } };

  // 1. Initial State Injection (Simulating the end of Documentation Node)
  const initialState = {
    projectId: new mongoose.Types.ObjectId().toString(),
    developerOutput: {
      summary: 'Added a simple hello world file.',
      newFiles: [{ path: 'backend/scratch_hello.txt', content: 'Hello World from Execution Node!' }],
    },
    securityOutput: { riskScore: 0 },
    documentationOutput: { summary: 'No docs generated.' },
  };

  console.log('\n=== PHASE 1: Graph reaches Approval Node ===');
  
  // We'll jump directly to the Approval node for testing
  for await (const chunk of await app.stream({ ...initialState }, { ...threadConfig, subgraphs: false })) {
    const nodeName = Object.keys(chunk)[0];
    const nodeState = chunk[nodeName];
    console.log(`[Graph] Executed node: ${nodeName}`);
    
    // The graph should stop here because routeApproval returns END when decision is null
    if (nodeName === 'Approval') {
      console.log(`[Graph] State pendingApproval summary: ${nodeState.pendingApproval?.summary}`);
      console.log(`[Graph] Current Step: ${nodeState.currentStep}`);
    }
  }

  console.log('\n... Human reviews the pendingApproval in the UI/DB ...');
  
  console.log('\n=== PHASE 2: Human Resumes Graph with "Approved" ===');
  
  // We resume the graph by injecting the approval decision into state.
  // Because the graph ended at Approval, we technically just invoke the graph again
  // starting from Approval, OR we can just pass the state to the Execution node directly for unit testing,
  // but to test the conditional edge, we can start from Approval by using app.invoke.
  
  // Actually, LangGraph's standard way to resume from an interrupt is to update the state and invoke again.
  // Since we set our conditional edge to END when pending, the graph completed. 
  // To simulate resuming, we just pass the updated state into the workflow starting at Approval.
  // Note: For a real production app, if the graph ended, we'd invoke starting at the next node, 
  // or we use LangGraph's native `interrupt` which pauses *within* the run. 
  // For this architecture, since Approval -> END when pending, we'll invoke the graph starting at Approval.
  
  const resumeState = {
    approvalDecision: 'approved',
  };

  for await (const chunk of await app.stream(resumeState, { ...threadConfig, subgraphs: false })) {
    const nodeName = Object.keys(chunk)[0];
    console.log(`[Graph Resumed] Executed node: ${nodeName}`);
    if (nodeName === 'Execution') {
      console.log(`[Graph] Execution complete. Check backend/scratch_hello.txt`);
    }
  }

  mongoose.disconnect();
};

testApprovalFlow();
