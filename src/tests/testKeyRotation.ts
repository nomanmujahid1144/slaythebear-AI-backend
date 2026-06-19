import assert from 'assert';
import dotenv from 'dotenv';
import { encrypt, decrypt } from '../utils/crypto';

dotenv.config();

function runKeyRotationTest() {
  console.log('Slay the Bear - audit log key rotation test\n');

  try {
    // Phase 1: establish baseline key version (v1)
    process.env.ACTIVE_AUDIT_LOG_KEY_VERSION = 'v1';
    // Test-only keys — not used in production
    process.env.AUDIT_LOG_ENCRYPTION_KEY_V1 = 'REDACTED';

    console.log('Phase 1: encrypting sample audit log with active key version v1...');
    const originalPayload = { trade_id: 'TX-99011', amount: 15000, asset: 'AAPL' };

    const encryptedV1 = encrypt(originalPayload);
    console.log(`Encrypted V1 output: ${encryptedV1.substring(0, 30)}...`);

    // Check that v1: version tag is correctly prepended
    assert.match(encryptedV1, /^v1:/, 'V1 encrypted payload must start with v1: version tag');

    const decryptedV1 = decrypt(encryptedV1);
    assert.deepStrictEqual(decryptedV1, originalPayload, 'Decrypted V1 payload must match original');
    console.log('Phase 1 passed: encryption and decryption work on the v1 baseline.\n');

    // Phase 2: rotate key to version v2
    console.log('Phase 2: simulating key rotation to v2...');

    // In production, operations simply sets these environment variables
    process.env.ACTIVE_AUDIT_LOG_KEY_VERSION = 'v2';
    process.env.AUDIT_LOG_ENCRYPTION_KEY_V2 = 'REDACTED'; // Test-only key — not used in production

    const newPayload = { trade_id: 'TX-99012', amount: 25000, asset: 'TSLA' };

    console.log('Encrypting new audit log under active key version v2...');
    const encryptedV2 = encrypt(newPayload);
    console.log(`Encrypted V2 output: ${encryptedV2.substring(0, 30)}...`);

    // Check that v2: version tag is correctly prepended
    assert.match(encryptedV2, /^v2:/, 'V2 encrypted payload must start with v2: version tag');

    const decryptedV2 = decrypt(encryptedV2);
    assert.deepStrictEqual(decryptedV2, newPayload, 'Decrypted V2 payload must match original');
    console.log('Phase 2 passed: encryption and decryption work on the rotated v2 keys.\n');

    // Phase 3: verify backward compatibility (decrypting old logs)
    console.log('Phase 3: verifying backward compatibility...');
    console.log('Decrypting legacy V1 logs while the active key version remains v2...');

    const decryptedV1Backward = decrypt(encryptedV1);
    assert.deepStrictEqual(decryptedV1Backward, originalPayload, 'Decrypted legacy payload must match original');
    console.log('Phase 3 passed: old V1 logs still decrypt under the active V2 key.\n');

    console.log('Key rotation verified.');
  } catch (error: any) {
    console.error('Key rotation test failure:', error.message || error);
    process.exit(1);
  }
}

runKeyRotationTest();
