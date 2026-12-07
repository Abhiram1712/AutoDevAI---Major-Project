import { plannerNode } from './nodes/planner.js';
import { HumanMessage } from '@langchain/core/messages';
import dotenv from 'dotenv';
dotenv.config({ path: '../.env' }); // Adjust path based on where you run this from

const testPlanner = async () => {
  if (!process.env.OPENAI_API_KEY) {
    console.warn('\n⚠️ OPENAI_API_KEY is not set. Please set it to test the planner.');
    return;
  }

  // Create a mock state matching the AgentState schema
  const mockState = {
    messages: [
      new HumanMessage("Please add a user login page to the frontend using React and Tailwind CSS.")
    ],
    projectId: 'test_project_id',
    plan: { overview: '', subtasks: [] },
  };

  console.log('Invoking Planner Node...\n');
  const result = await plannerNode(mockState);
  
  console.log('\n--- Planner Result ---');
  console.log(JSON.stringify(result.plan, null, 2));
};

testPlanner();
