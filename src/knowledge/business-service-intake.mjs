/**
 * Explicit, idempotent, PRIVATE intake of the owner's JENAN PRO service specifications.
 * Product decisions are UNVERIFIED knowledge DRAFTS, not operational customer records.
 * Never execute work, call a model, publish, grant knowledge, or start a web endpoint.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DomainError } from '../core.mjs';
import {
  ensureCentralKnowledgeSchema, createCentralKnowledgeSource, submitCentralKnowledgeVersion,
} from './registry.mjs';

const PACKAGE_URL = new URL('../../assets/knowledge-intake/business-world-services-2026-11-17.json', import.meta.url);
const PACKAGE_ID = 'jenan-pro-business-world-service-knowledge-2026-11-17';
const SPECIALTIES = Object.freeze({
  competitors: 'spatial_market', market: 'spatial_market', feasibility: 'feasibility',
  'before-financing': 'financial_diagnostics',
  'purchase-sell-stock': 'commercial_operations',
  'operational-productivity': 'operational_productivity',
  'finance-management': 'treasury_and_debt',
  growth: 'business_growth', remediation: 'business_remediation',
});
const q = (db, sql, ...params) => db.prepare(sql).get(...params);
const exec = (db, sql, ...params) => db.prepare(sql).run(...params);

function owner(actor) {
  if (actor?.role !== 'SUPER_ADMIN' || typeof actor.id !== 'string' || !actor.id.trim()) {
    throw new DomainError('SUPER_ADMIN approval is required for knowledge intake', 403);
  }
}

export function loadBusinessServicesPackage() {
  const raw = readFileSync(PACKAGE_URL, 'utf8');
  const pack = JSON.parse(raw);
  if (pack.packageId !== PACKAGE_ID || pack.importMode !== 'REVIEW_ONLY' ||
      pack.state !== 'CANDIDATE_DRAFT' || pack.confidentiality !== 'INTERNAL_PRODUCT_SPEC_NO_CUSTOMER_RECORDS' ||
      pack.evidencePolicy?.published !== false || pack.evidencePolicy?.autoRetrieval !== false ||
      !Array.isArray(pack.sections) || pack.sections.length !== 3) {
    throw new DomainError('Untrusted or unexpectedly changed business services package', 409);
  }
  const services = pack.sections.flatMap(section => {
    if (!Array.isArray(section.services) || section.services.length !== 3 ||
        section.serviceCount !== 3) throw new DomainError('Invalid section service count', 409);
    return section.services.map(service => ({ sectionId: section.id, sectionName: section.name, service }));
  });
  if (services.length !== 9 || new Set(services.map(s => s.service.id)).size !== 9 ||
      services.some(s => !SPECIALTIES[s.service.id] ||
        typeof s.service.name !== 'string' || !s.service.name.trim())) {
    throw new DomainError('Unexpected business services catalog', 409);
  }
  return Object.freeze({
    packageId: PACKAGE_ID, checksum: createHash('sha256').update(raw).digest('hex'),
    services, count: services.length,
  });
}

/** Read only by default: no tables, SQLite files, network or external actions. */
export function planBusinessKnowledgeIntake() {
  const pack = loadBusinessServicesPackage();
  return Object.freeze({
    packageId: pack.packageId, checksum: pack.checksum,
    count: pack.count, world: 'business', mode: 'DRAFT_REVIEW_ONLY', executed: false,
    services: pack.services.map(({sectionId,service}) => ({
      sectionId, serviceId: service.id, title: service.name,
      specialty: SPECIALTIES[service.id],
    })),
  });
}

