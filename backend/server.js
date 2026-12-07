import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './config/db.js';
import { initSocket } from './socket.js';
import { checkChromaHealth } from './services/vectorstore.service.js';
import logger from './utils/logger.js';

export const validateEnv = (env = process.env) => {
  const requiredEnvVars = ['MONGO_URI', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  if (env.NODE_ENV === 'production') {
    requiredEnvVars.push('TOKEN_ENCRYPTION_KEY');
  }

  const missing = requiredEnvVars.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  if (!env.TOKEN_ENCRYPTION_KEY) {
    logger.warn('TOKEN_ENCRYPTION_KEY is not set; using derived development key for token encryption.');
  }

  if (!env.GEMINI_API_KEY && !env.GOOGLE_API_KEY) {
    logger.warn('GEMINI_API_KEY or GOOGLE_API_KEY is not set. LLM workflows will fail.');
  }
};

const startServer = async () => {
  try {
    validateEnv();
  } catch (err) {
    logger.error(`[FATAL] ${err.message}`);
    process.exit(1);
  }

  const PORT = process.env.PORT || 5000;

  try {
    await connectDB();

    try {
      const health = await checkChromaHealth();
      if (health.ok) {
        logger.info(`ChromaDB connected at ${process.env.CHROMA_URL || 'http://localhost:8000'}`, {
          version: health.version,
        });
      } else {
        logger.warn(`ChromaDB unavailable at ${process.env.CHROMA_URL || 'http://localhost:8000'}`, {
          error: health.error,
        });
      }
    } catch (err) {
      logger.warn('ChromaDB health check failed', { error: err.message });
    }

    const httpServer = http.createServer(app);
    initSocket(httpServer);

    httpServer.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT}`);
    });

    const shutdown = async (signal) => {
      logger.info(`Received ${signal}, shutting down gracefully...`);
      httpServer.close(async () => {
        try {
          await mongoose.connection.close();
          logger.info('MongoDB connection closed.');
        } catch (err) {
          logger.error('Error closing MongoDB connection', { error: err.message });
        }
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    logger.error('[FATAL] Failed to start server', { error: err.message });
    process.exit(1);
  }
};

// Only auto-start when executed directly (allows importing validateEnv in tests)
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  startServer();
} else if (!process.env.NODE_TEST_CONTEXT) {
  startServer();
}
