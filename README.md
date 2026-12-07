# AutoDev AI

AutoDev AI is a full-stack autonomous software engineering workspace powered by **LangGraph**, **Google Gemini**, **Model Context Protocol (MCP)** tools, **ChromaDB**, **MongoDB**, **Express**, **Socket.IO**, and **React (Vite)**.

## Architecture Overview

- **`backend/`**: Express REST API, Socket.IO real-time execution streaming, LangGraph multi-agent workflow engine (`backend/workflows/`), MCP tool server & executor (`backend/mcp/`), MongoDB models (`backend/models/`), and services (`backend/services/`).
- **`frontend/`**: React + Vite web application (`frontend/src/`) with project management, GitHub import, live agent execution workspace, and file change approval panel.
- **`docker-compose.yml`**: Runs ChromaDB vector store on port `8000`.

## Key Features & Security Controls

- **Durable Workflow Persistence**: LangGraph checkpoints and pending writes are persisted in MongoDB via `MongoCheckpointer` (`backend/workflows/mongoCheckpointer.js`), preserving active workflows and human-in-the-loop approval pauses across restarts.
- **Thread & Socket.IO Authorization**: Every workflow thread is bound to `userId` and `projectId` (`WorkflowThread`). Both REST endpoints (`/api/workspace/:threadId`) and Socket.IO (`join_thread`) authenticate the user and verify thread ownership server-side.
- **Secure GitHub OAuth & Token Encryption**: GitHub OAuth uses a short-lived, single-use `OAuthState` record (`POST /api/github/auth/init` or cookie-authenticated `GET /api/github/auth`) without passing JWTs in URLs. GitHub access tokens are encrypted at rest with AES-256-GCM (`backend/utils/crypto.js`), excluded from default Mongoose queries, and revoked/deleted on disconnect (`DELETE /api/github/disconnect`).
- **Safe Git Operations**: Repository cloning is consolidated in `backend/services/git.service.js` using transient `http.extraheader` configuration instead of embedding tokens in clone URLs.
- **Repository File Safety**: Tree, directory, metadata, content, and search APIs use authenticated ownership checks and repository-bound path resolution. Text file reads reject binary files and files over 5 MB.
- **Monaco Workspace**: The React workspace uses Monaco for read-only file viewing and Monaco Diff Editor for side-by-side change review.
- **Request Validation & Rate Limiting**: Shared Zod schemas (`backend/validators/schemas.js`), centralized error classification (`backend/utils/errors.js`), and sliding-window rate limiting (`backend/middlewares/rateLimit.middleware.js`).

## Quick Start

1. **Start ChromaDB** (optional for vector indexing):
   ```bash
   docker compose up -d
   ```

   The full Compose stack starts MongoDB, ChromaDB, the backend, and the production frontend. It requires `backend/.env` to contain the required secrets.

   ```bash
   docker compose up --build -d
   ```

   The frontend is then available at `http://localhost:8080` and the API at `http://localhost:5000`.

2. **Configure Backend Environment**:
   Copy `backend/.env.example` to `backend/.env` and set:
   - `MONGO_URI`
   - `JWT_ACCESS_SECRET`
   - `JWT_REFRESH_SECRET`
   - `TOKEN_ENCRYPTION_KEY`
   - `GEMINI_API_KEY` (or `GOOGLE_API_KEY`)
   - `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` (for GitHub OAuth)
   - `CLERK_SECRET_KEY` (for Clerk authentication)

   Configure the frontend in `frontend/.env` with `VITE_CLERK_PUBLISHABLE_KEY`. In Clerk Dashboard, enable Google, GitHub, and Hugging Face under social connections.

3. **Install Dependencies & Run**:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   npm run dev:backend
   npm run dev:frontend
   ```

4. **Run Automated Tests**:
   ```bash
   npm test
   ```

## Documentation

- [Backend README](backend/README.md)
- [API Reference](backend/docs/api.md)
- [Architecture Guide](backend/docs/architecture.md)
