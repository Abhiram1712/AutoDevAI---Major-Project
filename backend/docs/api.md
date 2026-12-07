# AutoDev AI — API Reference

Base URL: `http://localhost:5000`

## Health & Readiness

- `GET /health` — Returns `{ status: "ok", uptime, timestamp }`.
- `GET /ready` — Checks MongoDB and ChromaDB connectivity; returns `200` when ready or `503` if MongoDB is disconnected.

## Authentication (`/api/auth`)

- `POST /api/auth/signup` — Register user (`name?`, `email`, `password`). Sets `jwt_refresh` HTTP-only cookie and returns `{ user, accessToken }`.
- `POST /api/auth/login` — Authenticate user (`email`, `password`). Sets `jwt_refresh` HTTP-only cookie and returns `{ user, accessToken }`.
- `POST /api/auth/refresh` — Issues a new `accessToken` using the `jwt_refresh` cookie.
- `POST /api/auth/logout` — Clears `jwt_refresh` cookie.
- `GET /api/auth/me` — *(Protected)* Returns current authenticated user profile.

## Projects (`/api/projects`) *(Protected)*

- `POST /api/projects` — Create a project (`name`, `githubUrl`, `description?`, `status?`).
- `GET /api/projects` — List projects owned by the authenticated user.
- `GET /api/projects/:id` — Get project by ID.
- `PUT /api/projects/:id` — Update project fields.
- `DELETE /api/projects/:id` — Delete project.

## Repositories (`/api/repositories`) *(Protected)*

- `POST /api/repositories` — Clone and import a public GitHub repository (`projectId`, `url`).
- `GET /api/repositories?projectId=<id>` — List repositories for a project.
- `GET /api/repositories/:id/tree` — Get recursive file tree for a repository.
- `GET /api/repositories/:id/files/content?path=<relPath>` — Read file content (path-traversal protected).
- `GET /api/repositories/:id/search?q=<text>&limit=<n>` — Search text files within an authorized repository and return matching lines.
- `GET /api/repositories/:id/git-status` — Return the authorized repository branch and working-tree status.

## GitHub Integration (`/api/github`)

- `POST /api/github/auth/init` — *(Protected)* Creates a single-use `OAuthState` and returns `{ authUrl }`.
- `GET /api/github/auth` — Cookie-authenticated OAuth initiation (rejects `?token=` query params).
- `GET /api/github/callback` — Exchanges OAuth `code` after atomically consuming `OAuthState`, encrypts token with AES-256-GCM, and redirects to frontend.
- `DELETE /api/github/disconnect` — *(Protected)* Revokes GitHub token (when configured) and removes stored GitHub credentials.
- `GET /api/github/repositories` — *(Protected)* Lists authenticated user's GitHub repositories.
- `POST /api/github/import` — *(Protected)* Clones a repository using transient `http.extraheader` auth and saves metadata.

## Workspace & Workflows (`/api/workspace`) *(Protected)*

- `GET /api/workspace/history` — Returns authenticated-user execution history with optional `projectId`, `status`, `limit`, and `skip` filters.
- `GET /api/workspace/history/:executionId` — Returns one authorized execution, including persisted lifecycle and agent events.
  The detail response also includes persisted `agents` and `tools` execution records.

- `POST /api/workspace/run` — Starts a LangGraph workflow (`projectId`, `repositoryId?`, `prompt`, `threadId?`), creates/verifies `WorkflowThread` ownership, and returns `202 { threadId }`.
- `GET /api/workspace/:threadId` — *(Thread owner only)* Returns persisted workflow state from `MongoCheckpointer`.
- `POST /api/workspace/:threadId/approve` — *(Thread owner only)* Submits `{ decision: "approved" | "rejected" | "modified", feedback? }` and resumes the workflow.
- `POST /api/workspace/:threadId/cancel` — *(Thread owner only)* Requests cooperative workflow cancellation.
- `GET /api/workspace/projects/:projectId/executions/:executionId/changes` — List file changes for an execution.
- `GET /api/workspace/projects/:projectId/executions/:executionId/changes/:changeId` — Get single file change detail.
- `POST /api/workspace/projects/:projectId/executions/:executionId/changes/:changeId/approve` — Apply single file change via MCP tools.
- `POST /api/workspace/projects/:projectId/executions/:executionId/changes/:changeId/reject` — Reject single file change.
- `POST /api/workspace/projects/:projectId/executions/:executionId/changes/approve-all` — Apply all pending changes and resume workflow.
- `POST /api/workspace/projects/:projectId/executions/:executionId/changes/reject-all` — Reject all pending changes and resume workflow.

Change application verifies each proposal's `originalHash` immediately before writing. If the repository file has changed since generation, the change is preserved, marked `stale`, and the endpoint returns `409 STALE_CHANGE` for single-file approval. Approve-all reports stale items individually and retains the change-set `stale` status.

If a bulk application fails after earlier files were applied, the endpoint attempts to restore those earlier files from their recorded original content. Rollback results are returned and the workflow is not resumed when the batch is incomplete.

## Socket.IO Events

- **Connection**: Requires JWT in `handshake.auth.token` or `Authorization: Bearer <token>` header.
- **`join_thread(threadId, ack)`**: Verifies `WorkflowThread` ownership for `socket.user._id` before joining room `threadId`.
- **Server Events**: `agent_active`, `tool_start`, `tool_end`, `log_entry`, `thread_error`, `workflow_error`.
