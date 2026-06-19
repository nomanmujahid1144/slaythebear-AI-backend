import dotenv from 'dotenv';
import assert from 'assert';

dotenv.config();

const BASE_URL = 'http://127.0.0.1:4000';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function login(identity: string, password: string): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity, password }),
  });
  assert.strictEqual(res.status, 200, 'Login should return 200');
  const data = (await res.json()) as any;
  assert.ok(data.token, 'Login should return a token');
  return data.token;
}

async function progressStatus(token: string): Promise<number> {
  const res = await fetch(`${BASE_URL}/api/progress`, {
    headers: { 'Authorization': `Bearer ${token}` },
  });
  return res.status;
}

async function runTokenRevocationTests() {
  console.log('Slay the Bear - token revocation integration test\n');

  try {
    const username = `revtest_${Date.now()}`;
    const email = `${username}@example.com`;
    const password = 'Str0ng!Pass1';

    // Setup: register a fresh user.
    console.log('Setup: registering test user...');
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username, password }),
    });
    assert.strictEqual(regRes.status, 201, 'Registration should return 201');

    // Test 1: a fresh token authorizes a protected route.
    console.log('Test 1: fresh token authorizes a protected route...');
    const token1 = await login(username, password);
    assert.strictEqual(await progressStatus(token1), 200, 'Fresh token should access /api/progress');
    console.log('Test 1 passed.\n');

    // Test 2: logout revokes that specific token.
    console.log('Test 2: logout revokes the current token...');
    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}` },
    });
    assert.strictEqual(logoutRes.status, 200, 'Logout should return 200');
    assert.strictEqual(await progressStatus(token1), 401, 'Revoked token must be rejected with 401');
    console.log('Test 2 passed: token rejected after logout.\n');

    // Test 3: a new login is unaffected by the previous logout.
    console.log('Test 3: a new login still works after logout...');
    const token2 = await login(username, password);
    assert.strictEqual(await progressStatus(token2), 200, 'New token should access /api/progress');
    console.log('Test 3 passed.\n');

    // Test 4: logout-all revokes every token issued before the cutoff.
    console.log('Test 4: logout-all revokes all existing sessions...');
    await sleep(1100); // ensure token2.iat is strictly before the cutoff (1s granularity)
    const logoutAllRes = await fetch(`${BASE_URL}/api/auth/logout-all`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token2}` },
    });
    assert.strictEqual(logoutAllRes.status, 200, 'Logout-all should return 200');
    assert.strictEqual(await progressStatus(token2), 401, 'Pre-cutoff token must be rejected with 401');
    console.log('Test 4 passed: existing token rejected after logout-all.\n');

    // Test 5: logging in again after logout-all works (issued after the cutoff).
    console.log('Test 5: fresh login after logout-all is accepted...');
    await sleep(1100);
    const token3 = await login(username, password);
    assert.strictEqual(await progressStatus(token3), 200, 'Token issued after cutoff should be accepted');
    console.log('Test 5 passed.\n');

    console.log('Token revocation verified.');
  } catch (error: any) {
    console.error('Token revocation test failure:', error.message || error);
    process.exit(1);
  }
}

runTokenRevocationTests();
