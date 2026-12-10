/**
 * One explicit initialization entry point for the transferred Intelligence
 * World components. Nothing is started automatically and no HTTP routes
 * or external providers are registered by importing this module.
 */
import { ensureAcademySchema } from '../academy/registry.mjs';
import { ensureAcademyCurriculumSchema } from '../academy/curriculum.mjs';
import { ensureAcademyQueueSchema } from '../academy/queue.mjs';
import { ensureCentralKnowledgeSchema } from '../knowledge/registry.mjs';
import { ensureKnowledgeQualitySchema } from '../knowledge/confidence-quality.mjs';
import { ensureKnowledgeEvidenceLinksSchema } from '../knowledge/version-history.mjs';
import { ensureFactorySchema } from './production-service.mjs';
import { ensureFactoryBridgeIntakeSchema } from './bridge-intake.mjs';
import { ensureModelRoutingSchema } from '../models/routing.mjs';
import { ensureWorkforceTrainingSchema } from '../academy/workforce-upskilling.mjs';
import { ensureWorkforceDemandSchema } from './workforce-planning.mjs';
import { ensureRobotGovernanceSchema } from './governance.mjs';
import { ensureDocumentCenterSchema } from '../documents/center.mjs';
import { ensureWorldImmunitySchema } from '../security/world-immunity.mjs';
import { ensureGeneticRuntimeSchema } from './genetic-runtime.mjs';
import { ensurePilotTaskWorkflowSchema } from '../orchestration/pilot-task-workflow.mjs';
import { ensureMissionEngineSchema } from '../orchestration/mission-engine.mjs';
import { ensureOperationsMonitorSchema } from '../monitoring/operations-monitor.mjs';
import { ensurePilotTrioSchema } from './pilot-trio.mjs';
import { ensureOwnerPasswordSchema } from '../security/owner-password.mjs';
import { ensureCreativeStudioSchema } from '../creative/studio-service.mjs';
import { ensureAcademyClassificationSchema } from '../academy/classifications.mjs';
import { getAcademyTaxonomySummary } from '../academy/taxonomy-catalog.mjs';
import { ensureEngineGatewaySchema } from '../engines/engine-gateway.mjs';
import { ensureTaskAssignmentSchema } from '../orchestration/task-assignment-service.mjs';
import { ensureSalesDepartmentSchema } from '../sales/sales-department-service.mjs';
import { ensureExecutiveCommandSchema } from '../executive/executive-command-service.mjs';
import { WORLD_ROBOT_PROFILES } from './world-robot-profiles.mjs';
import { ensureRobotProductionEngineSchema } from './robot-production-engine.mjs';
import { validateSpecialistCatalogIntegrity } from '../academy/specialist-profiles-catalog.mjs';
import { ensureAcademyOperationsSchema } from '../academy/evolution-and-operations-service.mjs';
import { ensureVersionedKnowledgeSchema } from '../knowledge/versioned-knowledge-and-intake.mjs';
import { ensureRobotEvolutionSchema } from '../evolution/robot-evolution-and-rd-engine.mjs';
import { ensureRobotConstitutionSchema } from './robot-constitution-engine.mjs';
import { ensureCustomGenomeSchema } from './custom-genome-composer.mjs';
import { ensureEncyclopediaAndExperienceSchema } from '../knowledge/encyclopedia-and-experience-hub.mjs';
import { ensureAcademySelfEvolutionSchema } from '../academy/academy-self-evolution-engine.mjs';
import { ensureEncryptionCenterSchema } from '../security/encryption-center-service.mjs';
import { ensureWorldFulfillmentSchema } from '../sales/world-fulfillment-pipeline.mjs';
import { ensureDarkGenomeForgeSchema, getDarkGenomeForgeSummary } from './dark-genome-forge.mjs';
import { ensureCryptoSniperCorpsSchema } from '../trading/crypto-sniper-corps.mjs';
import { ensureExchangeSimSchema } from '../exchange-sim/matching-engine.mjs';
import { ensureSovereignSwarmsSchema } from '../swarms/sovereign-swarms-corps.mjs';
import { ensureRobotCommandHierarchySchema } from '../swarms/robot-command-hierarchy.mjs';