export function stageBusinessKnowledgeDrafts(db, actor) {
  owner(actor);
  const pack = loadBusinessServicesPackage();
  ensureCentralKnowledgeSchema(db);
  db.exec(`CREATE TABLE IF NOT EXISTS business_service_knowledge_intake (
    package_id TEXT NOT NULL, service_id TEXT NOT NULL, source_id TEXT NOT NULL,
    version_id TEXT NOT NULL, package_checksum TEXT NOT NULL, staged_at TEXT NOT NULL,
    PRIMARY KEY(package_id, service_id),
    FOREIGN KEY(source_id) REFERENCES central_knowledge_sources(id),
    FOREIGN KEY(version_id) REFERENCES central_knowledge_versions(id)
  )`);

  const items = [];
  for (const {sectionId, sectionName, service} of pack.services) {
    const title = 'JENAN PRO SERVICE SPEC / ' + service.id;
    const existing = q(db, `SELECT i.source_id AS sourceId, i.version_id AS versionId,
        i.package_checksum AS packageChecksum, v.state AS versionState
        FROM business_service_knowledge_intake i
        JOIN central_knowledge_versions v ON v.id=i.version_id
        WHERE i.package_id=? AND i.service_id=?`, pack.packageId, service.id);
    if (existing) {
      // A source cannot silently be overwritten or duplicated when catalog changes.
      if (existing.packageChecksum !== pack.checksum) {
        throw new DomainError('Knowledge package changed: manual independent version review required', 409);
      }
      items.push({id:service.id, sourceId:existing.sourceId, versionId:existing.versionId,
        state:existing.versionState, created:false});
      continue;
    }

    // Recover safely from interruption between the central registry's individually
    // committed source/version operations and the local intake checkpoint insert.
    let source = q(db, `SELECT id, specialty, license_class AS licenseClass, scope, owner_world AS world
      FROM central_knowledge_sources WHERE title=? AND owner_world='business'
      ORDER BY created_at ASC LIMIT 1`, title);
    if (source && (source.specialty !== SPECIALTIES[service.id] ||
        source.licenseClass !== 'JENAN_OWNED' || source.scope !== 'WORLD')) {
      throw new DomainError('Existing knowledge source conflicts with the service specification', 409);
    }
    if (!source) {
      const created = createCentralKnowledgeSource(db, {
        title, specialty:SPECIALTIES[service.id],scope:'WORLD',
        world:'business',licenseClass:'JENAN_OWNED',
      }, actor);
      source = {id:created.id};
    }
    let version = q(db, `SELECT id, state, content FROM central_knowledge_versions
      WHERE source_id=? ORDER BY version_no DESC LIMIT 1`, source.id);
    const expectedContent = JSON.stringify({
      packageId:pack.packageId, sectionId, sectionName, service,
      classification:'OWNER_PRODUCT_DECISION_NOT_PERFORMANCE_EVIDENCE',
    });
    if (version && version.content !== expectedContent) {
      throw new DomainError('Knowledge version differs from expected immutable product decisions', 409);
    }
    if (!version) {
      const created = submitCentralKnowledgeVersion(db,{
        sourceId:source.id,title:service.name,content:expectedContent,
        evidenceStatus:'UNVERIFIED',origin:'OWNER_PRODUCT_DECISION',
        provenance:[{kind:'OWNER_DECISION',label:'JENAN PRO approved service naming and scope',
          reference:'owner-conversation-2026-11-17#'+service.id}],
      },actor);
      version = {id:created.id,state:created.state};
    }
    exec(db,`INSERT INTO business_service_knowledge_intake
      (package_id,service_id,source_id,version_id,package_checksum,staged_at)
      VALUES(?,?,?,?,?,?)`, pack.packageId,service.id,source.id,version.id,
      pack.checksum,new Date().toISOString());
    items.push({id:service.id,sourceId:source.id,versionId:version.id,
      state:version.state,created:true});
  }
  return Object.freeze({
    packageId:pack.packageId, packageChecksum:pack.checksum, imported:items.length,
    created:items.filter(x=>x.created).length, mode:'DRAFT_REVIEW_ONLY',
    published:false, grantsCreated:0, robotsStarted:0, modelCalls:0, items,
  });
}
