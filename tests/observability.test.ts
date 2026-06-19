import mongoose from 'mongoose';
import { redis } from '../src/config/redis';
import { AuthEvent } from '../src/models/AuthEvent';
import { User } from '../src/models/User';
import { UserProgress } from '../src/models/UserProgress';

describe('Observability & AuthEvent Telemetry API', () => {
  jest.setTimeout(25000);

  const BASE = 'http://127.0.0.1:4000';
  let adminToken: string;
  const testUserEmail = `obs_user_${Date.now()}@example.com`;
  const testUsername = `obs_user_${Date.now()}`;
  const testPassword = 'Password123!';

  beforeAll(async () => {
    // Connect to database to cleanup test data
    await mongoose.connect(process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/slaythebear');

    // 1. Obtain an admin token
    const adminSessionResp = await fetch(`${BASE}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'observability-test-admin' }),
    });
    const adminSession = await adminSessionResp.json() as any;
    adminToken = adminSession.token;

    // Clean up any old test users or events
    await AuthEvent.deleteMany({
      $or: [
        { identity: testUsername },
        { identity: testUserEmail },
        { identity: 'obs-spike-user' }
      ]
    });
    await User.deleteMany({ username: testUsername });
    await UserProgress.deleteMany({ user_id: testUsername });
  });

  afterAll(async () => {
    // Clean up test data
    await AuthEvent.deleteMany({
      $or: [
        { identity: testUsername },
        { identity: testUserEmail },
        { identity: 'obs-spike-user' }
      ]
    });
    await User.deleteMany({ username: testUsername });
    await UserProgress.deleteMany({ user_id: testUsername });

    await mongoose.disconnect();
    await redis.quit();
  });

  it('1. GET /api/admin/auth-events is protected by admin middleware', async () => {
    // Gated for anonymous
    const anonResp = await fetch(`${BASE}/api/admin/auth-events`);
    expect(anonResp.status).toBe(401);

    // Gated for normal user
    const userSessionResp = await fetch(`${BASE}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: 'regular-user' }),
    });
    const userSession = await userSessionResp.json() as any;

    const userResp = await fetch(`${BASE}/api/admin/auth-events`, {
      headers: { 'Authorization': `Bearer ${userSession.token}` },
    });
    expect(userResp.status).toBe(403);
  });

  it('2. Detects failed login spikes from the same identity & IP', async () => {
    const spikeIdentity = 'obs-spike-user';
    const spikeIp = '198.51.100.42';

    // Trigger 3 failed login attempts
    for (let i = 0; i < 3; i++) {
      await fetch(`${BASE}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': spikeIp,
        },
        body: JSON.stringify({
          identity: spikeIdentity,
          password: 'wrong-password',
        }),
      });
    }

    // Query telemetry as admin
    const resp = await fetch(`${BASE}/api/admin/auth-events?spikeWindowMinutes=5&spikeThreshold=3`, {
      headers: { 'Authorization': `Bearer ${adminToken}` },
    });
    expect(resp.status).toBe(200);
    const data = await resp.json() as any;

    // Check failed spikes output
    const spike = data.anomalies.failedLoginSpikes.find(
      (s: any) => s.identity === spikeIdentity && s.ip === spikeIp
    );
    expect(spike).toBeDefined();
    expect(spike.count).toBeGreaterThanOrEqual(3);
  });

  it('3. Detects logins from multiple unique IPs for a single user', async () => {
    // 1. Register a test user
    const regResp = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testUserEmail,
        username: testUsername,
        password: testPassword,
      }),
    });
    expect(regResp.status).toBe(201);

    // 2. Successful login from IP 1
    const login1 = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.10',
      },
      body: JSON.stringify({
        identity: testUsername,
        password: testPassword,
      }),
    });
    expect(login1.status).toBe(200);

    // 3. Successful login from IP 2
    const login2 = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.20',
      },
      body: JSON.stringify({
        identity: testUsername,
        password: testPassword,
      }),
    });
    expect(login2.status).toBe(200);

    // 4. Query telemetry as admin
    const resp = await fetch(`${BASE}/api/admin/auth-events`, {
      headers: { 'Authorization': `Bearer ${adminToken}` },
    });
    expect(resp.status).toBe(200);
    const data = await resp.json() as any;

    // Verify user is flagged under suspicious multi-IP logins
    const userIps = data.anomalies.suspiciousMultiIpUsers.find(
      (u: any) => u.user_id === testUsername
    );
    expect(userIps).toBeDefined();
    expect(userIps.uniqueIpCount).toBe(2);
    expect(userIps.uniqueIps).toContain('203.0.113.10');
    expect(userIps.uniqueIps).toContain('203.0.113.20');
  });
});