export function initializePrivateFactoryStore(db,{securityDb=db}={}) {
  ensureAcademySchema(db);
  ensureAcademyCurriculumSchema(db);
  ensureAcademyClassificationSchema(db);
  ensureAcademyQueueSchema(db);
  ensureCentralKnowledgeSchema(db);
  ensureKnowledgeQualitySchema(db);
  ensureKnowledgeEvidenceLinksSchema(db);
  ensureFactorySchema(db);
  ensureFactoryBridgeIntakeSchema(db);
  ensureRobotProductionEngineSchema(db);
  ensureAcademyOperationsSchema(db);
  ensureVersionedKnowledgeSchema(db);
  ensureRobotEvolutionSchema(db);
  ensureRobotConstitutionSchema(db);
  ensureCustomGenomeSchema(db);
  ensureEncyclopediaAndExperienceSchema(db);
  ensureAcademySelfEvolutionSchema(db);
  ensureEncryptionCenterSchema(db);
  ensureWorldFulfillmentSchema(db);
  ensureDarkGenomeForgeSchema(db);
  ensureCryptoSniperCorpsSchema(db);
  ensureExchangeSimSchema(db);
  ensureSovereignSwarmsSchema(db);
  ensureRobotCommandHierarchySchema(db);
  ensureModelRoutingSchema(db);
  ensureWorkforceTrainingSchema(db);
  ensureWorkforceDemandSchema(db);
  ensureRobotGovernanceSchema(db);
  ensureDocumentCenterSchema(db);
  // Schema only: no security monitor, HTTP server, model, or worker is launched.
  ensureWorldImmunitySchema(securityDb);
  ensureGeneticRuntimeSchema(db);
  ensurePilotTaskWorkflowSchema(db);
  ensureMissionEngineSchema(db);
  ensureOperationsMonitorSchema(db);
  ensurePilotTrioSchema(db);
  ensureOwnerPasswordSchema(db);
  ensureCreativeStudioSchema(db);
  ensureEngineGatewaySchema(db);
  ensureTaskAssignmentSchema(db);
  ensureSalesDepartmentSchema(db);
  ensureExecutiveCommandSchema(db);
  return Object.freeze({ initialized: true, serverStarted: false, robotsActivated: 0,
    externalModelCalls: 0, automaticTasks: false });
}
export function privateFactorySnapshot(db,{securityDb=db}={}) {
  const count = table => db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
  // Only names fixed in this module may be queried; never accept a table name from HTTP input.
  return Object.freeze({
    academyPrograms: count('academy_programs'),
    academyCourses: count('academy_courses'),
    academyLessons: count('academy_lessons'),
    academyLabs: count('academy_labs'),
    academySkills: count('academy_skills'),
    academyClassifications: count('academy_classifications'),
    academyClassificationEngines: count('academy_classification_engines'),
    academyClassificationEnrollments: count('academy_classification_enrollments'),
    academyCandidates: count('academy_profiles'),
    certifiedCandidates: db.prepare(`SELECT COUNT(*) AS n FROM academy_profiles p JOIN academy_certifications c
      ON c.profile_id=p.id WHERE p.status='CERTIFIED' AND c.status='CERTIFIED' AND c.expires_at>?`).get(new Date().toISOString()).n,
    knowledgeSources: count('central_knowledge_sources'),
    knowledgeVersions: count('central_knowledge_versions'),
    knowledgeGrants: count('central_knowledge_grants'),
    knowledgeQualityAssessments: count('central_knowledge_quality_assessments'),
    knowledgeEvidenceLinks: count('central_knowledge_evidence_links'),
    productionBatches: count('factory_batches'),
    stagedBridgeRobotOrders: count('factory_bridge_intake'),
    modelCatalogEntries: count('model_catalog'),
    modelExecutionMetrics: count('model_execution_metrics'),
    trainingCohortEnrollments: count('workforce_training_enrollments'),
    workforceDemands: count('workforce_demands'),
    governanceAssignments: count('robot_governance_roster'),
    documentCenterRecords: count('doc_center_records'),
    informationCenterInbox: count('central_information_intake'),
    protectedWorlds: securityDb.prepare('SELECT COUNT(*) AS n FROM immunity_worlds').get().n,
    quarantinedWorlds: securityDb.prepare("SELECT COUNT(*) AS n FROM immunity_worlds WHERE mode IN ('QUARANTINED','VERIFYING')").get().n,
    geneticPilotCandidates: count('genetic_pilot_candidates'),
    geneticSandboxExecutions: count('genetic_pilot_experiments'),
    pilotTaskRequests: count('pilot_tasks'),
    missionRuns: count('mission_runs'),
    geneticCertificationCases: count('genetic_pilot_certification_cases'),
    reviewedLocalGeneBindings: db.prepare("SELECT COUNT(*) AS n FROM genetic_skill_bindings WHERE review_state='VERIFIED'").get().n,
    operationalAlerts: count('ops_alerts'),
    operationalIncidents: count('ops_incidents'),
    backupRecords: count('ops_backup_records'),
    restoreDrills: count('ops_restore_drills'),
    evaluationFeedback: count('ops_evaluation_feedback'),
    pilotTrioProvisioned: count('pilot_trio_robots'),
    pilotTrioRuns: count('pilot_trio_runs'),
    creativeStudioAssets: count('creative_studio_assets'),
    centralEngineJobs: count('engine_jobs'),
    centralEngineArtifacts: count('engine_artifacts'),
    brandKits: count('brand_kits'),
    socialAccounts: count('social_accounts'),
    scheduledSocialPosts: count('social_posts'),
    adCampaignDrafts: count('marketing_ad_campaigns'),
    landingPages: count('marketing_landing_pages'),
    taskAssignments: count('task_assignments'),
    salesPackages: count('sales_packages'),
    salesCampaigns: count('sales_campaigns'),
    salesOpportunities: count('sales_opportunities'),
    executiveDirectives: count('executive_directives'),
    academyTaxonomyDomains: getAcademyTaxonomySummary().totalDomains,
    academySpecialistProfiles: validateSpecialistCatalogIntegrity().totalProfiles,
    worldRobotProfiles: WORLD_ROBOT_PROFILES.length,
    factoryRobots: count('factory_robots'),
    factoryRuntimeAllocations: count('factory_runtime_allocations'),
    factoryProcurementOrders: count('factory_procurement_orders'),
    academyCohorts: count('academy_cohorts'),
    robotAcademicExperiences: count('robot_academic_experiences'),
    robotEvolutions: count('robot_evolutions'),
    versionedKnowledgeEntries: count('versioned_knowledge_entries'),
    knowledgeRobotGrants: count('knowledge_robot_grants'),
    knowledgeReferenceImports: count('knowledge_reference_imports'),
    activeRobotConstitutions: db.prepare("SELECT COUNT(*) AS n FROM robot_constitutions WHERE status='ACTIVE'").get().n,
    customGeneDefinitions: db.prepare("SELECT COUNT(*) AS n FROM custom_gene_definitions WHERE status='ACTIVE'").get().n,
    composedRobotGenomes: db.prepare("SELECT COUNT(*) AS n FROM composed_robot_genomes WHERE status='ACTIVE'").get().n,
    encyclopediaDomains: db.prepare("SELECT COUNT(*) AS n FROM encyclopedia_domains WHERE status='ACTIVE'").get().n,
    encyclopediaApprovedArticles: db.prepare("SELECT COUNT(*) AS n FROM encyclopedia_articles WHERE status='APPROVED'").get().n,
    publishedExperienceBroadcasts: db.prepare("SELECT COUNT(*) AS n FROM robot_experience_broadcasts WHERE status='PUBLISHED'").get().n,
    robotExperienceInheritances: count('robot_experience_inheritances'),
    academyDynamicDomains: db.prepare("SELECT COUNT(*) AS n FROM academy_dynamic_domains WHERE status='ACTIVE'").get().n,
    academyFactoryEnrollments: count('academy_factory_enrollments'),
    cryptoRobotIdentities: db.prepare("SELECT COUNT(*) AS n FROM crypto_robot_identities WHERE status='ACTIVE'").get().n,
    cryptoSignedAttestations: count('crypto_signed_attestations'),
    worldFulfillmentOrders: count('world_fulfillment_orders'),
    worldFulfillmentDeliveries: count('world_fulfillment_deliveries'),
    darkGenomeGenePoolSize: getDarkGenomeForgeSummary(db).genePoolSize,
    darkGenomeLineages: getDarkGenomeForgeSummary(db).pureLineagesAvailable,
    darkGenomeHybridPacks: getDarkGenomeForgeSummary(db).hybridPacksAvailable,
    darkGenomeDeployments: count('dark_genome_deployments'),
    darkGenomePureSpecialists: db.prepare("SELECT COUNT(*) AS n FROM dark_genome_deployments WHERE mode='PURE_DARK_SPECIALIST'").get().n,
    darkGenomeHybridInfused: db.prepare("SELECT COUNT(*) AS n FROM dark_genome_deployments WHERE mode='HYBRID_DARK_INFUSED'").get().n,
    darkGenomeCompromisedContainment: db.prepare("SELECT COUNT(*) AS n FROM dark_genome_deployments WHERE qualification_status='CONTAINMENT_COMPROMISED'").get().n,
    cryptoCorpsSquads: count('crypto_corps_squads'),
    cryptoCorpsMembers: count('crypto_corps_members'),
    cryptoOpportunityEvaluations: count('crypto_opportunity_evaluations'),
    cryptoPaperPositions: count('crypto_paper_positions'),
    cryptoAccountabilityCases: count('crypto_accountability_ledger'),
    cryptoExpansionProposals: count('crypto_expansion_proposals'),
    exchangeSimMarkets: count('exsim_markets'),
    exchangeSimAccounts: count('exsim_accounts'),
    exchangeSimOrders: count('exsim_orders'),
    exchangeSimTrades: count('exsim_trades'),
    sovereignSwarms: count('sovereign_swarms'),
    sovereignSwarmMembers: count('sovereign_swarm_members'),
    sovereignSwarmMissions: count('sovereign_swarm_missions'),
    commandChiefDirectors: count('command_chief_directors'),
    commandSupervisorAssignments: count('command_supervisor_assignments'),
    commandAdminInbox: count('command_admin_inbox'),
    executableRobotsProducedByThisFactory: db.prepare("SELECT COUNT(*) AS n FROM pilot_trio_robots WHERE state IN ('CERTIFIED_READY','ACTIVE_PILOT')").get().n,
    automaticTasksStarted: 0,
    externalModelCalls: db.prepare("SELECT COUNT(*) AS n FROM pilot_trio_runs WHERE mode='LIVE_MODEL' AND status='COMPLETED'").get().n,
  });
}
