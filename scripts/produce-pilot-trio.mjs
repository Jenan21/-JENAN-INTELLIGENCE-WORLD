#!/usr/bin/env node
/**
 * JENAN INTELLIGENCE WORLD — Deterministic Pilot Trio Production Script.
 *
 * Completes manufacturing, genetic certification, Academy certification,
 * central knowledge verification & grants, and factory batch approval for the
 * three real Pilot Trio robots (commercial, technical_security, operational)
 * inside the private SQLite datastore.
 *
 * STRICT SAFETY GUARANTEE:
 * - Leaves all three robots in CERTIFIED_READY (LAUNCH LOCKED).
 * - Does NOT record Intelligence Center entry, does NOT authorize launch,
 *   does NOT enable live execution, and makes ZERO external model calls.
 */
import { openStore } from '../src/core.mjs';
import { initializePrivateFactoryStore, privateFactorySnapshot } from '../src/factory/index.mjs';
import { provisionPilotTrio } from '../src/factory/pilot-trio.mjs';

const dbPath = process.env.JENAN_DB_PATH || './data/jenan-intelligence.sqlite';
const ownerId = (process.env.JENAN_INTELLIGENCE_OWNER_USER_ID || '').trim() || 'owner:jenan-intelligence';

const db = openStore(dbPath);
try {
  initializePrivateFactoryStore(db);
  const result = provisionPilotTrio(db, { validityDays: 90 }, {
    owner: { id: ownerId, role: 'SUPER_ADMIN' },
  });
  const snap = privateFactorySnapshot(db);
  console.log(
    JSON.stringify(
      {
        ok: true,
        dbPath,
        status: result.overview.status,
        approvedProvider: result.overview.approvedProvider,
        launchStatus: result.overview.controls.launchStatus,
        launchAuthorized: result.overview.controls.launchAuthorized,
        intelligenceCenterEntered: result.overview.controls.intelligenceCenterEntered,
        liveExecutionEnabled: result.overview.controls.liveExecutionEnabled,
        externalModelCalls: snap.externalModelCalls,
        producedRobots: result.overview.robots.map((r) => ({
          slotKey: r.slotKey,
          titleAr: r.titleAr,
          blueprintId: r.blueprintId,
          modelKey: r.modelKey,
          academyLevel: r.academyLevel,
          state: r.state,
          academyCertified: r.pipeline.academyCertified,
          academyExpiresAt: r.pipeline.academyExpiresAt,
          knowledgeGrants: r.pipeline.grantCount,
          factoryBatchApproved: r.pipeline.factoryBatchApproved,
          readinessVerified: r.pipeline.readinessVerified,
        })),
      },
      null,
      2,
    ),
  );
} finally {
  db.close();
}
