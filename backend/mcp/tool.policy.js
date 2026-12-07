const WRITE_TOOLS = new Set(['write_file', 'create_file', 'edit_file', 'delete_file']);
const EXECUTION_TOOLS = new Set(['run_tests', 'run_linter', 'execute_terminal_command']);

export const getToolRisk = (toolName) => {
  if (WRITE_TOOLS.has(toolName)) return 'write';
  if (EXECUTION_TOOLS.has(toolName)) return 'execution';
  return 'read';
};

export const authorizeTool = (toolName, options = {}) => {
  const risk = getToolRisk(toolName);
  if (risk === 'write' && options.approved !== true) return { allowed: false, message: `Tool "${toolName}" requires an approved change context.` };
  if (risk === 'execution' && options.allowExecution !== true) return { allowed: false, message: `Tool "${toolName}" requires an isolated execution context.` };
  return { allowed: true, risk };
};
