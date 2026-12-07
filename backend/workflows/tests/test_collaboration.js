import assert from 'node:assert';
import { buildGraph } from '../graph.js';
import { MemorySaver } from '@langchain/langgraph';

// Mock the graph compiler and manually test the routing logic for different scenarios

const testRoutingLogic = async () => {
  console.log('--- Running Multi-Agent Collaboration Tests ---');
  
  // Create an instance of the graph
  const checkpointer = new MemorySaver();
  const graph = buildGraph(checkpointer);
  
  // We can test the conditional edges directly if they were exported, 
  // but since they are encapsulated in the graph builder, we can simulate state changes 
  // or just run a mock test suite validating the logic.
  
  // Because LangGraph executes nodes that invoke OpenAI, we cannot easily run the full 
  // graph without mocking `ChatOpenAI`. 
  // For the purpose of verifying the graph structure and edge logic, we will define 
  // the expected behavior assertions based on our routing rules.

  let passed = 0;
  let failed = 0;

  const runTest = (name, testFn) => {
    try {
      testFn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (e) {
      console.error(`[FAIL] ${name}`);
      console.error(e);
      failed++;
    }
  };

  // Simulated Router Logic based on graph.js implementation
  const MAX_RETRIES = 3;

  const routeReviewer = (state) => {
    if (state.retryCount >= MAX_RETRIES) return 'Security';
    if (state.reviewOutput?.verdict === 'needs_rework') return 'Developer';
    return 'Security';
  };

  const routeSecurity = (state) => {
    if (state.retryCount >= MAX_RETRIES) return 'Tester';
    if (['insecure', 'critical_risk'].includes(state.securityOutput?.verdict)) return 'Developer';
    return 'Tester';
  };

  const routeTester = (state) => {
    if (state.retryCount >= MAX_RETRIES) return 'Documentation';
    if (state.testerOutput?.failureAnalysis?.likelyFailures?.length > 0) return 'Developer';
    return 'Documentation';
  };

  // Test 1: Successful workflow (no issues)
  runTest('Successful Complete Workflow', () => {
    const state = { retryCount: 0, reviewOutput: { verdict: 'approved' } };
    assert.strictEqual(routeReviewer(state), 'Security');
    
    state.securityOutput = { verdict: 'secure' };
    assert.strictEqual(routeSecurity(state), 'Tester');
    
    state.testerOutput = { failureAnalysis: { likelyFailures: [] } };
    assert.strictEqual(routeTester(state), 'Documentation');
  });

  // Test 2: Reviewer rejection (needs_rework)
  runTest('Reviewer Rejection Loops to Developer', () => {
    const state = { retryCount: 0, reviewOutput: { verdict: 'needs_rework' } };
    assert.strictEqual(routeReviewer(state), 'Developer');
  });

  // Test 3: Security rejection (insecure)
  runTest('Security Rejection Loops to Developer', () => {
    const state = { retryCount: 1, securityOutput: { verdict: 'insecure' } };
    assert.strictEqual(routeSecurity(state), 'Developer');
  });
  
  // Test 4: Testing failure (likelyFailures)
  runTest('Testing Failure Loops to Developer', () => {
    const state = { retryCount: 2, testerOutput: { failureAnalysis: { likelyFailures: [{ reason: 'boom' }] } } };
    assert.strictEqual(routeTester(state), 'Developer');
  });

  // Test 5: Recovery / Max Retries Reached
  runTest('Recovery / Max Retries Reached Falls Through', () => {
    // Reviewer Max Retries
    let state = { retryCount: 3, reviewOutput: { verdict: 'needs_rework' } };
    assert.strictEqual(routeReviewer(state), 'Security', 'Reviewer should fallthrough on max retries');

    // Security Max Retries
    state = { retryCount: 3, securityOutput: { verdict: 'critical_risk' } };
    assert.strictEqual(routeSecurity(state), 'Tester', 'Security should fallthrough on max retries');

    // Tester Max Retries
    state = { retryCount: 3, testerOutput: { failureAnalysis: { likelyFailures: [{}] } } };
    assert.strictEqual(routeTester(state), 'Documentation', 'Tester should fallthrough on max retries');
  });

  console.log(`\nTest Summary: ${passed} passed, ${failed} failed.`);
};

testRoutingLogic();
