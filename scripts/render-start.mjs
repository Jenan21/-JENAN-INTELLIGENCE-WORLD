import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';

fs.mkdirSync('/tmp/jenan-data', { recursive: true });

const derive64 = (seed, label) =>
  crypto.createHash('sha256').update(`${label}:${seed}`).digest('hex');

const ownerSeed = process.env.JENAN_OWNER_SECRET || '';
const reviewerSeed = process.env.JENAN_REVIEWER_SECRET || '';
const bizToken = process.env.JENAN_WORLD_TOKEN_BUSINESS || '';

const env = {
  ...process.env,
  NODE_ENV: 'production',
  JENAN_ALLOW_CLOUD_BIND: '1',
  JENAN_BIND_HOST: '0.0.0.0',
  JENAN_DB_PATH: '/tmp/jenan-data/jenan-intelligence.sqlite',
  JENAN_IMMUNITY_DB_PATH: '/tmp/jenan-data/jenan-immunity.sqlite',
  JENAN_INTELLIGENCE_OWNER_USER_ID: process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || 'owner-sovereign',
  JENAN_IMMUNITY_MONITOR_ID: process.env.JENAN_IMMUNITY_MONITOR_ID || 'monitor-sovereign',
  JENAN_IMMUNITY_REVIEWER_ID: process.env.JENAN_IMMUNITY_REVIEWER_ID || 'reviewer-sovereign',
  JENAN_IMMUNITY_OWNER_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_OWNER_CONTROL_SECRET || derive64(ownerSeed, 'immunity-owner'),
  JENAN_IMMUNITY_MONITOR_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_MONITOR_CONTROL_SECRET || derive64(ownerSeed + reviewerSeed, 'immunity-monitor'),
  JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET:
    process.env.JENAN_IMMUNITY_REVIEWER_CONTROL_SECRET || derive64(reviewerSeed, 'immunity-reviewer'),
  JENAN_WORLD_TOKENS_JSON:
    process.env.JENAN_WORLD_TOKENS_JSON || JSON.stringify({ business: derive64(bizToken, 'world-business') }),
  JENAN_WORLD_PERMISSIONS_JSON:
    process.env.JENAN_WORLD_PERMISSIONS_JSON ||
    JSON.stringify({
      business: {
        operations: [
          'orders:create',
          'orders:read',
          'results:read',
          'engines:catalog',
          'engines:execute',
          'engines:read',
        ],
      },
    }),
};

const child = spawn(process.execPath, ['src/server.mjs'], { stdio: 'inherit', env });
child.on('exit', (code) => process.exit(code ?? 1));
