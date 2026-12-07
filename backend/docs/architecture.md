# AutoDev AI — Architecture

## System Components

1. **API Layer (`backend/routes/`, `backend/controllers/`, `backend/middlewares/`, `backend/validators/`)**
   - Express 4 application with CORS, cookie-parser, JSON body limit (`2mb`), and sliding-window rate limiting (`rateLimit.middleware.js`).
   - Request parameters, queries, and bodies are validated via Zod schemas (`validators/schemas.js` + `validate.middleware.js`).
   - Errors are classified centrally in `app.js` using `classifyError` (`utils/errors.js`).

2. **Real-Time Streaming (`backend/socket.js`)**
   - Socket.IO server authenticates every handshake via `verifyAccessToken`.
   - Room membership (`join_thread`) is authorized against `WorkflowThread` ownership in MongoDB.
   - Deep modules emit execution events (`agent_active`, `tool_start`, `tool_end`, `log_entry`) through `liveExecutionEvents`.

3. **LangGraph Workflow Engine (`backend/workflows/`)**
   - Multi-agent graph (`graph.js`) with nodes in `workflows/nodes/`: Analyzer, Planner, Architect, Developer, Reviewer, Security, Tester, Documentation, Approval, Execution, and GitHub.
   - `runner.js` lazily initializes `workflowApp` with `MongoCheckpointer` (`workflows/mongoCheckpointer.js`), persisting checkpoints (`WorkflowCheckpoint`) and pending writes (`WorkflowWrite`) in MongoDB.

4. **MCP Tooling (`backend/mcp/`)**
   - `tool.registry.js` and `tool.executor.js` expose file, repository search, diff, linter, test, and documentation tools used by workflow nodes and change-approval endpoints.
   - `tool.policy.js` centralizes risk decisions: writes require approved context and execution tools require explicit isolated-execution context.

5. **Git & GitHub Integration (`backend/services/git.service.js`, `backend/services/github.service.js`, `backend/utils/crypto.js`)**
   - `git.service.js` is the single cloning service for both public and authenticated repositories, passing credentials via transient `-c http.https://github.com/.extraheader=...` instead of URL-embedded tokens.
   - GitHub OAuth tokens are encrypted at rest using AES-256-GCM (`utils/crypto.js`) and OAuth initiation uses single-use `OAuthState` records.

6. **Safe Change Application (`backend/utils/file-hash.js`, `backend/controllers/workspace.controller.js`)
   - Every generated change stores a SHA-256 hash of the original file content (or a missing-file snapshot for additions).
   - Single-file and approve-all application paths recheck the repository immediately before writing.
   - Concurrent edits are never overwritten; mismatches are recorded as `stale` and surfaced as `409 STALE_CHANGE` for single-file approval.

7. **Execution History (`backend/models/Execution.js`, `backend/workflows/runner.js`)
   - Each workflow thread has a durable execution record scoped to its authenticated user and project.
   - Lifecycle events, agent completion events, approval pauses, failures, duration and revision count are persisted in MongoDB.
   - History is exposed through authenticated workspace history endpoints.

8. **MCP Safety**
   - Terminal execution is disabled by default and requires explicit `ALLOW_TERMINAL_COMMANDS=true` in a trusted isolated worker.
   - Socket tool arguments and event metadata are redacted before client broadcast.

9. **Repository Explorer**
   - Repository search is scoped through the owning project and skips binary and oversized files.
   - File reads resolve paths relative to the authorized repository root.

10. **Git and Execution Controls**
   - Authorized repositories expose branch and working-tree status through the repository API.
   - Evaluation scenarios are defined in `backend/evaluation/tasks.json` and validated by `evaluation/runner.js`.
   - Test and linter MCP tools accept only known command families and enforce output/time limits.
