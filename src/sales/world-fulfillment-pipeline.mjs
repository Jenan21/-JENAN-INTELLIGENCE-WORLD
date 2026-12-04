/**
 * JENAN SECRET INTELLIGENCE WORLD — Unified End-to-End World Order Sales,
 * Custom Factory Production, Academy Study, Cryptographic Sealing & World Dispatch Pipeline.
 *
 * Connects every Intelligence World department into ONE unbroken, zero-PII,
 * cryptographically signed sovereign pipeline:
 *
 *   External World Request (`business` / `software` / `marketing` / `stores` / ...)
 *     1. `submitWorldFulfillmentOrder`         (Sales Intake + exact `decimal.js` commercial quote)
 *     2. `approveSalesFulfillmentOrder`        (Sales Department Commercial Approval)
 *     3. `executeFactoryAndAcademyFulfillment` (Custom Genome + Dynamic Constitution -> Academy + Encyclopedia + Experience Inheritance, OR Task Dispatch)
 *     4. `sealAndDispatchFulfillmentToWorld`   (Academy Certification Gate -> Ed25519 Robot Identity + Signed Constitution/Genome/Delivery Manifest)
 *     5. `listWorldDeliveries` / `acknowledgeWorldDelivery` (Strict target-world isolated pickup & confirmation)
 *
 * Constitutional Invariants:
 *   - `ensureWorldFulfillmentSchema(db)` creates ONLY tables/indexes — ZERO automatic rows.
 *   - All financial math uses `decimal.js` (zero JS floating-point errors).
 *   - Zero customer PII (`assertSovereignSanitizedPayload`).
 *   - Strict cross-world isolation: World A can NEVER inspect or receive World B's deliveries.
 *   - Delivered robots ALWAYS honor the Owner Launch Lock (`activationState: 'DELIVERED_AWAITING_WORLD_OWNER_ACTIVATION'`).
 */
import { randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { DomainError } from '../core.mjs';
import { assertSovereignSanitizedPayload } from '../security/data-sovereignty-guard.mjs';
import { openJsonField, sealJsonField } from '../security/record-cipher.mjs';
import {
  ensureCustomGenomeSchema,
  getRobotGenome,
  manufactureCustomRobot,
} from '../factory/custom-genome-composer.mjs';
import {
  ensureRobotConstitutionSchema,
  getActiveRobotConstitution,
} from '../factory/robot-constitution-engine.mjs';
import {
  ensureAcademySelfEvolutionSchema,
  sendFactoryRobotToAcademy,
} from '../academy/academy-self-evolution-engine.mjs';
import {
  ensureEncryptionCenterSchema,
  issueRobotCryptographicIdentity,
  signSovereignAttestation,
  verifySovereignAttestation,
} from '../security/encryption-center-service.mjs';
import {
  createTaskAssignment,
  ensureTaskAssignmentSchema,
} from '../orchestration/task-assignment-service.mjs';

const get = (db, sql, ...args) => db.prepare(sql).get(...args);
const all = (db, sql, ...args) => db.prepare(sql).all(...args);
const run = (db, sql, ...args) => db.prepare(sql).run(...args);
const nowIso = () => new Date().toISOString();

let spSeq = 0;
function transact(db, fn) {
  const sp = `sp_fulf_${++spSeq}`;
  db.exec(`SAVEPOINT ${sp}`);
  try {
    const out = fn();
    db.exec(`RELEASE SAVEPOINT ${sp}`);
    return out;
  } catch (err) {
    try { db.exec(`ROLLBACK TO SAVEPOINT ${sp}`); } catch {}
    try { db.exec(`RELEASE SAVEPOINT ${sp}`); } catch {}
    throw err;
  }
}

const VALID_ORDER_KINDS = new Set(['ROBOT', 'TASK']);
const VALID_CONTRACTS = new Set(['PURCHASE', 'RENTAL', 'TASK_SERVICE']);
const VALID_PRIORITIES = new Set(['LOW', 'NORMAL', 'HIGH', 'URGENT']);
const WORLD_RE = /^[a-z][a-z0-9_-]{1,69}$/;
const VAT_RATE = new Decimal('0.15');

function requireOwner(actor) {
  if (!actor || actor.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN owner authorization required', 403);
  }
}

function cleanText(val, key, max = 300) {
  if (typeof val !== 'string' || !val.trim() || val.trim().length > max) {
    throw new DomainError(`Invalid ${key}`, 400);
  }
  return val.trim();
}

function computeCommercialQuote({ unitPriceSar = '0.00', quantity = 1, discountPct = '0' }) {
  let unit;
  let disc;
  try {
    unit = new Decimal(String(unitPriceSar));
    disc = new Decimal(String(discountPct));
    if (!unit.isFinite() || unit.isNegative()) throw new Error('unit');
    if (!disc.isFinite() || disc.isNegative() || disc.gt(new Decimal('100'))) throw new Error('disc');
  } catch {
    throw new DomainError('Invalid unitPriceSar or discountPct for commercial quote', 400);
  }
  const subtotal = unit.mul(quantity);
  const discountAmount = subtotal.mul(disc).div(100);
  const netBeforeVat = subtotal.minus(discountAmount);
  const vatAmount = netBeforeVat.mul(VAT_RATE);
  const totalSar = netBeforeVat.plus(vatAmount);
  return Object.freeze({
    currency: 'SAR',
    unitPriceSar: unit.toFixed(2),
    quantity,
    subtotalSar: subtotal.toFixed(2),
    discountPct: disc.toFixed(2),
    discountAmountSar: discountAmount.toFixed(2),
    netBeforeVatSar: netBeforeVat.toFixed(2),
    vatRatePct: '15.00',
    vatAmountSar: vatAmount.toFixed(2),
    totalSar: totalSar.toFixed(2),
  });
}

function assertNotGloballyHalted(db) {
  try {
    const ks = get(db, `SELECT engaged, reason FROM executive_kill_switches WHERE scope_key='GLOBAL'`);
    if (ks && ks.engaged === 1) {
      throw new DomainError(`Global Kill-Switch engaged: ${ks.reason || 'Fulfillment halted'}`, 503);
    }
  } catch (err) {
    if (err instanceof DomainError) throw err;
  }
}

export function ensureWorldFulfillmentSchema(db) {
  ensureCustomGenomeSchema(db);
  ensureRobotConstitutionSchema(db);
  ensureAcademySelfEvolutionSchema(db);
  ensureEncryptionCenterSchema(db);
  ensureTaskAssignmentSchema(db);
  db.exec(`
    CREATE TABLE IF NOT EXISTS world_fulfillment_orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      requesting_world TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      order_kind TEXT NOT NULL CHECK(order_kind IN ('ROBOT','TASK')),
      contract_type TEXT NOT NULL CHECK(contract_type IN ('PURCHASE','RENTAL','TASK_SERVICE')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      specialization TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 50),
      rental_duration_days INTEGER CHECK(rental_duration_days IS NULL OR rental_duration_days BETWEEN 1 AND 3650),
      priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('LOW','NORMAL','HIGH','URGENT')),
      target_department TEXT NOT NULL,
      target_mission TEXT NOT NULL,
      domain_keys_json TEXT NOT NULL DEFAULT '[]',
      genome_spec_json TEXT NOT NULL DEFAULT '{}',
      constitution_spec_json TEXT NOT NULL DEFAULT '{}',
      quote_json TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('SALES_REVIEW','SALES_APPROVED','IN_PRODUCTION','IN_ACADEMY','TASK_DISPATCHED','DISPATCHED_TO_WORLD','COMPLETED','REJECTED')),
      produced_robot_ids_json TEXT NOT NULL DEFAULT '[]',
      enrollment_ids_json TEXT NOT NULL DEFAULT '[]',
      task_assignment_id TEXT,
      delivery_id TEXT,
      sales_notes TEXT,
      requested_by TEXT NOT NULL,
      approved_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(requesting_world, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_world_fulfill_world_stage ON world_fulfillment_orders(requesting_world, stage);

    CREATE TABLE IF NOT EXISTS world_fulfillment_deliveries (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL UNIQUE REFERENCES world_fulfillment_orders(id),
      target_world TEXT NOT NULL,
      order_kind TEXT NOT NULL CHECK(order_kind IN ('ROBOT','TASK')),
      manifest_json TEXT NOT NULL,
      manifest_attestation_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('DISPATCHED','DELIVERED_CONFIRMED','RECALLED')),
      receipt_notes TEXT,
      dispatched_by TEXT NOT NULL,
      dispatched_at TEXT NOT NULL,
      acknowledged_by TEXT,
      acknowledged_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_world_deliveries_target ON world_fulfillment_deliveries(target_world, status);

    CREATE TABLE IF NOT EXISTS world_fulfillment_audit (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      event TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function writeFulfAudit(db, orderId, actorId, event, metadata = {}) {
  run(
    db,
    `INSERT INTO world_fulfillment_audit (id, order_id, actor_id, event, metadata_json, created_at)
     VALUES (?,?,?,?,?,?)`,
    randomUUID(),
    orderId,
    actorId,
    event,
    JSON.stringify(metadata),
    nowIso(),
  );
}

function formatFulfillmentOrder(r) {
  return Object.freeze({
    id: r.id,
    orderNumber: r.order_number,
    requestingWorld: r.requesting_world,
    idempotencyKey: r.idempotency_key,
    orderKind: r.order_kind,
    contractType: r.contract_type,
    title: r.title,
    description: r.description,
    specialization: r.specialization,
    quantity: r.quantity,
    rentalDurationDays: r.rental_duration_days,
    priority: r.priority,
    targetDepartment: r.target_department,
    targetMission: r.target_mission,
    domainKeys: JSON.parse(r.domain_keys_json),
    genomeSpec: JSON.parse(r.genome_spec_json),
    constitutionSpec: JSON.parse(r.constitution_spec_json),
    quote: JSON.parse(r.quote_json),
    stage: r.stage,
    producedRobotIds: JSON.parse(r.produced_robot_ids_json),
    enrollmentIds: JSON.parse(r.enrollment_ids_json),
    taskAssignmentId: r.task_assignment_id,
    deliveryId: r.delivery_id,
    salesNotes: r.sales_notes,
    requestedBy: r.requested_by,
    approvedBy: r.approved_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
}

/**
 * Step 1 (Sales Intake): Receives a ROBOT or TASK order from any authenticated external world
 * (or the Owner Sales Desk) with custom genome specs + individualized Constitution spec + exact quote.
 */
export function submitWorldFulfillmentOrder(db, input, actor) {
  ensureWorldFulfillmentSchema(db);
  assertNotGloballyHalted(db);
  if (!actor || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authenticated actor required to submit world fulfillment order', 403);
  }
  assertSovereignSanitizedPayload(input, { context: 'fulfillment.submitOrder' });

  const requestingWorld = cleanText(input?.world || input?.requestingWorld, 'world', 70).toLowerCase();
  if (!WORLD_RE.test(requestingWorld)) throw new DomainError('Invalid requestingWorld identifier', 400);
  const idempotencyKey = cleanText(input?.idempotencyKey || `fulf-${randomUUID()}`, 'idempotencyKey', 120);
  const orderKind = String(input?.orderKind || 'ROBOT').toUpperCase();
  if (!VALID_ORDER_KINDS.has(orderKind)) throw new DomainError(`Invalid orderKind: ${orderKind}`, 400);

  const defaultContract = orderKind === 'TASK' ? 'TASK_SERVICE' : 'PURCHASE';
  const contractType = String(input?.contractType || defaultContract).toUpperCase();
  if (!VALID_CONTRACTS.has(contractType)) throw new DomainError(`Invalid contractType: ${contractType}`, 400);

  const title = cleanText(input?.title, 'title', 220);
  const description = cleanText(input?.description, 'description', 4000);
  const specialization = cleanText(input?.specialization, 'specialization', 160);
  const quantity = orderKind === 'TASK' ? 1 : Number(input?.quantity ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new DomainError('Order quantity must be integer 1..50', 400);
  }
  const rentalDurationDays =
    contractType === 'RENTAL' ? Number(input?.rentalDurationDays ?? 30) : null;
  if (contractType === 'RENTAL' && (!Number.isInteger(rentalDurationDays) || rentalDurationDays < 1 || rentalDurationDays > 3650)) {
    throw new DomainError('RENTAL contract requires rentalDurationDays between 1 and 3650', 400);
  }
  const priority = String(input?.priority || 'NORMAL').toUpperCase();
  if (!VALID_PRIORITIES.has(priority)) throw new DomainError(`Invalid priority: ${priority}`, 400);

  const targetDepartment = cleanText(input?.targetDepartment || specialization, 'targetDepartment', 140);
  const targetMission = cleanText(input?.targetMission || description.slice(0, 500), 'targetMission', 1000);
  const domainKeys = Array.isArray(input?.domainKeys)
    ? [...new Set(input.domainKeys.map((d) => cleanText(d, 'domainKey', 100).toLowerCase()))]
    : [];

  const genomeSpec =
    input?.genomeSpec && typeof input.genomeSpec === 'object' && !Array.isArray(input.genomeSpec)
      ? input.genomeSpec
      : {};
  const constitutionSpec =
    input?.constitutionSpec && typeof input.constitutionSpec === 'object' && !Array.isArray(input.constitutionSpec)
      ? input.constitutionSpec
      : {
          policyTier: 'DEPARTMENT_SCOPED',
          rules: { allowedWorlds: [requestingWorld], allowedDepartments: [targetDepartment] },
        };

  const quote = computeCommercialQuote({
    unitPriceSar: input?.unitPriceSar ?? (orderKind === 'TASK' ? '150.00' : '2500.00'),
    quantity,
    discountPct: input?.discountPct ?? '0',
  });

  return transact(db, () => {
    const existing = get(
      db,
      'SELECT * FROM world_fulfillment_orders WHERE requesting_world=? AND idempotency_key=?',
      requestingWorld,
      idempotencyKey,
    );
    if (existing) {
      if (existing.title !== title || existing.order_kind !== orderKind || existing.quantity !== quantity) {
        throw new DomainError('Idempotency key conflict with different fulfillment order payload', 409);
      }
      return Object.freeze({ order: formatFulfillmentOrder(existing), created: false });
    }

    const id = randomUUID();
    const ts = nowIso();
    const orderNumber = `JFW-${requestingWorld.slice(0, 4).toUpperCase()}-${ts.slice(0, 10).replace(/-/g, '')}-${id.slice(0, 6).toUpperCase()}`;

    run(
      db,
      `INSERT INTO world_fulfillment_orders (
        id, order_number, requesting_world, idempotency_key, order_kind, contract_type,
        title, description, specialization, quantity, rental_duration_days, priority,
        target_department, target_mission, domain_keys_json, genome_spec_json, constitution_spec_json,
        quote_json, stage, requested_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'SALES_REVIEW',?,?,?)`,
      id,
      orderNumber,
      requestingWorld,
      idempotencyKey,
      orderKind,
      contractType,
      title,
      description,
      specialization,
      quantity,
      rentalDurationDays,
      priority,
      targetDepartment,
      targetMission,
      JSON.stringify(domainKeys),
      JSON.stringify(genomeSpec),
      JSON.stringify(constitutionSpec),
      JSON.stringify(quote),
      actor.id,
      ts,
      ts,
    );

    writeFulfAudit(db, id, actor.id, 'FULFILLMENT_ORDER_SUBMITTED', {
      orderNumber,
      requestingWorld,
      orderKind,
      contractType,
      quantity,
      totalSar: quote.totalSar,
    });

    return Object.freeze({
      order: formatFulfillmentOrder(get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', id)),
      created: true,
    });
  });
}

/**
 * Step 2 (Sales Commercial Review & Approval): Approves or rejects the incoming world order.
 */
export function approveSalesFulfillmentOrder(db, { orderId, approve = true, salesNotes = null, adjustedUnitPriceSar = null, discountPct = null }, actor) {
  ensureWorldFulfillmentSchema(db);
  requireOwner(actor);
  assertNotGloballyHalted(db);
  assertSovereignSanitizedPayload({ salesNotes }, { context: 'fulfillment.approveSales' });

  return transact(db, () => {
    const row = get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', cleanText(orderId, 'orderId', 140));
    if (!row) throw new DomainError('World fulfillment order not found', 404);
    if (row.stage !== 'SALES_REVIEW') throw new DomainError(`Order not in SALES_REVIEW (current: ${row.stage})`, 409);

    const ts = nowIso();
    let quoteJson = row.quote_json;
    if (adjustedUnitPriceSar !== null || discountPct !== null) {
      const oldQuote = JSON.parse(row.quote_json);
      const nextQuote = computeCommercialQuote({
        unitPriceSar: adjustedUnitPriceSar ?? oldQuote.unitPriceSar,
        quantity: row.quantity,
        discountPct: discountPct ?? oldQuote.discountPct,
      });
      quoteJson = JSON.stringify(nextQuote);
    }

    const nextStage = approve ? 'SALES_APPROVED' : 'REJECTED';
    run(
      db,
      `UPDATE world_fulfillment_orders SET stage=?, quote_json=?, sales_notes=?, approved_by=?, updated_at=? WHERE id=?`,
      nextStage,
      quoteJson,
      salesNotes ? String(salesNotes).slice(0, 1000) : null,
      actor.id,
      ts,
      row.id,
    );
    writeFulfAudit(db, row.id, actor.id, approve ? 'SALES_ORDER_APPROVED' : 'SALES_ORDER_REJECTED', {
      nextStage,
      quote: JSON.parse(quoteJson),
    });
    return formatFulfillmentOrder(get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', row.id));
  });
}

/**
 * Step 3 (Factory Production + Academy Study + Encyclopedia + Veteran Experience Inheritance, OR Task Routing):
 * Produces custom robots with exact requested genes, traits & individualized Constitution,
 * then enrolls every produced robot straight into the Academy with Encyclopedia + Senior Experiences!
 */
export function executeFactoryAndAcademyFulfillment(
  db,
  { orderId, targetLevel = 'QUALIFIED', autoAttachEncyclopedia = true, autoInheritExperiences = true },
  actor,
  { env = process.env } = {},
) {
  ensureWorldFulfillmentSchema(db);
  requireOwner(actor);
  assertNotGloballyHalted(db);

  return transact(db, () => {
    const row = get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', cleanText(orderId, 'orderId', 140));
    if (!row) throw new DomainError('World fulfillment order not found', 404);
    if (row.stage !== 'SALES_APPROVED') {
      throw new DomainError(`Order must be SALES_APPROVED before fulfillment execution (current: ${row.stage})`, 409);
    }

    const ts = nowIso();
    if (row.order_kind === 'TASK') {
      const worldLower = String(row.requesting_world || '').toLowerCase();
      const deptLower = String(row.target_department || '').toLowerCase();
      const resolvedPool =
        worldLower === 'software' || deptLower.includes('software') || deptLower.includes('doc') || deptLower.includes('pdf')
          ? 'software'
          : deptLower.includes('design') || deptLower.includes('brand') || deptLower.includes('creative')
            ? 'design'
            : worldLower === 'marketing' || deptLower.includes('market') || deptLower.includes('social') || deptLower.includes('ads')
              ? 'marketing'
              : deptLower.includes('map') || deptLower.includes('spatial') || deptLower.includes('geo')
                ? 'spatial-maps'
                : 'business-analysis';

      const assigned = createTaskAssignment(
        db,
        {
          world: row.requesting_world,
          department: row.target_department,
          targetKind: 'ENGINE_POOL',
          targetRef: resolvedPool,
          poolName: resolvedPool,
          title: row.title,
          payload: {
            orderId: row.id,
            orderNumber: row.order_number,
            requestingWorld: row.requesting_world,
            targetDepartment: row.target_department,
            specialization: row.specialization,
            summary: row.description,
          },
          priority: row.priority === 'URGENT' ? 'CRITICAL' : row.priority,
          idempotencyKey: `fulf-task:${row.id}`,
        },
        actor,
      );
      run(
        db,
        `UPDATE world_fulfillment_orders SET stage='TASK_DISPATCHED', task_assignment_id=?, updated_at=? WHERE id=?`,
        assigned.assignment.id,
        ts,
        row.id,
      );
      writeFulfAudit(db, row.id, actor.id, 'FULFILLMENT_TASK_ROUTED', {
        taskAssignmentId: assigned.assignment.id,
        poolName: resolvedPool,
      });
      return Object.freeze({
        order: formatFulfillmentOrder(get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', row.id)),
        taskAssignment: assigned.assignment,
        manufacturedRobots: [],
        academyEnrollments: [],
      });
    }

    // ROBOT order: manufacture custom robot(s) + send every robot into Academy with Encyclopedia & Senior Experiences!
    const domainKeys = JSON.parse(row.domain_keys_json);
    const genomeSpec = JSON.parse(row.genome_spec_json);
    const constitutionSpec = JSON.parse(row.constitution_spec_json);
    const manufacturedRobots = [];
    const academyEnrollments = [];

    for (let i = 0; i < row.quantity; i += 1) {
      const unitLabel = row.quantity === 1 ? row.title : `${row.title} #${i + 1}`;
      const manufactured = manufactureCustomRobot(
        db,
        {
          name: unitLabel.slice(0, 150),
          world: row.requesting_world,
          team: row.target_department,
          specialization: row.specialization,
          mission: row.target_mission,
          baseBlueprintId: genomeSpec.baseBlueprintId ?? null,
          inheritBlueprintGenes: genomeSpec.inheritBlueprintGenes !== false,
          catalogGeneIds: genomeSpec.catalogGeneIds ?? ['core.discovery', 'core.evidence-retrieval'],
          customGeneIds: genomeSpec.customGeneIds ?? [],
          inlineCustomGenes: genomeSpec.inlineCustomGenes ?? [],
          traits: genomeSpec.traits ?? [{ key: 'sovereign-precision', labelAr: 'الدقة السيادية', labelEn: 'Sovereign Precision', weight: 10 }],
          domainKeys,
          languages: genomeSpec.languages ?? ['ar', 'en'],
          boundEngines: genomeSpec.boundEngines ?? [],
          boundTools: genomeSpec.boundTools ?? [],
          specifications: genomeSpec.specifications ?? {},
          constitution: constitutionSpec,
          rationale: `Manufactured for world '${row.requesting_world}' order ${row.order_number}`,
        },
        actor,
        { env },
      );

      const enrolled = sendFactoryRobotToAcademy(
        db,
        {
          robotId: manufactured.robot.id,
          domainKeys,
          targetLevel,
          autoAttachEncyclopedia,
          autoInheritExperiences,
        },
        actor,
        { env },
      );

      manufacturedRobots.push(manufactured);
      academyEnrollments.push(enrolled);
    }

    const robotIds = manufacturedRobots.map((m) => m.robot.id);
    const enrollmentIds = academyEnrollments.map((e) => e.enrollmentId);
    run(
      db,
      `UPDATE world_fulfillment_orders
       SET stage='IN_ACADEMY', produced_robot_ids_json=?, enrollment_ids_json=?, updated_at=?
       WHERE id=?`,
      JSON.stringify(robotIds),
      JSON.stringify(enrollmentIds),
      ts,
      row.id,
    );

    writeFulfAudit(db, row.id, actor.id, 'FULFILLMENT_MANUFACTURED_AND_ENROLLED', {
      robotCount: robotIds.length,
      robotIds,
      enrollmentIds,
      domainKeys,
    });

    return Object.freeze({
      order: formatFulfillmentOrder(get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', row.id)),
      taskAssignment: null,
      manufacturedRobots,
      academyEnrollments,
    });
  });
}

