import test from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  EnvelopeError,
  generateKey,
  parseKeyRing,
  sealEnvelope,
  openEnvelope,
  rewrapEnvelope,
} from '../src/security/crypto-envelope.mjs';
import {
  readFactoryEncryptionConfig,
  factoryRecordAad,
  sealRecordPayload,
  openRecordPayload,
} from '../src/security/encryption-policy.mjs';

test('encryption policy fails closed on invalid mode or missing/invalid keyring', () => {
  const off = readFactoryEncryptionConfig({});
  assert.equal(off.mode, 'off');
  assert.equal(off.writes, 'plaintext');
  assert.equal(off.problem, null);

  const missingRing = readFactoryEncryptionConfig({ JENAN_ENCRYPTION: 'on' });
  assert.equal(missingRing.mode, 'on');
  assert.equal(missingRing.writes, 'blocked');
  assert.equal(missingRing.problem, 'KEYRING_MISSING');
  assert.throws(() => sealRecordPayload({ secret: true }, 'factory|business|knowledge|row1|content', missingRing), EnvelopeError);

  const badMode = readFactoryEncryptionConfig({ JENAN_ENCRYPTION: 'always' });
  assert.equal(badMode.mode, 'invalid');
  assert.equal(badMode.writes, 'blocked');
  assert.equal(badMode.problem, 'MODE_INVALID');

  const k1 = generateKey();
  const enabled = readFactoryEncryptionConfig({
    JENAN_ENCRYPTION: 'on',
    JENAN_ENCRYPTION_KEYS: JSON.stringify({ 'k-2026': k1 }),
    JENAN_ENCRYPTION_ACTIVE_KEY: 'k-2026',
  });
  assert.equal(enabled.mode, 'on');
  assert.equal(enabled.writes, 'encrypted');
  assert.equal(enabled.problem, null);

  const aad = factoryRecordAad('business', 'knowledge', 'ver-001', 'content');
  const sealed = sealRecordPayload({ text: 'معرفة سرية خاصة بعالم الأعمال' }, aad, enabled, { world: 'business' });
  assert.equal(sealed.v, 1);
  assert.equal(sealed.alg, 'A256GCM');
  assert.equal(sealed.world, 'business');
  assert.deepEqual(openRecordPayload(sealed, aad, enabled.ring), { text: 'معرفة سرية خاصة بعالم الأعمال' });

  // Copying sealed payload to another world fails authentication
  const otherWorldAad = factoryRecordAad('commerce', 'knowledge', 'ver-001', 'content');
  assert.throws(() => openRecordPayload(sealed, otherWorldAad, enabled.ring), (e) => e instanceof EnvelopeError && e.code === 'AUTHENTICATION_FAILED');

  // Damaged partial envelope is refused and never treated as plaintext
  assert.throws(() => openRecordPayload({ alg: 'A256GCM', ct: 'broken' }, aad, enabled.ring), (e) => e instanceof EnvelopeError && e.code === 'ENVELOPE_MALFORMED');
});

test('crypto envelope wire format is bit-for-bit interoperable with Business World v1 AES-256-GCM spec', () => {
  const k1 = generateKey();
  const k2 = generateKey();
  const ring = parseKeyRing(JSON.stringify({ 'v1-key': k1, 'v2-key': k2 }), 'v1-key');
  const aad = 'analysis|user-42|row-99|result';
  const payload = { arabic: 'جنان برو', score: 97, nested: [1, 2, 3] };

  // 1. Construct a v1 envelope independently using the exact Business World envelope.ts wire spec
  const masterKey = Buffer.from(k1, 'base64');
  const dek = randomBytes(32);
  const dataIv = randomBytes(12);
  const dataCipher = createCipheriv('aes-256-gcm', dek, dataIv, { authTagLength: 16 });
  dataCipher.setAAD(Buffer.from(`jenan-envelope/1/data|${aad}`, 'utf8'));
  const dataCt = Buffer.concat([dataCipher.update(Buffer.from(JSON.stringify(payload), 'utf8')), dataCipher.final()]);
  const dataTag = dataCipher.getAuthTag();

  const wrapIv = randomBytes(12);
  const wrapCipher = createCipheriv('aes-256-gcm', masterKey, wrapIv, { authTagLength: 16 });
  wrapCipher.setAAD(Buffer.from(`jenan-envelope/1/wrap|v1-key|${aad}`, 'utf8'));
  const wrapCt = Buffer.concat([wrapCipher.update(dek), wrapCipher.final()]);
  const wrapTag = wrapCipher.getAuthTag();

  const businessEnvelope = {
    v: 1,
    alg: 'A256GCM',
    kid: 'v1-key',
    wdek: Buffer.concat([wrapIv, wrapCt, wrapTag]).toString('base64'),
    iv: dataIv.toString('base64'),
    ct: Buffer.concat([dataCt, dataTag]).toString('base64'),
  };

  // Factory opens Business World envelope cleanly
  assert.deepEqual(openEnvelope(businessEnvelope, aad, ring), payload);

  // 2. Factory seals an envelope and independent verifier opens it using the exact Business World spec
  const factoryEnvelope = sealEnvelope(payload, aad, ring, 'v1-key');
  const wrapped = Buffer.from(factoryEnvelope.wdek, 'base64');
  const unwrap = createDecipheriv('aes-256-gcm', masterKey, wrapped.subarray(0, 12), { authTagLength: 16 });
  unwrap.setAAD(Buffer.from(`jenan-envelope/1/wrap|v1-key|${aad}`, 'utf8'));
  unwrap.setAuthTag(wrapped.subarray(44));
  const unwrappedDek = Buffer.concat([unwrap.update(wrapped.subarray(12, 44)), unwrap.final()]);

  const ctBuf = Buffer.from(factoryEnvelope.ct, 'base64');
  const dataDec = createDecipheriv('aes-256-gcm', unwrappedDek, Buffer.from(factoryEnvelope.iv, 'base64'), { authTagLength: 16 });
  dataDec.setAAD(Buffer.from(`jenan-envelope/1/data|${aad}`, 'utf8'));
  dataDec.setAuthTag(ctBuf.subarray(ctBuf.length - 16));
  const decoded = JSON.parse(Buffer.concat([dataDec.update(ctBuf.subarray(0, ctBuf.length - 16)), dataDec.final()]).toString('utf8'));
  assert.deepEqual(decoded, payload);

  // 3. Key rotation rewrap preserves ciphertext and opens under v2-key
  const rotated = rewrapEnvelope(factoryEnvelope, aad, ring, 'v2-key');
  assert.equal(rotated.kid, 'v2-key');
  assert.equal(rotated.ct, factoryEnvelope.ct);
  assert.deepEqual(openEnvelope(rotated, aad, ring), payload);
});
