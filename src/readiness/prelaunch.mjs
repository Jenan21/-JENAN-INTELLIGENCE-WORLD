/**
 * JENAN PRO — immutable preparation-only release boundary (2026-11-18).
 * This module has NO enable/arm/start/produce function. Importing it has no side effects.
 * A future, separately reviewed owner activation design must replace this gate
 * after external readiness evidence is independently verified.
 */
export const PRELAUNCH_PHASE = 'PREPARATION_LOCKED';

// Block operations through the currently exposed private HTTP boundary.  
// Inventory registrations and proposed genetics are included because the owner
// explicitly forbade both robot production and operation during preparation.
export const FROZEN_API_ACTIONS = Object.freeze([
  ['POST', '/api/bridge/orders'],
  ['POST', '/api/admin/sales/route'],
  ['POST', '/api/admin/manufacturing/ready'],
  ['POST', '/api/admin/inventory'],
  ['POST', '/api/admin/tasks/result'],
  ['POST', '/api/admin/delivery/approve'],
  ['POST', '/api/admin/experiments'],
]);
const BLOCKED = new Set(FROZEN_API_ACTIONS.map(([method, path]) => `${method} ${path}`));

// Installation of code is not proof of ready-to-operate services.
const ITEMS = [
  ['robot_inventory', 'جرد الروبوتات الحقيقي وترحيل الصلاحيات'],
  ['genetics', 'مترجم الجينات والمصنع واختبارات سلامة الإنتاج'],
  ['academy', 'الأكاديمية والتقييم المستقل والشهادات'],
  ['knowledge', 'مركز المعلومات ومنح المعرفة حسب العالم والتخصص والمهمة'],
  ['encryption', 'التشفير وإدارة المفاتيح واستعادة البيانات'],
  ['robot_identity', 'هوية الروبوتات الموثوقة والمصادقة الخادمية'],
  ['private_bridge', 'الجسر الآمن بين عالم الذكاء وحلول الأعمال'],
  ['tasks', 'محرك المهام وموافقات التنفيذ وسجلات المخرجات'],
  ['models', 'موصلات النماذج والقدرات والأدوات'],
  ['cost_controls', 'حدود الإنفاق والإيقاف الطارئ'],
  ['backups', 'النسخ الاحتياطية واستعادة الخدمة'],
  ['monitoring', 'التدقيق والمراقبة والإنذارات'],
  ['integration', 'اختبارات التكامل والأمان والطرفين في بيئة خاصة'],
  ['owner_release', 'إذن المالك النهائي بعد عرض الأدلة'],
];
export const REQUIRED_READINESS_CHECKS = Object.freeze(ITEMS.map(([id, label]) => Object.freeze({id, label})));

export class PrelaunchLockedError extends Error {
  constructor() {
    super('PREPARATION_ONLY_OPERATION_LOCKED');
    this.name = 'PrelaunchLockedError';
    this.status = 423;
  }
}
export function isFrozenApiAction(method, path) {
  return BLOCKED.has(`${method} ${path}`);
}
export function assertApiPreparationLock(method, path) {
  if (isFrozenApiAction(method, path)) throw new PrelaunchLockedError();
}
export function prelaunchReadiness() {
  const checks = REQUIRED_READINESS_CHECKS.map(item => ({
    id: item.id, label: item.label, status: 'NOT_INDEPENDENTLY_VERIFIED',
  }));
  return {
    phase: PRELAUNCH_PHASE,
    operatingRobots: false,
    robotProductionPermitted: false,
    automatedTasksPermitted: false,
    paidModelsPermitted: false,
    deploymentPermitted: false,
    activation: {
      state: 'DISABLED',
      buttonLabel: 'تشغيل عالم الذكاء',
      buttonEnabled: false,
      reason: 'REQUIRES_VERIFIED_EVIDENCE_AND_FUTURE_EXPLICIT_OWNER_AUTHORIZATION',
    },
    readinessChecks: checks,
    verifiedChecks: 0,
    totalChecks: checks.length,
    noImplicitUnlock: true,
  };
}