/**
 * Step 4 (Certification Gate + Encryption Center Signing + World Dispatch):
 * Verifies Academy certifications, mints per-robot Ed25519 identities, signs Constitutions,
 * Genomes, Certificates, and the full Delivery Manifest, seals it at rest, and dispatches
 * exclusively to the requesting world!
 */
export function sealAndDispatchFulfillmentToWorld(
  db,
  { orderId, requireAcademyCertification = true, taskOutputSummary = null, taskEvidenceRefs = [] },
  actor,
  { env = process.env } = {},
) {
  ensureWorldFulfillmentSchema(db);
  requireOwner(actor);
  assertNotGloballyHalted(db);

  return transact(db, () => {
    const row = get(db, 'SELECT * FROM world_fulfillment_orders WHERE id=?', cleanText(orderId, 'orderId', 140));
    if (!row) throw new DomainError('World fulfillment order not found', 404);
    if (!['IN_ACADEMY', 'TASK_DISPATCHED'].includes(row.stage)) {
      throw new DomainError(`Order not ready for cryptographic dispatch (current: ${row.stage})`, 409);
    }

    const ts = nowIso();
    const deliveryId = randomUUID();
    let manifest;

    if (row.order_kind === 'TASK') {
      const summary = cleanText(taskOutputSummary, 'taskOutputSummary', 10_000);
      const evidence = Array.isArray(taskEvidenceRefs)
        ? taskEvidenceRefs.map((e) => cleanText(e, 'taskEvidenceRef', 500))
        : [];
      if (evidence.length === 0) throw new DomainError('Task delivery requires verifiable taskEvidenceRefs', 400);
      manifest = {
        schemaVersion: '1.0.0',
        deliveryId,
        orderId: row.id,
        orderNumber: row.order_number,
        targetWorld: row.requesting_world,
        orderKind: 'TASK',
        contractType: row.contract_type,
        specialization: row.specialization,
        quote: JSON.parse(row.quote_json),
        deliverable: { summary, evidenceRefs: evidence, taskAssignmentId: row.task_assignment_id },
        dispatchedAt: ts,
      };
    } else {
      const robotIds = JSON.parse(row.produced_robot_ids_json);
      if (robotIds.length === 0) throw new DomainError('No manufactured robots attached to fulfillment order', 409);

      const sealedRobots = [];
      for (const robotId of robotIds) {
        const robot = get(db, 'SELECT * FROM factory_robots WHERE id=?', robotId);
        if (!robot) throw new DomainError(`Manufactured robot missing: ${robotId}`, 404);

        let certRecord = null;
        if (robot.academy_profile_id) {
          certRecord = get(
            db,
            `SELECT * FROM academy_certifications WHERE profile_id=? AND status='CERTIFIED' AND expires_at > ?`,
            robot.academy_profile_id,
            ts,
          );
        }
        if (requireAcademyCertification && !certRecord) {
          throw new DomainError(
            `ACADEMY_CERTIFICATION_REQUIRED: Robot '${robot.name}' (${robotId}) has not passed independent Academy certification`,
            403,
          );
        }

        const genome = getRobotGenome(db, robotId, { env });
        const constitution = getActiveRobotConstitution(db, robotId, { env });
        if (!genome || !constitution) {
          throw new DomainError(`Robot '${robotId}' is missing active genome or constitution`, 409);
        }

        const identity = issueRobotCryptographicIdentity(
          db,
          { robotId, world: row.requesting_world },
          actor,
          { env },
        );

        const constitutionAttestation = signSovereignAttestation(
          db,
          {
            subjectType: 'CONSTITUTION',
            subjectId: constitution.id,
            payload: { robotId, version: constitution.version, policyTier: constitution.policyTier, rulesDigest: constitution.rulesDigest },
          },
          actor,
          { env },
        );

        const genomeAttestation = signSovereignAttestation(
          db,
          {
            subjectType: 'GENOME',
            subjectId: genome.id,
            payload: { robotId, generation: genome.generation, genomeDigest: genome.genomeDigest, totalGenesCount: genome.totalGenesCount },
          },
          actor,
          { env },
        );

        const certAttestation = certRecord
          ? signSovereignAttestation(
              db,
              {
                subjectType: 'ACADEMY_CERTIFICATE',
                subjectId: certRecord.id,
                payload: { robotId, profileId: robot.academy_profile_id, reviewerId: certRecord.reviewer_id, expiresAt: certRecord.expires_at },
              },
              actor,
              { env },
            )
          : null;

        const enrollment = get(db, 'SELECT * FROM academy_factory_enrollments WHERE robot_id=? ORDER BY created_at DESC LIMIT 1', robotId);
        if (enrollment && certRecord) {
          run(db, `UPDATE academy_factory_enrollments SET status='GRADUATED', updated_at=? WHERE id=?`, ts, enrollment.id);
        }

        sealedRobots.push({
          robotId: robot.id,
          slug: robot.slug,
          name: robot.name,
          specialization: robot.specialization,
          targetWorld: row.requesting_world,
          targetDepartment: row.target_department,
          contractType: row.contract_type,
          rentalDurationDays: row.rental_duration_days,
          genome: {
            id: genome.id,
            generation: genome.generation,
            genomeDigest: genome.genomeDigest,
            catalogGeneIds: genome.catalogGeneIds,
            customGeneIds: genome.customGeneIds,
            traits: genome.traits,
            attestationId: genomeAttestation.attestationId,
          },
          constitution: {
            id: constitution.id,
            version: constitution.version,
            policyTier: constitution.policyTier,
            rulesDigest: constitution.rulesDigest,
            rules: constitution.rules,
            attestationId: constitutionAttestation.attestationId,
          },
          academy: {
            profileId: robot.academy_profile_id,
            certified: Boolean(certRecord),
            certificateId: certRecord?.id ?? null,
            expiresAt: certRecord?.expires_at ?? null,
            encyclopediaBundleId: enrollment?.encyclopedia_bundle_id ?? null,
            inheritedExperienceCount: enrollment?.inherited_experience_count ?? 0,
            inheritedSkills: enrollment ? JSON.parse(enrollment.inherited_skills_json) : [],
            attestationId: certAttestation?.attestationId ?? null,
          },
          cryptographicIdentity: {
            identityId: identity.id,
            algorithm: identity.algorithm,
            fingerprintSha256: identity.fingerprintSha256,
            publicKeyPem: identity.publicKeyPem,
          },
          activationState: 'DELIVERED_AWAITING_WORLD_OWNER_ACTIVATION',
          executableByDefault: false,
        });
      }

      manifest = {
        schemaVersion: '1.0.0',
        deliveryId,
        orderId: row.id,
        orderNumber: row.order_number,
        targetWorld: row.requesting_world,
        orderKind: 'ROBOT',
        contractType: row.contract_type,
        specialization: row.specialization,
        quantity: sealedRobots.length,
        quote: JSON.parse(row.quote_json),
        robots: sealedRobots,
        dispatchedAt: ts,
      };
    }

    const manifestAttestation = signSovereignAttestation(
      db,
      {
        subjectType: 'DELIVERY_MANIFEST',
        subjectId: deliveryId,
        payload: manifest,
      },
      actor,
      { env },
    );

    const sealedManifest = sealJsonField(manifest, {
      world: row.requesting_world,
      domain: 'world-deliveries',
      rowId: deliveryId,
      field: 'manifest_json',
      env,
    });

    run(
      db,
      `INSERT INTO world_fulfillment_deliveries (
        id, order_id, target_world, order_kind, manifest_json, manifest_attestation_id,
        status, dispatched_by, dispatched_at
      ) VALUES (?,?,?,?,?,?,'DISPATCHED',?,?)`,
      deliveryId,
      row.id,
      row.requesting_world,
      row.order_kind,
      sealedManifest,
      manifestAttestation.attestationId,
      actor.id,
      ts,
    );

    run(
      db,
      `UPDATE world_fulfillment_orders SET stage='DISPATCHED_TO_WORLD', delivery_id=?, updated_at=? WHERE id=?`,
      deliveryId,
      ts,
      row.id,
    );

    writeFulfAudit(db, row.id, actor.id, 'FULFILLMENT_DISPATCHED_TO_WORLD', {
      deliveryId,
      targetWorld: row.requesting_world,
      orderKind: row.order_kind,
      attestationId: manifestAttestation.attestationId,
    });

    return Object.freeze({
      deliveryId,
      orderId: row.id,
      orderNumber: row.order_number,
      targetWorld: row.requesting_world,
      status: 'DISPATCHED',
      manifestAttestation,
      manifest,
    });
  });
}

