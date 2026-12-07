# AutoDev AI Development Roadmap

This roadmap follows the Project Implementation Plan and replaces any previous completion claims with evidence-based status.

Development process:

`INSPECT -> VERIFY -> PLAN -> IMPLEMENT -> TEST -> DOCUMENT`

## Phase status

| Phase | Area | Status | Audit evidence / acceptance gap |
|---|---|---|---|
| 0 | Audit and development planning | COMPLETE | Codebase structure, routes, models, services, workflows, MCP, frontend, tests, and build configuration reviewed. Existing claims were reconciled with runtime evidence. No application code was changed during the audit. |
| 1 | Repository explorer and file viewer | IMPLEMENTED / NEEDS LIVE VERIFICATION | Backend tree, directory, metadata, file-content, search, ownership, traversal, symlink, binary, and 5 MB file guards exist. Monaco read/diff integrations were added; live route/database verification remains. |
| 2 | AI change management and diff engine | IMPLEMENTED / NEEDS LIVE VERIFICATION | `Change` model, app-side diff service/library usage, change persistence, stale hashes, Monaco diff UI, and status transitions exist. Integration persistence and full operation validation remain live-verification items. |
| 3 | Human approval and safe change application | IMPLEMENTED / NEEDS LIVE VERIFICATION | Individual and bulk approval/rejection endpoints plus graph-execution stale snapshot checks exist. Partial rollback and live stale-change integration still require database-backed verification. |
| 4 | Execution observability and history | PARTIAL | Execution, agent, tool, LLM usage, history, and Socket.IO models/events exist. Persistence and authorization need live database/socket verification. |
| 5 | Workflow reliability and failure recovery | PARTIAL | Durable Mongo checkpointer, retry configuration, revision fields, duplicate fingerprints, and cancellation metadata exist. Live failure/revision/cancellation behavior and graph routing require integration verification. |
| 6 | MCP server hardening | NEEDS VERIFICATION | Tool registration, policies, filesystem path checks, approval gating, retries, and timeout support exist. Tool scope, output limits, repository ownership propagation, and end-to-end execution require verification. |
| 7 | Git workflow and version control | PARTIAL | Git status, branch, diff, commit, clone, and branch-protection services exist. Live Git operations and explicit remote authorization workflows need verification. |
| 8 | Security hardening | PARTIAL | Authentication middleware, Zod validation, ownership checks, token encryption, rate limiting, redaction, and prompt sanitization exist. Full CORS, auth, secret, injection, and API abuse testing remains incomplete. |
| 9 | AI workflow evaluation | PARTIAL | Evaluation runner and test tooling exist, but reproducible live LLM benchmarks require valid API credentials and running dependencies. |
| 10 | Frontend workspace experience | PARTIAL | Workspace, explorer, chat, diff, and activity UI exist. Accessibility, keyboard behavior, resizable panels, Monaco-equivalent editing, loading/error states, and end-to-end behavior need verification. |
| 11 | Performance and resource management | NEEDS VERIFICATION | File-size/search limits and pagination exist, but repository and workflow load/concurrency benchmarks are absent. |
| 12 | Deployment and infrastructure | PARTIAL | Dockerfiles, Compose stack, health/readiness endpoints, and volume definitions exist. Compose configuration validates, but secrets and live multi-container startup are not verified in this environment. |
| 13 | Documentation | PARTIAL | README, backend API/architecture docs, and roadmap/status files exist, but several roadmap claims had to be reconciled and the implementation plan has not yet been fully verified. |
| 14 | Final validation and demo | NOT IMPLEMENTED | Backend unit tests and frontend build pass, but full repository-import, approval, stale-change, Git, security, evaluation, and live-LLM scenarios are not yet verified. |

## Dependency-aware priority

1. Phase 0 audit - complete
2. Phase 1 - repository explorer and file viewer
3. Phase 2 - AI change management and diff engine
4. Phase 3 - human approval and safe change application
5. Phase 4 - execution observability and history
6. Phase 5 - workflow reliability and failure recovery
7. Phase 6 - MCP hardening
8. Phase 7 - Git workflow and version control
9. Phase 8 - security hardening
10. Phase 9 - AI workflow evaluation
11. Phase 10 - frontend workspace experience
12. Phase 11 - performance
13. Phase 12 - deployment
14. Phase 13 - documentation
15. Phase 14 - final validation

## Audit findings

### Verified

- Backend is Express/ESM with MongoDB/Mongoose, JWT/Clerk authentication, LangGraph, LangChain, MCP SDK, Socket.IO, ChromaDB integration, and Git tools.
- Frontend is React/Vite/Tailwind with React Router, Socket.IO, and a custom workspace UI.
- Repository tree and file content routes exist and are protected by authentication middleware.
- Filesystem path helpers reject absolute paths and repository traversal; symlink handling is implemented.
- Change persistence and application policy structures exist.
- Mongo-backed LangGraph checkpointer code exists.
- Unit tests: 23/23 pass.
- Frontend production build passes.
- `docker compose config` passes, with blank secret variables correctly reported as unset.
- The project is not a Git repository root, so repository/branch/working-tree verification was not available for this workspace itself.

### Known risks / blockers

- No live GEMINI_API_KEY or GOOGLE_API_KEY was available during audit; live LLM behavior is unverified.
- MongoDB and ChromaDB are not confirmed running for live integration verification.
- GitHub OAuth and remote operations require live credentials.
- Monaco is not a dependency and no Monaco integration is present.
- The LangGraph `Execution` node has approval and stale-change safety gaps.
- The existing code has more completion-style claims than current runtime evidence supports.
- Frontend lint was not run because ESLint tooling is not configured in the frontend package.
- Full Docker startup was not run because required secrets were not supplied.

## Next development phase

**Selected phase:** Phase 1 - Repository Explorer and File Viewer.

Reason: it is the lowest dependency core phase and must provide a reliable independent repository browsing baseline before change and approval workflows are rebuilt or extended.

Implementation is paused pending developer approval, per the required workflow.
