import { Express } from 'express';
import path from 'path';
import fs from 'fs';

// Middlewares
import { authMiddleware } from './middleware/auth';
import { adminMiddleware } from './middleware/admin';
import { createRateLimiter } from './middleware/enhancedRateLimiter';
import { asyncHandler as ah } from './middleware/asyncHandler';
import redis from './config/redis';
import { renderMetrics, setGauge, METRICS_CONTENT_TYPE } from './utils/metrics';

import { createSession, register, login, logout, logoutAll, refresh } from './api/auth';
import { createOnboarding } from './api/onboarding';
import { getLeaderboard } from './api/leaderboard';
import { getDailyChallenge, completeDailyChallenge } from './api/dailyChallenge';
import { getDisclosure, acceptDisclosure, getDisclosureStatus } from './api/disclosure';
import { handleChat } from './api/chat';
import { generateQuiz, submitQuiz } from './api/quiz';
import { getXPMetrics } from './api/xp';
import { getProgress } from './api/progress';
import { startSimulation, explainSimulation } from './api/simulation';
import { queryAuditLogs } from './api/audit';
import { verifyLedger, getAnalytics, getPIIOverrides, updatePIIOverrides, getAuthEvents } from './api/admin';
import { simulatorRouter } from './api/simulator';
import { healthCheck } from './api/health';
import {
  getLevels,
  getModules,
  getLessons,
  getLesson,
  completeLesson,
  getQuiz,
  submitQuiz as submitCurriculumQuiz
} from './api/curriculum';

export function registerRoutes(app: Express): void {
  // Config rate limiters per route
  const chatLimiter = createRateLimiter(30, 'chat');
  const quizGenerateLimiter = createRateLimiter(10, 'quiz-generate');
  const authLimiter = createRateLimiter(5, 'auth');
  const defaultLimiter = createRateLimiter(30, 'default');

  // Async middleware wrapped once so their rejections also reach errorHandler
  // instead of crashing the process.
  const auth = ah(authMiddleware);
  const admin = ah(adminMiddleware);

  // --- Public Routes ---
  app.get('/', (req, res) => {
    const possiblePaths = [
      path.join(__dirname, 'public/index.html'),
      path.join(__dirname, '../src/public/index.html'),
    ];
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        res.sendFile(p);
        return;
      }
    }
    res.status(404).send('Main App UI HTML file not found. Ensure it is located in src/public/index.html');
  });

  app.post('/api/auth/session', authLimiter, ah(createSession));
  app.post('/api/auth/register', authLimiter, ah(register));
  app.post('/api/auth/login', authLimiter, ah(login));
  app.post('/api/auth/refresh', authLimiter, ah(refresh));
  app.post('/api/auth/logout', defaultLimiter, auth, ah(logout));
  app.post('/api/auth/logout-all', defaultLimiter, auth, ah(logoutAll));
  app.get('/api/disclosure', ah(getDisclosure));
  app.post('/api/disclosure/accept', defaultLimiter, auth, ah(acceptDisclosure));
  app.get('/api/disclosure/status', defaultLimiter, auth, ah(getDisclosureStatus));

  // Compliance Sandbox Developer Playground Panel
  app.get('/playground', auth, (req, res) => {
    const possiblePaths = [
      path.join(__dirname, 'public/playground.html'),
      path.join(__dirname, '../src/public/playground.html'),
    ];
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        res.sendFile(p);
        return;
      }
    }
    res.status(404).send('Playground HTML panel file not found. Ensure it is located in src/public/playground.html');
  });

  // Admin Compliance Dashboard UI Panel (disabled by default in production)
  if (process.env.ADMIN_PANEL_ENABLED === 'true') {
    app.get('/admin', auth, (req, res) => {
      const possiblePaths = [
        path.join(__dirname, 'public/admin.html'),
        path.join(__dirname, '../src/public/admin.html'),
      ];
      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          res.sendFile(p);
          return;
        }
      }
      res.status(404).send('Admin HTML panel file not found. Ensure it is located in src/public/admin.html');
    });
  }

  // --- Authenticated & Rate-Limited Routes ---
  app.post('/api/chat', chatLimiter, auth, ah(handleChat));

  // --- Onboarding & Progression ---
  app.post('/api/onboarding', defaultLimiter, auth, ah(createOnboarding));

  // --- Leaderboard ---
  app.get('/api/leaderboard', defaultLimiter, auth, ah(getLeaderboard));

  // --- Daily Challenge ---
  app.get('/api/daily-challenge', defaultLimiter, auth, ah(getDailyChallenge));
  app.post('/api/daily-challenge/complete', defaultLimiter, auth, ah(completeDailyChallenge));

  app.post('/api/quiz/generate', quizGenerateLimiter, auth, ah(generateQuiz));
  app.post('/api/quiz/submit', defaultLimiter, auth, ah(submitQuiz));

  app.get('/api/xp', defaultLimiter, auth, ah(getXPMetrics));
  app.get('/api/progress', defaultLimiter, auth, ah(getProgress));

  app.post('/api/simulation/start', defaultLimiter, auth, ah(startSimulation));
  app.post('/api/simulation/explain', defaultLimiter, auth, ah(explainSimulation));

  // --- Admin Audit & Verification Dashboard API Flow ---
  app.get('/api/audit', auth, admin, ah(queryAuditLogs));
  app.get('/api/admin/ledger/verify', auth, admin, ah(verifyLedger));
  app.get('/api/admin/analytics', auth, admin, ah(getAnalytics));
  app.get('/api/admin/pii/overrides', auth, admin, ah(getPIIOverrides));
  app.post('/api/admin/pii/overrides', auth, admin, ah(updatePIIOverrides));
  app.get('/api/admin/auth-events', auth, admin, ah(getAuthEvents));

  // --- Curriculum & Content Delivery API Flow ---
  app.get('/api/levels', defaultLimiter, auth, ah(getLevels));
  app.get('/api/levels/:level/modules', defaultLimiter, auth, ah(getModules));
  app.get('/api/modules/:module/lessons', defaultLimiter, auth, ah(getLessons));
  app.get('/api/lessons/:slug', defaultLimiter, auth, ah(getLesson));
  app.post('/api/lessons/:slug/complete', defaultLimiter, auth, ah(completeLesson));
  app.get('/api/quizzes/:slug', defaultLimiter, auth, ah(getQuiz));
  app.post('/api/quizzes/:slug/submit', defaultLimiter, auth, ah(submitCurriculumQuiz));

  // --- Mock Educational Paper Trading Simulator Routes ---
  if (process.env.PAPER_TRADING_ENABLED === 'true') {
    app.use('/api/simulator', simulatorRouter);
  }

  // Health check endpoint
  app.get('/health', ah(healthCheck));

  // Prometheus metrics scrape endpoint (public, unauthenticated)
  app.get('/metrics', ah(async (_req: import('express').Request, res: import('express').Response) => {
    try {
      // Surface the audit log backlog so it can be alerted on.
      const depth = await redis.llen('stb:audit_queue');
      setGauge('audit_queue_depth', depth);
    } catch {
      // Redis unavailable — still serve the in-process HTTP metrics.
    }
    res.setHeader('Content-Type', METRICS_CONTENT_TYPE);
    res.send(renderMetrics());
  }));

  // Catch-all for unknown API routes — returns JSON instead of Express HTML 404
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: 'Endpoint not found',
      code: 40400,
    });
  });
}
