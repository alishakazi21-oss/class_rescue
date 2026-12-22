import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleState } from '../src/data/sampleData.js';
import { parseDisruptionMessage } from '../src/engine/nluParser.js';
import { applyDisruption } from '../src/engine/solver.js';
import { validateTimetable } from '../src/engine/clashChecker.js';

test('Requirement 1 & 2: "Patil sir is on leave after 11" fixes 11-12 SY-B DSA without affecting 10-11 SY-A DSA', async () => {
  const state = createSampleState();
  const parsed = await parseDisruptionMessage('Patil sir is on leave after 11', state);

  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.resourceType, 'faculty');
  assert.equal(parsed.resourceName, 'Patil');
  assert.deepEqual(parsed.unavailablePeriods, ['11-12', '12-1']);

  const { state: nextState, report } = applyDisruption(state, parsed, 'Patil sir is on leave after 11');
  assert.equal(report.affectedCount, 1);
  assert.equal(report.changes.length, 1);
  assert.equal(report.changes[0].className, 'SY-B');
  assert.equal(report.changes[0].oldPeriod, '11-12');
  assert.ok(['Joshi', 'Deshmukh'].includes(report.changes[0].newFaculty));
  assert.equal(report.validation.valid, true);

  // 10-11 SY-A DSA must remain untouched
  const sya = nextState.timetable.find((e) => e.id === 'cls-1');
  assert.equal(sya.faculty, 'Patil');
  assert.equal(sya.status, 'original');
  assert.ok(report.studentNotice.includes('SY-B'));
});

test('Requirement 1: Phrasing variant "Patil sir won\'t be there post 11" parses identically', async () => {
  const state = createSampleState();
  const parsed = await parseDisruptionMessage("Patil sir won't be there post 11", state);
  assert.equal(parsed.status, 'ok');
  assert.equal(parsed.resourceName, 'Patil');
  assert.deepEqual(parsed.unavailablePeriods, ['11-12', '12-1']);
});

test('Requirement 1: Unclear messages ask for clarification instead of guessing', async () => {
  const state = createSampleState();

  const noTime = await parseDisruptionMessage('Patil sir is on leave', state);
  assert.equal(noTime.status, 'clarify');
  assert.ok(noTime.question.length > 0);

  const noResource = await parseDisruptionMessage('Someone is absent after 11', state);
  assert.equal(noResource.status, 'clarify');
  assert.ok(noResource.question.length > 0);
});

test('Requirement 2, 3 & 4: Second disruption "Lab 2 PCs are down today" preserves earlier fix and respects lab constraint', async () => {
  let state = createSampleState();

  // First disruption
  const p1 = await parseDisruptionMessage('Patil sir is on leave after 11', state);
  const r1 = applyDisruption(state, p1, 'Patil sir is on leave after 11');
  state = r1.state;

  // Second disruption
  const p2 = await parseDisruptionMessage('Lab 2 PCs are down today', state);
  assert.equal(p2.status, 'ok');
  assert.equal(p2.resourceType, 'room');
  assert.equal(p2.resourceName, 'Lab 2');
  assert.deepEqual(p2.unavailablePeriods, ['10-11', '11-12', '12-1']);

  const r2 = applyDisruption(state, p2, 'Lab 2 PCs are down today');
  state = r2.state;

  assert.equal(r2.report.changes.length, 1);
  const labChange = r2.report.changes[0];
  assert.equal(labChange.className, 'SY-A');
  assert.equal(labChange.subject, 'DBMS Lab');
  // Must NOT be placed in Room 303 (ordinary classroom); must be moved to Lab 1 at 12-1
  assert.equal(labChange.newRoom, 'Lab 1');
  assert.equal(labChange.newPeriod, '12-1');
  assert.equal(labChange.newFaculty, 'Kulkarni');
  assert.equal(r2.report.validation.valid, true);

  // Earlier fix for SY-B DSA must still be valid
  const sybDsa = state.timetable.find((e) => e.id === 'cls-3');
  assert.equal(sybDsa.status, 'updated');
  assert.ok(['Joshi', 'Deshmukh'].includes(sybDsa.faculty));
});

test('Requirement 6: Admits when there is no solution and names the unresolvable class', async () => {
  let state = createSampleState();

  // Disable Lab 1 first, then Lab 2
  const p1 = await parseDisruptionMessage('Lab 1 PCs are down today', state);
  state = applyDisruption(state, p1, 'Lab 1 PCs are down today').state;

  const p2 = await parseDisruptionMessage('Lab 2 PCs are down today', state);
  const r2 = applyDisruption(state, p2, 'Lab 2 PCs are down today');

  assert.equal(r2.report.changes.length, 0);
  assert.equal(r2.report.unresolvable.length, 1);
  assert.equal(r2.report.unresolvable[0].className, 'SY-A');
  assert.equal(r2.report.unresolvable[0].subject, 'DBMS Lab');
  assert.ok(r2.report.unresolvable[0].reason.includes('No solution'));
  assert.equal(validateTimetable(r2.state.timetable, r2.state).valid, true);
});
