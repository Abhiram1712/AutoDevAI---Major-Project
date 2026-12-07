/**
 * Tests for parseArchitectOutput — the Architect Agent output normalizer.
 * Run: node --experimental-vm-modules backend/tests/architect.test.js
 *   or: node backend/tests/architect.test.js  (Node ≥ 18 with ESM flag if needed)
 */

import { parseArchitectOutput } from '../workflows/nodes/architect.js';

const VALID_OBJECT = {
  folderStructure: '```text\nroot/\n├── index.html\n└── js/\n   └── main.js\n```',
  apiDesign: '| Method | Path | Description |\n| GET | /about | About page |',
  databaseSchema: '```json\n{ "collection": "portfolio" }\n```',
  classDiagram: '```mermaid\nclassDiagram\n  class App\n```',
  sequenceDiagram: '```mermaid\nsequenceDiagram\n  Client->>Server: GET /\n```',
};

let passed = 0;
let failed = 0;

function assert(label, fn) {
  try {
    fn();
    console.log(`  ✓  ${label}`);
    passed++;
  } catch (e) {
    console.error(`  ✗  ${label}\n     ${e.message}`);
    failed++;
  }
}

function assertThrows(label, fn) {
  try {
    fn();
    console.error(`  ✗  ${label} — expected an error but none was thrown`);
    failed++;
  } catch (e) {
    console.log(`  ✓  ${label} — threw: ${e.message.slice(0, 80)}`);
    passed++;
  }
}

console.log('\n=== Architect Output Parser Tests ===\n');

// ── Test 1: Plain object returned directly ─────────────────────────────────────
console.log('Test 1: Structured object returned directly');
assert('returns parsed object', () => {
  const result = parseArchitectOutput({ ...VALID_OBJECT });
  if (result.folderStructure !== VALID_OBJECT.folderStructure) throw new Error('folderStructure mismatch');
  if (typeof result.apiDesign !== 'string') throw new Error('apiDesign not a string');
});

// ── Test 2: Serialized JSON string ─────────────────────────────────────────────
console.log('\nTest 2: Serialized JSON string returned');
assert('parses JSON string once', () => {
  const raw = JSON.stringify(VALID_OBJECT);
  const result = parseArchitectOutput(raw);
  if (result.classDiagram !== VALID_OBJECT.classDiagram) throw new Error('classDiagram mismatch');
});

// ── Test 3: JSON wrapped in ```json fences ──────────────────────────────────────
console.log('\nTest 3: JSON wrapped in ```json fences');
assert('strips fence and parses', () => {
  const raw = '```json\n' + JSON.stringify(VALID_OBJECT) + '\n```';
  const result = parseArchitectOutput(raw);
  if (result.sequenceDiagram !== VALID_OBJECT.sequenceDiagram) throw new Error('sequenceDiagram mismatch');
});

// ── Test 4: Markdown/code fences INSIDE field values ──────────────────────────
console.log('\nTest 4: Markdown/code fences inside JSON field values');
assert('field content with nested fences is preserved as-is', () => {
  const withFences = {
    ...VALID_OBJECT,
    databaseSchema: '```json\n{ "users": { "id": "ObjectId", "name": "string" } }\n```',
  };
  const result = parseArchitectOutput({ ...withFences });
  if (!result.databaseSchema.includes('```json')) throw new Error('nested fence was stripped');
});

// ── Test 5: Malformed JSON ─────────────────────────────────────────────────────
console.log('\nTest 5: Malformed JSON string');
assertThrows('throws controlled error', () => {
  parseArchitectOutput('{ folderStructure: bad json %%% }');
});

// ── Test 6: Missing required field ─────────────────────────────────────────────
console.log('\nTest 6: Missing required field (databaseSchema absent)');
assertThrows('Zod validation catches missing field', () => {
  const incomplete = { ...VALID_OBJECT };
  delete incomplete.databaseSchema;
  parseArchitectOutput(incomplete);
});

// ── Summary ────────────────────────────────────────────────────────────────────
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
if (failed > 0) process.exit(1);