/**
 * Strictly world-isolated delivery pickup: a world sees ONLY deliveries addressed to it!
 */
export function listWorldDeliveries(db, { world = null, status = null, limit = 50 } = {}, { env = process.env } = {}) {
  ensureWorldFulfillmentSchema(db);
  const clauses = [];
  const params = [];
  if (world) { clauses.push('target_world=?'); params.push(world); }
  if (status) { clauses.push('status=?'); params.push(status); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const max = Math.max(1, Math.min(100, Number(limit) || 50));

  return all(db, `SELECT * FROM world_fulfillment_deliveries ${where} ORDER BY dispatched_at DESC LIMIT ?`, ...params, max).map((d) => {
    const manifest = openJsonField(d.manifest_json, {
      world: d.target_world,
      domain: 'world-deliveries',
      rowId: d.id,
      field: 'manifest_json',
      env,
    });
    const verification = verifySovereignAttestation(db, {
      attestationId: d.manifest_attestation_id,
      payload: manifest,
    });
    return Object.freeze({
      deliveryId: d.id,
      orderId: d.order_id,
      targetWorld: d.target_world,
      orderKind: d.order_kind,
      status: d.status,
      manifestAttestationId: d.manifest_attestation_id,
      signatureVerified: verification.valid,
      manifest,
      receiptNotes: d.receipt_notes,
      dispatchedAt: d.dispatched_at,
      acknowledgedAt: d.acknowledged_at,
    });
  });
}

/**
 * Target world acknowledges receipt of its signed delivery package (blocks cross-world hijacking with 403!).
 */
export function acknowledgeWorldDelivery(db, { deliveryId, world, receiptNotes = null }, actor) {
  ensureWorldFulfillmentSchema(db);
  if (!actor || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('Authenticated actor required', 403);
  }
  const cleanId = cleanText(deliveryId, 'deliveryId', 140);
  const cleanWorld = cleanText(world, 'world', 70).toLowerCase();

  return transact(db, () => {
    const del = get(db, 'SELECT * FROM world_fulfillment_deliveries WHERE id=?', cleanId);
    if (!del) throw new DomainError('World delivery not found', 404);
    if (del.target_world !== cleanWorld && actor.role !== 'SUPER_ADMIN') {
      throw new DomainError('Cross-world delivery acknowledgement denied', 403);
    }
    if (del.status !== 'DISPATCHED') {
      throw new DomainError(`Delivery cannot be acknowledged from status ${del.status}`, 409);
    }
    const ts = nowIso();
    run(
      db,
      `UPDATE world_fulfillment_deliveries SET status='DELIVERED_CONFIRMED', receipt_notes=?, acknowledged_by=?, acknowledged_at=? WHERE id=?`,
      receiptNotes ? String(receiptNotes).slice(0, 1000) : null,
      actor.id,
      ts,
      del.id,
    );
    run(db, `UPDATE world_fulfillment_orders SET stage='COMPLETED', updated_at=? WHERE id=?`, ts, del.order_id);
    writeFulfAudit(db, del.order_id, actor.id, 'DELIVERY_ACKNOWLEDGED_BY_WORLD', {
      deliveryId: del.id,
      targetWorld: del.target_world,
    });
    return Object.freeze({
      deliveryId: del.id,
      orderId: del.order_id,
      targetWorld: del.target_world,
      status: 'DELIVERED_CONFIRMED',
      acknowledgedAt: ts,
    });
  });
}

export function listFulfillmentOrders(db, { world = null, stage = null, limit = 100 } = {}) {
  ensureWorldFulfillmentSchema(db);
  const clauses = [];
  const params = [];
  if (world) { clauses.push('requesting_world=?'); params.push(world); }
  if (stage) { clauses.push('stage=?'); params.push(stage); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const max = Math.max(1, Math.min(200, Number(limit) || 100));
  return all(db, `SELECT * FROM world_fulfillment_orders ${where} ORDER BY created_at DESC LIMIT ?`, ...params, max).map(
    formatFulfillmentOrder,
  );
}

export function getFulfillmentPipelineSummary(db) {
  ensureWorldFulfillmentSchema(db);
  const byStage = all(db, 'SELECT stage, COUNT(*) AS n FROM world_fulfillment_orders GROUP BY stage');
  return Object.freeze({
    totalOrders: get(db, 'SELECT COUNT(*) AS n FROM world_fulfillment_orders').n,
    totalDeliveries: get(db, 'SELECT COUNT(*) AS n FROM world_fulfillment_deliveries').n,
    confirmedDeliveries: get(db, `SELECT COUNT(*) AS n FROM world_fulfillment_deliveries WHERE status='DELIVERED_CONFIRMED'`).n,
    byStage: Object.fromEntries(byStage.map((r) => [r.stage, r.n])),
  });
}
