import { Server } from 'socket.io';
import { EventEmitter } from 'events';
import { verifyAccessToken } from './utils/jwt.js';
import User from './models/User.js';
import WorkflowThread from './models/WorkflowThread.js';
import { redactMeta } from './utils/logger.js';
import Execution from './models/Execution.js';
import { verifyToken, createClerkClient } from '@clerk/backend';

let io;
let clerkClient;

const getClerkClient = () => {
  if (!clerkClient && process.env.CLERK_SECRET_KEY) {
    clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  }
  return clerkClient;
};

export const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  // Authenticate every Socket.IO connection
  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const headerToken =
        typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7)
          : null;
      const token = socket.handshake.auth?.token || headerToken;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      let user = null;
      try {
        const decoded = verifyAccessToken(token);
        user = await User.findById(decoded.id).select('_id email name').lean();
      } catch {
        const activeClerkClient = getClerkClient();
        if (!activeClerkClient) throw new Error('Clerk not configured');
        const clerkPayload = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY });
        const clerkUser = await activeClerkClient.users.getUser(clerkPayload.sub);
        const email = clerkUser.primaryEmailAddress?.emailAddress || clerkUser.emailAddresses?.[0]?.emailAddress;
        if (!email) throw new Error('Clerk account has no email address');
        user = await User.findOneAndUpdate(
          { email: email.toLowerCase() },
          { $set: { name: clerkUser.fullName || clerkUser.firstName || email.split('@')[0] }, $setOnInsert: { email: email.toLowerCase() } },
          { new: true, upsert: true, setDefaultsOnInsert: true }
        ).select('_id email name').lean();
      }
      if (!user) {
        return next(new Error('Authentication failed: user not found'));
      }

      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Invalid or expired authentication token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Authenticated client connected: ${socket.id} (user: ${socket.user._id})`);

    // Authorize thread membership server-side before joining a room
    socket.on('join_thread', async (threadId, ack) => {
      try {
        if (typeof threadId !== 'string' || !threadId.trim() || threadId.length > 128) {
          socket.emit('thread_error', { threadId, message: 'Invalid threadId' });
          if (typeof ack === 'function') ack({ ok: false, error: 'Invalid threadId' });
          return;
        }

        const ownedThread = await WorkflowThread.exists({
          threadId: threadId.trim(),
          userId: socket.user._id,
        });

        if (!ownedThread) {
          console.warn(
            `[Socket] Unauthorized join_thread attempt by user ${socket.user._id} for thread ${threadId}`
          );
          socket.emit('thread_error', { threadId, message: 'Unauthorized to join this thread' });
          if (typeof ack === 'function') ack({ ok: false, error: 'Unauthorized' });
          return;
        }

        await socket.join(threadId.trim());
        const execution = await Execution.findOne({ executionId: threadId.trim() })
          .select('events status currentAgent currentStep')
          .lean();
        if (execution?.events?.length) {
          for (const event of execution.events.slice(-50)) {
            socket.emit('execution_event', {
              type: event.type,
              nodeName: event.nodeName,
              step: event.step,
              level: event.level,
              message: event.message,
              metadata: redactMeta(event.metadata),
              timestamp: event.timestamp,
            });
            if (event.message) {
              socket.emit('log_entry', {
                level: event.level || (event.type?.includes('failed') ? 'error' : 'info'),
                msg: event.message,
                timestamp: event.timestamp,
              });
            }
          }
        }
        console.log(`[Socket] Client ${socket.id} joined thread ${threadId}`);
        if (typeof ack === 'function') ack({ ok: true, threadId: threadId.trim() });
      } catch (err) {
        console.error(`[Socket] join_thread error:`, err.message);
        socket.emit('thread_error', { threadId, message: 'Failed to join thread' });
        if (typeof ack === 'function') ack({ ok: false, error: 'Failed to join thread' });
      }
    });

    socket.on('disconnect', () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) {
    console.warn('[Socket] Socket.io not initialized yet.');
  }
  return io;
};

/**
 * Global event emitter for Live Execution.
 * Used by deep modules (like tool.executor) to broadcast events without prop-drilling io.
 */
export const liveExecutionEvents = new EventEmitter();

// Wire the local event emitter to Socket.IO broadcasts
liveExecutionEvents.on('agent_active', ({ threadId, nodeName, step }) => {
  if (io && threadId) {
    io.to(threadId).emit('agent_active', { nodeName, step, timestamp: new Date().toISOString() });
  }
});

liveExecutionEvents.on('tool_start', ({ threadId, toolName, args }) => {
  if (io && threadId) {
    io.to(threadId).emit('tool_start', { toolName, args: redactMeta(args), timestamp: new Date().toISOString() });
  }
});

liveExecutionEvents.on('tool_end', ({ threadId, toolName, success, durationMs }) => {
  if (io && threadId) {
    io.to(threadId).emit('tool_end', { toolName, success, durationMs, timestamp: new Date().toISOString() });
  }
});

liveExecutionEvents.on('log_entry', ({ threadId, level, msg, meta }) => {
  if (io && threadId) {
    io.to(threadId).emit('log_entry', { level, msg, meta: redactMeta(meta), timestamp: new Date().toISOString() });
  }
});
