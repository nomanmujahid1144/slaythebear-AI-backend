/**
 * Slay The Bear — k6 Load & Soak Test
 *
 * Targets /api/chat and /api/quiz endpoints under graduated load.
 * Monitors p95 latency and audit_queue_depth for backlog growth.
 *
 * Usage:
 *   k6 run tests/k6-load-test.js
 *   k6 run tests/k6-load-test.js --env SOAK=true   # 30-min soak variant
 *
 * Environment variables:
 *   BASE_URL    — target URL (default: http://127.0.0.1:4000)
 *   VUS        — virtual users for load test (default: 50)
 *   DURATION   — load test duration (default: 5m)
 *   SOAK       — if "true", runs 30-min soak at lower concurrency
 *   AUTH_TOKEN — JWT for authentication (required)
 */

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:4000';
const VUS = parseInt(__ENV.VUS || '50', 10);
const DURATION = __ENV.SOAK === 'true' ? '30m' : (__ENV.DURATION || '5m');
const SLUG_LESSONS = ['building-a-budget','emergency-funds','saving-strategies','financial-habits','credit-scores','credit-reports','credit-cards','managing-debt'];
const QUIZ_SLUGS = ['beginner-module-1-quiz','money-management-quiz'];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

export const options = {
  scenarios: {
    chat_load: {
      executor: 'ramping-arrival-rate',
      startTime: '0s',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: VUS,
      maxVUs: VUS * 2,
      stages: [
        { duration: '1m', target: 5 },
        { duration: DURATION, target: 5 },
        { duration: '1m', target: 0 },
      ],
    },
    quiz_load: {
      executor: 'ramping-arrival-rate',
      startTime: '10s',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: Math.floor(VUS / 2),
      maxVUs: VUS,
      stages: [
        { duration: '30s', target: 2 },
        { duration: DURATION, target: 2 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<10000'],
    http_req_failed: ['rate<0.05'],
    'http_req_duration{name:chat}': ['p(95)<15000'],
    'http_req_duration{name:quiz}': ['p(95)<5000'],
  },
  summaryTrendStats: ['avg', 'p50', 'p95', 'p99', 'min', 'max', 'count'],
};

export function setup() {
  const url = BASE + '/api/auth/session';
  const payload = JSON.stringify({ username: 'k6-bench-' + Date.now(), user_id: 'k6-bench-' + Date.now() });
  const res = http.post(url, payload, { headers: { 'Content-Type': 'application/json' } });
  const token = res.json().token;
  if (!token) { console.error('No auth token. Ensure server is running.'); return {}; }
  http.post(BASE + '/api/disclosure/accept',
    JSON.stringify({ version: 'v1.0.0' }),
    { headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' } }
  );
  return { token: token };
}

function doChat(token, sid) {
  const messages = ['What is compound interest?','Explain stocks vs bonds','What is an ETF?','How does inflation work?','What is dollar cost averaging?','What is diversification?','What is a 401k?','Describe asset allocation.'];
  return http.post(BASE + '/api/chat', JSON.stringify({ message: pick(messages), session_id: sid, language: 'en' }), {
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    tags: { name: 'chat' }, timeout: '30s',
  });
}

function doQuiz(token, sid) {
  const slug = pick(QUIZ_SLUGS);
  const g = http.get(BASE + '/api/quizzes/' + slug, { headers: { 'Authorization': 'Bearer ' + token }, tags: { name: 'quiz' } });
  if (g.status !== 200) return g;
  const qs = g.json().questions || [];
  const ans = qs.map(function(q) { return { question_id: q.id || q.question_id || 'q1', selected_index: 0 }; });
  return http.post(BASE + '/api/quizzes/' + slug + '/submit', JSON.stringify({ answers: ans }), {
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' }, tags: { name: 'quiz' }, timeout: '15s',
  });
}

export default function (data) {
  if (!data.token) return;
  var sid = 'k6-' + __VU + '-' + __ITER;
  var r = Math.random();
  if (r < 0.70) { doChat(data.token, sid); }
  else if (r < 0.90) { doQuiz(data.token, sid); }
  else {
    http.post(BASE + '/api/lessons/' + pick(SLUG_LESSONS) + '/complete', '{}', {
      headers: { 'Authorization': 'Bearer ' + data.token, 'Content-Type': 'application/json' }, tags: { name: 'lesson' }, timeout: '15s',
    });
  }
  if (__ITER % 50 === 0) {
    try { var m = http.get(BASE + '/metrics', { tags: { name: 'metrics' } }); if (m.status === 200) console.log('[K6-METRICS] audit_queue_depth=' + (m.body().match(/audit_queue_depth\s+(\d+)/) || ['','?'])[1]); } catch(e) {}
  }
}
