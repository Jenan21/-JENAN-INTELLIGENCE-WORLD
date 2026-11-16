import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(
  new URL('../assets/knowledge-intake/business-world-services-2026-11-17.json', import.meta.url),
  'utf8',
));

const section = id => catalog.sections.find(s => s.id === id);
const service = (sectionId, id) => section(sectionId)?.services.find(s => s.id === id);

test('service knowledge is a staged candidate, not published knowledge or customer data', () => {
  assert.equal(catalog.importMode, 'REVIEW_ONLY');
  assert.equal(catalog.state, 'CANDIDATE_DRAFT');
  assert.equal(catalog.evidencePolicy.published, false);
  assert.equal(catalog.evidencePolicy.autoRetrieval, false);
  assert.equal(catalog.confidentiality, 'INTERNAL_PRODUCT_SPEC_NO_CUSTOMER_RECORDS');
  assert.equal(catalog.implementationStatus, 'SPECIFICATION_STAGED_NOT_CONNECTED_TO_LIVE_BUSINESS_DATA');
  assert.ok(catalog.boundaries.prohibited.some(x => x.includes('Auto-publish')));
});

test('nine unique services across three business sections', () => {
  assert.deepEqual(catalog.sections.map(s => [s.id, s.serviceCount]), [
    ['map', 3], ['secrets', 3], ['improve', 3],
  ]);
  const ids = catalog.sections.flatMap(s => {
    assert.equal(s.services.length, s.serviceCount);
    return s.services.map(sv => sv.id);
  });
  assert.equal(new Set(ids).size, 9);
});

test('purchase/sales/inventory remain one selectable service and sick branch is an outcome', () => {
  const s = service('secrets', 'purchase-sell-stock');
  assert.deepEqual(s.selection.domains, ['SALES', 'PURCHASING', 'INVENTORY']);
  assert.equal(s.selection.domainCount, 'ANY_NONEMPTY_SUBSET');
  assert.deepEqual(s.selection.branches, ['SINGLE', 'MULTIPLE', 'ALL']);
  assert.ok(s.outputs.some(x => x.includes('الفرع المريض')));
  assert.equal(service('secrets', 'sick-branch'), undefined);
});

test('finance, growth and remediation each have distinct boundaries', () => {
  assert.equal(section('improve').serviceModel, 'CONTINUOUS_SUBSCRIPTION_WITH_MEASURABLE_MONTHLY_VALUE');
  assert.ok(service('improve', 'finance-management').planning.weeklyCashFlowHorizonWeeks >= 13);
  assert.ok(service('improve', 'finance-management').vitalRule.includes('لا تُزاد الدفعة'));
  assert.ok(service('improve', 'growth').dependencies.includes('improve.finance-management'));
  assert.ok(service('improve', 'remediation').dependencies.includes('secrets.purchase-sell-stock'));
  assert.ok(service('improve', 'remediation').controls.some(x => x.includes('تلقائيًا')));
});

test('contracts and approval constraints prevent treating specifications as executable actions', () => {
  for (const contract of ['serviceRequest','diagnosticFinding','remediationPlan','financialCalendar','forecastScenario','growthOpportunity']) {
    assert.ok(Array.isArray(catalog.suggestedHandoffContracts[contract]), contract);
  }
  for (const action of ['Merge branch', 'Publish/deploy','Execute financial or operational actions']) {
    assert.ok(catalog.forbiddenActionsWithoutNewApproval.includes(action));
  }
  assert.ok(catalog.crossServiceRules.some(x => x.includes('لا تنقل إلى مركز معلومات عام')));
});
