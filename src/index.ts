import './config/env'; // Validate all environment variables immediately on startup
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import * as Sentry from '@sentry/node';

// Import Redis and background worker queue for compliance logging
import { redis } from './config/redis';
import { AuditQueueProcessor } from './services/auditQueueProcessor';

// Import middlewares
import { errorHandler } from './middleware/errorHandler';
import { auditTimerMiddleware } from './middleware/auditLogger';
import { inputSanitizationMiddleware } from './middleware/sanitization';
import { requestContext } from './middleware/requestContext';
import { logger } from './utils/logger';

// Import route registrations and services
import { registerRoutes } from './routes';
import { MarketDaemon } from './services/marketDaemon';
import { verifyMongoIndexes } from './production/indexVerification';

// Load environment variables
dotenv.config();

// Initialize Sentry (if SENTRY_DSN is empty, it acts as a graceful no-op)
Sentry.init({
  dsn: process.env.SENTRY_DSN || undefined,
  tracesSampleRate: 0.1,
});
console.log(`[SENTRY] Initialized (Status: ${process.env.SENTRY_DSN ? 'ACTIVE' : 'DISABLED - Add SENTRY_DSN to .env to activate'}).`);

// --- Process-level crash safety net ---
// Route handlers are wrapped with asyncHandler so request rejections reach the
// central errorHandler. These guard the truly-unexpected: stray rejections and
// synchronous faults outside any request. An unhandledRejection is logged and
// captured but does NOT kill the process (a single stray promise shouldn't take
// the service down). An uncaughtException leaves the process in an undefined
// state, so we capture, then exit and let the orchestrator (Docker
// restart: always) bring up a clean instance.
process.on('unhandledRejection', (reason: unknown) => {
  console.error('[PROCESS] Unhandled promise rejection:', reason);
  try {
    Sentry.captureException(reason instanceof Error ? reason : new Error(String(reason)), {
      tags: { fault: 'unhandledRejection' },
    });
  } catch (_e) { /* best-effort */ }
});

process.on('uncaughtException', (err: Error) => {
  console.error('[PROCESS] Uncaught exception — terminating for a clean restart:', err);
  try {
    Sentry.captureException(err, { tags: { fault: 'uncaughtException' } });
  } catch (_e) { /* best-effort */ }
  // Give Sentry a brief moment to flush, then exit.
  setTimeout(() => process.exit(1), 500).unref();
});

const app = express();
const PORT = process.env.PORT || 4000;

// Behind a reverse proxy/load balancer, trust X-Forwarded-* so req.ip reflects
// the real client (used by auth-event logging and the brute-force lockout).
app.set('trust proxy', true);

// Initialize Sentry request & performance handlers early
app.use(Sentry.Handlers.requestHandler());
app.use(Sentry.Handlers.tracingHandler());

// Assign a correlation id + structured access logging + metrics to every request
app.use(requestContext);

// Security & utility standard Express middlewares
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        scriptSrcAttr: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        connectSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https://*'],
      },
    },
  })
);
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  'http://localhost:4000',
];
app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));
const jsonLimit = process.env.INPUT_SANITIZATION_ENABLED === 'true' ? '100kb' : '1mb';
app.use(express.json({ limit: jsonLimit }));
app.use(express.urlencoded({ extended: true, limit: jsonLimit }));
app.use(inputSanitizationMiddleware);
app.use(auditTimerMiddleware);

// Register routes from centralized module
registerRoutes(app);

// Sentry Error Handler middleware
app.use(Sentry.Handlers.errorHandler());

// Global central compliance safe error handler
app.use(errorHandler);

// Establish database connection and run server
const mongoUrl = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear';

// MongoDB connection event handlers
mongoose.connection.on('error', (err) => {
  console.error('[MONGODB] Connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('[MONGODB] Disconnected. Mongoose will auto-reconnect.');
});

mongoose.connection.on('reconnected', () => {
  console.log('[MONGODB] Reconnected successfully.');
});

mongoose
  .connect(mongoUrl, {
    maxPoolSize: 100,
    minPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  })
  .then(async () => {
    console.log('MongoDB connected successfully (Connection pool size: 100).');
    
    // Run compound index verification
    await verifyMongoIndexes();
    
    // Seed initial mock quotes and start price fluctuation background task
    await MarketDaemon.initializeQuotes();
    MarketDaemon.startFluctuationLoop(5000);

    // Start background worker queue processor for blockchain-ledger logging
    AuditQueueProcessor.startWorker();

    const server = app.listen(PORT, () => {
      logger.info('server_listening', { port: PORT, service: 'slay-the-bear-compliance-backend' });
    });

    // Graceful Teardown and Resource Cleanup Hooks
    const gracefulTeardown = async (signal: string) => {
      console.log(`\n[SHUTDOWN] Received ${signal}. Initiating production graceful shutdown...`);

      // Forceful termination watchdog — if shutdown hangs, kill after 10s
      const forceExitTimer = setTimeout(() => {
        console.error(`[SHUTDOWN] Shutdown timed out. Forcefully terminating process after ${signal}.`);
        process.exit(1);
      }, 10000);
      forceExitTimer.unref();

      // Stop new requests from coming in
      server.close(() => {
        console.log('[SHUTDOWN] HTTP server closed for new connections.');
      });

      // Stop the compliance background worker queue
      try {
        AuditQueueProcessor.stopWorker();
      } catch (err) {
        console.error('[SHUTDOWN] Failed to stop Audit background worker:', err);
      }

      // Stop the price fluctuation loop daemon
      try {
        MarketDaemon.stopFluctuationLoop();
      } catch (err) {
        console.error('[SHUTDOWN] Failed to stop Market fluctuation loop:', err);
      }

      // Close database connections
      try {
        await mongoose.connection.close();
        console.log('[SHUTDOWN] MongoDB connection closed safely.');
      } catch (err) {
        console.error('[SHUTDOWN] Error closing MongoDB connection:', err);
      }

      try {
        await redis.quit();
        console.log('[SHUTDOWN] Redis connection terminated safely.');
      } catch (err) {
        console.error('[SHUTDOWN] Error closing Redis client:', err);
      }

      clearTimeout(forceExitTimer);
      console.log('[SHUTDOWN] Graceful shutdown sequence completed. Terminating process.');
      process.exit(0);
    };

    process.on('SIGINT', () => gracefulTeardown('SIGINT'));
    process.on('SIGTERM', () => gracefulTeardown('SIGTERM'));
  })
  .catch((err) => {
    logger.error('startup_db_connection_failed', {
      message: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });

export default app;
