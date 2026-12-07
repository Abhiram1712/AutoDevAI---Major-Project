import fs from 'node:fs/promises';
import path from 'node:path';

const manifestPath = path.join(import.meta.dirname, 'tasks.json');
const tasks = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const ids = new Set();
for (const task of tasks) {
  if (!task.id || !task.area || !task.acceptance || ids.has(task.id)) throw new Error(`Invalid evaluation task: ${task.id}`);
  ids.add(task.id);
}
console.log(JSON.stringify({ mode: process.env.EVALUATION_LIVE === 'true' ? 'live-harness-required' : 'manifest-validation', taskCount: tasks.length, tasks }, null, 2));
