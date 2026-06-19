import dotenv from 'dotenv';
import assert from 'assert';

dotenv.config();

const BASE_URL = 'http://127.0.0.1:4000';

async function login(identity: string, password: string): Promise<{ token: string; refresh: string }> {
  const res = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity, password }),
  });
  assert.strictEqual(res.status, 200, 'Login should return 200');
  const data = (await res.json()) as any;
  assert.ok(data.token, 'Login should return an access token');
  assert.ok(data.refresh_token, 'Login should return a refresh token');
  return { token: data.token, refresh: data.refresh_token };
}

async function refresh(refreshToken: string): Promise<Response> {
  return fetch(`${BASE_URL}/api/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
}

async function progressStatus(token: string): Promise<number> {
  const res = await fetch(`${BASE_URL}/api/progress`, { headers: { 'Authorization': `Bearer ${token}` } });
  return res.status;
}

async function runTokenRefreshTests() {
  console.log('Slay the Bear - token refresh / rotation integration test\n');

  try {
    const username = `refreshtest_${Date.now()}`;
    const password = 'Str0ng!Pass1';
    await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${username}@example.com`, username, password }),
    });

    // Test 1: login issues a usable access token + a refresh token.
    console.log('Test 1: login issues access + refresh tokens...');
    const { token: a1, refresh: r1 } = await login(username, password);
    assert.strictEqual(await progressStatus(a1), 200, 'Initial access token should work');
    console.log('Test 1 passed.\n');

    // Test 2: refresh rotates — new access + new refresh, both usable.
    console.log('Test 2: refresh rotates to a new access + refresh token...');
    const rotateRes = await refresh(r1);
    assert.strictEqual(rotateRes.status, 200, 'Refresh should return 200');
    const rotated = (await rotateRes.json()) as any;
    assert.ok(rotated.token && rotated.refresh_token, 'Refresh should return new tokens');
    assert.strictEqual(await progressStatus(rotated.token), 200, 'Rotated access token should work');
    console.log('Test 2 passed.\n');

    // Test 3: replaying the old (rotated) refresh token is detected as reuse.
    console.log('Test 3: replaying a rotated refresh token is rejected as reuse...');
    const reuseRes = await refresh(r1);
    assert.strictEqual(reuseRes.status, 401, 'Reused refresh token must be rejected');
    const reuseBody = (await reuseRes.json()) as any;
    assert.strictEqual(reuseBody.code, 40141, 'Reuse should return code 40141');
    console.log('Test 3 passed: reuse detected.\n');

    // Test 4: reuse revoked the whole family — the rotated token no longer works.
    console.log('Test 4: the family is revoked after reuse detection...');
    const familyRes = await refresh(rotated.refresh_token);
    assert.strictEqual(familyRes.status, 401, 'Successor token must be revoked after family revocation');
    console.log('Test 4 passed.\n');

    // Test 5: logout revokes the refresh family.
    console.log('Test 5: logout revokes the refresh token...');
    const { token: a2, refresh: r2 } = await login(username, password);
    const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${a2}` },
    });
    assert.strictEqual(logoutRes.status, 200, 'Logout should return 200');
    const afterLogout = await refresh(r2);
    assert.strictEqual(afterLogout.status, 401, 'Refresh after logout must be rejected');
    console.log('Test 5 passed.\n');

    console.log('Token refresh / rotation verified.');
  } catch (error: any) {
    console.error('Token refresh test failure:', error.message || error);
    process.exit(1);
  }
}

runTokenRefreshTests();
