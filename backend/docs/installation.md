# Installation Guide

## Prerequisites
- Node.js (v16+)
- npm

## Setup
1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd <project-directory>
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the application:
   ```bash
   npm start
   ```

## Environment Variables
| Key | Description | Example |
| :--- | :--- | :--- |
| PORT | Port for the server | 3000 |
| NODE_ENV | Environment mode | development |

## Troubleshooting
- **Port already in use**: Ensure no other process is running on the configured port.
- **Missing dependencies**: Run `npm install` again to ensure all packages are correctly installed.
## Docker deployment

From the project root, create `backend/.env` from `backend/.env.example`, provide the required secrets, and run:

```bash
docker compose up --build -d
```

Services:

- Frontend: `http://localhost:8080`
- Backend: `http://localhost:5000`
- MongoDB: `mongodb://localhost:27017`
- ChromaDB: `http://localhost:8000`

Persistent Docker volumes retain MongoDB and ChromaDB data. Do not commit `backend/.env` or production secrets.
