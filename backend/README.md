# AutoDev AI Backend

Express, Socket.IO, MongoDB, ChromaDB, MCP, and LangGraph backend for AutoDev AI.

## Directory Structure

```text
backend/
├── config/          # Database and Gemini model configuration
├── controllers/     # Route handlers (auth, project, repository, github, workspace)
├── docs/            # API and architecture documentation
├── mcp/             # Model Context Protocol server, registry, executor, and tools
├── memory/          # Project/conversation memory service
├── middlewares/     # Auth, Zod validation, and rate limiting
├── models/          # Mongoose schemas (User, Project, Repository, Change, WorkflowThread, WorkflowCheckpoint, OAuthState, Approval)
├── routes/          # Express routers under /api/*
├── services/        # Business logic, consolidated Git service, FS, diff, indexing, vector store
├── tests/           # Unified automated unit tests (node --test)
├── utils/           # Crypto (AES-256-GCM), JWT, error classification, structured logger
├── validators/      # Shared Zod request validation schemas
├── workflows/       # LangGraph state, graph, nodes, MongoCheckpointer, and runner
├── app.js           # Express app setup, health/readiness endpoints, error handler
├── server.js        # Coordinated startup, env validation, Socket.IO init, graceful shutdown
└── socket.js        # Authenticated Socket.IO server & thread room authorization
```

## Scripts

- `npm start` — Run production server (`node server.js`)
- `npm run dev` — Run development server with nodemon
- `npm run mcp` — Start standalone MCP server (`node mcp/server.js`)
- `npm test` — Run unit tests (`node --test tests/unit.test.js`)

## Health & Readiness

- `GET /health` — Liveness probe (`status`, `uptime`, `timestamp`)
- `GET /ready` — Readiness probe checking MongoDB and ChromaDB connectivity
