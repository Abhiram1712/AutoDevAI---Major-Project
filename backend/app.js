import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import authRoutes from './routes/auth.routes.js';
import projectRoutes from './routes/project.routes.js';
import repositoryRoutes from './routes/repository.routes.js';
import githubRoutes from './routes/github.routes.js';
import workspaceRoutes from './routes/workspace.routes.js';
import { classifyError } from './utils/errors.js';
import { createRateLimiter } from './middlewares/rateLimit.middleware.js';
import { checkChromaHealth } from './services/vectorstore.service.js';

const app = express();

// Middlewares
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Rate limiters
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many authentication requests, please try again later.',
});

const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many API requests, please try again later.',
});

// Health & Readiness endpoints
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.get('/ready', async (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  let chroma = { ok: false };
  try {
    chroma = await checkChromaHealth();
  } catch {
    chroma = { ok: false };
  }

  const ready = dbReady;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    dependencies: {
      mongodb: dbReady ? 'connected' : 'disconnected',
      chromadb: chroma.ok ? 'connected' : 'unavailable',
    },
  });
});

// Routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/projects', apiLimiter, projectRoutes);
app.use('/api/repositories', apiLimiter, repositoryRoutes);
app.use('/api/github', apiLimiter, githubRoutes);
app.use('/api/workspace', apiLimiter, workspaceRoutes);

// Base route
app.get('/', (req, res) => {
  res.send('AutoDev AI Backend API is running');
});

// Centralized Error Handler
app.use((err, req, res, next) => {
  const classified = classifyError(err);

  if (classified.statusCode >= 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.stack || err.message);
  }

  res.status(classified.statusCode).json({
    message: classified.message,
    code: classified.code,
    ...(classified.details ? { errors: classified.details } : {}),
    ...(process.env.NODE_ENV !== 'production' && classified.statusCode >= 500
      ? { stack: err.stack }
      : {}),
  });
});

export default app;
