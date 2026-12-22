import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleState } from '../src/data/sampleData.js';
import { parseDisruptionMessage } from '../src/engine/nluParser.js';
import { applyDisruption } from '../src/engine/solver.js';
import { analyzeRippleEffect } from '../src/engine/rippleAnalyzer.js';
import { calculateAllFacultyWorkloads } from '../src/engine/workload.js';

test('Faculty Burnout Prevention: prefers balanced Deshmukh over Joshi (who would get consecutive lectures)', async () => {
  const state = createSampleState();
  const parsed = await parseDisruptionMessage('Patil sir is on leave after 11', state);
  const { report } = applyDisruption(state, parsed, 'Patil sir is on leave after 11');

  assert.equal(report.changes.length, 1);
  assert.equal(report.changes[0].newFaculty, 'Deshmukh');
  assert.equal(report.candidateComparisons.length, 1);

  const comp = report.candidateComparisons[0];
  assert.equal(comp.selectedFaculty, 'Deshmukh');
  assert.equal(comp.candidates.length, 2);
  assert.equal(comp.candidates[0].name, 'Deshmukh');
  assert.equal(comp.candidates[0].projectedCategory, 'Balanced');
  assert.equal(comp.candidates[1].name, 'Joshi');
  assert.equal(comp.candidates[1].consecutiveAfter, 2);
});

test('Faculty Burnout Prevention: soft constraint still uses high-workload faculty when they are the only feasible option', async () => {
  let state = createSampleState();
  // First make Deshmukh unavailable
  const p0 = await parseDisruptionMessage('Deshmukh is on leave today', state);
  state = applyDisruption(state, p0, 'Deshmukh is on leave today').state;

  // Now Patil is on leave after 11 -> only Joshi is free at 11-12
  const p1 = await parseDisruptionMessage('Patil sir is on leave after 11', state);
  const { report } = applyDisruption(state, p1, 'Patil sir is on leave after 11');

  assert.equal(report.changes.length, 1);
  assert.equal(report.changes[0].newFaculty, 'Joshi');
  assert.equal(report.validation.valid, true);
});

test('Faculty Wellness Dashboard: computes accurate workload summary and categories', () => {
  const state = createSampleState();
  const wellness = calculateAllFacultyWorkloads(state);

  assert.equal(wellness.summary.totalFaculty, 4);
  const patil = wellness.faculty.find((f) => f.name === 'Patil');
  const deshmukh = wellness.faculty.find((f) => f.name === 'Deshmukh');

  assert.equal(patil.assignedLectures, 2);
  assert.equal(patil.consecutiveLectures, 2);
  assert.equal(patil.category, 'Moderate Workload');

  assert.equal(deshmukh.assignedLectures, 0);
  assert.equal(deshmukh.category, 'Balanced');
});

test('Ripple Effect Analyzer: computes non-mutating pre-apply direct/secondary impact, tree & severity score', async () => {
  const state = createSampleState();
  const originalSnapshot = JSON.stringify(state);

  const parsed = await parseDisruptionMessage('Lab 2 PCs are down today', state);
  const analysis = analyzeRippleEffect(state, parsed, 'Lab 2 PCs are down today');

  // Must not mutate live state
  assert.equal(JSON.stringify(state), originalSnapshot);

  assert.equal(analysis.directImpact.totalAffectedClasses, 1);
  assert.deepEqual(analysis.directImpact.affectedRooms, ['Lab 2']);
  assert.ok(analysis.severity.score > 0);
  assert.ok(analysis.severity.formulaBreakdown.length >= 2);

  // 6-stage impact tree with Red/Orange/Green/Blue-Purple statuses
  assert.equal(analysis.impactTree.length, 6);
  assert.equal(analysis.impactTree[0].status, 'direct');
  assert.equal(analysis.impactTree[3].status, 'secondary');
  assert.equal(analysis.impactTree[5].status, 'recovery');
  assert.equal(analysis.proposedRecovery.changes[0].newRoom, 'Lab 1');
  assert.equal(analysis.proposedRecovery.changes[0].newPeriod, '12-1');
});
