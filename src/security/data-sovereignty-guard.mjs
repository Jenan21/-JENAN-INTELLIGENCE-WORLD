/**
 * Privacy & Data Sovereignty Guard for JENAN SECRET INTELLIGENCE WORLD.
 *
 * Owner Constitutional Rule:
 *   Customer PII (user accounts, national IDs/Iqama, IBANs, payment cards, emails,
 *   phones, street addresses, named customer records) MUST remain strictly inside each
 *   origin world (biz.jenanpro.sa, stores.jenanpro.sa, etc.) and NEVER enter or persist
 *   inside -JENAN-INTELLIGENCE-WORLD.
 *
 * All Central Intelligence & Engine requests carry stateless/privacy-sanitized payloads
 * using opaque refs (`tenantRef`, `branchRef`, `staffRef`) + aggregate numbers only.
 */
import { createHash } from 'node:crypto';
import { DomainError } from '../core.mjs';
import { detectSensitiveIdentifiers } from '../knowledge/reference-classifier.mjs';

const FORBIDDEN_PII_KEY_PATTERNS = [
  /^email(address)?$/i,
  /^e_?mail$/i,
  /^(customer|client|employee|worker|user)_?(name|full_?name|email|phone|mobile|address)$/i,
  /^(full|legal)_?name$/i,
  /^(phone|mobile|tel|telephone)(_?number)?$/i,
  /^(national_?id|iqama(_?number)?|saudi_?id|resident_?id|ssn|passport(_?number)?)$/i,
  /^(iban|bank_?account(_?number)?|swift_?code)$/i,
  /^(credit_?card|debit_?card|payment_?card|card_?number|pan|cvv|cvc)$/i,
  /^(password|password_?hash|passcode|pin_?code|secret_?key|access_?token|refresh_?token)$/i,
  /^(street|home|residential|billing|shipping)_?address$/i,
];

const MAX_WALK_NODES = 10_000;
const MAX_WALK_DEPTH = 14;

function isForbiddenPiiKey(key) {
  return FORBIDDEN_PII_KEY_PATTERNS.some((rx) => rx.test(key));
}

function stableSortValue(value) {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = stableSortValue(value[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(stableSortValue(value ?? null));
}

export function computeSha256Hex(value) {
  const raw = typeof value === 'string' ? value : canonicalJson(value);
  return createHash('sha256').update(raw).digest('hex');
}

/**
 * Generates an anonymized non-reversible reference token for cross-world telemetry.
 */
export function sanitizeAggregateRef(rawRef, prefix = 'ANON') {
  if (typeof rawRef !== 'string' || !rawRef.trim()) {
    throw new DomainError('Aggregate reference must be a non-empty string', 400);
  }
  const digest = createHash('sha256').update(rawRef.trim()).digest('hex').slice(0, 16);
  return `${prefix}-${digest}`;
}

/**
 * Fails closed (HTTP 422) if payload contains customer PII keys or sensitive identifiers.
 */
export function assertSovereignSanitizedPayload(payload, { context = 'sovereign-payload', allowWarnings = false } = {}) {
  if (payload === undefined || payload === null) return Object.freeze({ ok: true, scannedNodes: 0 });

  let visited = 0;
  const stack = [{ node: payload, path: '$', depth: 0 }];

  while (stack.length > 0) {
    const { node, path, depth } = stack.pop();
    visited += 1;
    if (visited > MAX_WALK_NODES) {
      throw new DomainError(`Payload too complex for sovereignty scan in ${context}`, 413);
    }
    if (depth > MAX_WALK_DEPTH) {
      throw new DomainError(`Payload nesting depth exceeded sovereignty limit in ${context}`, 400);
    }

    if (typeof node === 'string') {
      if (node.trim().length > 0) {
        const hits = detectSensitiveIdentifiers(node);
        if (hits.blocking.length > 0) {
          throw new DomainError(
            `Sovereignty violation in ${context} at ${path}: customer PII blocked (${hits.blocking.join(', ')})`,
            422,
          );
        }
        if (!allowWarnings && hits.warnings.length > 0) {
          throw new DomainError(
            `Sovereignty violation in ${context} at ${path}: personal contact PII blocked (${hits.warnings.join(', ')})`,
            422,
          );
        }
      }
      continue;
    }

    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i -= 1) {
        stack.push({ node: node[i], path: `${path}[${i}]`, depth: depth + 1 });
      }
      continue;
    }

    if (node && typeof node === 'object') {
      for (const [key, val] of Object.entries(node)) {
        if (isForbiddenPiiKey(key) && val !== undefined && val !== null && val !== '') {
          throw new DomainError(
            `Sovereignty violation in ${context}: forbidden PII field '${key}' at ${path}.${key}`,
            422,
          );
        }
        stack.push({ node: val, path: `${path}.${key}`, depth: depth + 1 });
      }
    }
  }

  return Object.freeze({ ok: true, scannedNodes: visited });
}

/**
 * Builds verifiable deterministic provenance + canonical SHA-256 formula & input digests.
 */
export function buildDeterministicProvenance({
  engineKey,
  engineVersion,
  operation,
  inputs,
  sources = [],
  assumptions = [],
}) {
  const formulaChecksum = computeSha256Hex({ engineKey, engineVersion, operation, precision: 'decimal.js@34-ROUND_HALF_EVEN' });
  const inputDigest = computeSha256Hex(inputs ?? {});
  return Object.freeze({
    engineKey,
    engineVersion,
    operation,
    precision: 'decimal.js@34-ROUND_HALF_EVEN',
    formulaChecksum,
    inputDigest,
    statelessSanitized: true,
    customerPiiStored: false,
    sources: Object.freeze([...sources]),
    assumptions: Object.freeze([...assumptions]),
    observedAt: new Date().toISOString(),
  });
}
