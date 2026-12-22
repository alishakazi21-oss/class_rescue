import { validateTimetable } from './clashChecker.js';
import { calculateAllFacultyWorkloads, rankReplacementCandidates } from './workload.js';

/**
 * Check if a faculty member is free at a given period in the candidate timetable.
 */
function isFacultyFree(facultyName, period, timetable, state) {
  const fac = state.faculty[facultyName];
  if (!fac) return false;
  if (fac.unavailablePeriods.includes(period)) return false;
  if (!fac.freePeriods.includes(period)) return false;
  const busy = timetable.some(
    (e) => e.status !== 'unresolvable' && e.period === period && e.faculty === facultyName
  );
  return !busy;
}

/**
 * Check if a room is free and suitable at a given period in the candidate timetable.
 */
function isRoomFree(roomName, period, isLab, timetable, state) {
  const room = state.rooms[roomName];
  if (!room) return false;
  if (isLab && room.roomKind !== 'lab') return false;
  if (room.unavailablePeriods.includes(period)) return false;
  if (!room.freePeriods.includes(period)) return false;
  const busy = timetable.some(
    (e) => e.status !== 'unresolvable' && e.period === period && e.room === roomName
  );
  return !busy;
}

/**
 * Check if a student class (e.g. SY-A) is free at a given period.
 */
function isClassFree(className, period, timetable, excludeEntryId = null) {
  return !timetable.some(
    (e) =>
      e.id !== excludeEntryId &&
      e.status !== 'unresolvable' &&
      e.period === period &&
      e.className === className
  );
}

/**
 * Build a short WhatsApp/group-ready student notice.
 */
function buildStudentNotice(changes, unresolvable) {
  const lines = [];
  for (const c of changes) {
    if (c.type === 'faculty_swap') {
      lines.push(
        `📢 ${c.className} (${c.period}): ${c.subject} will now be taken by Prof. ${c.newFaculty} in Room ${c.newRoom} (replacing Prof. ${c.oldFaculty}).`
      );
    } else if (c.type === 'room_swap') {
      lines.push(
        `📢 ${c.className} (${c.period}): ${c.subject} with Prof. ${c.newFaculty} has been shifted from ${c.oldRoom} to ${c.newRoom}.`
      );
    } else if (c.type === 'rescheduled') {
      lines.push(
        `📢 ${c.className}: ${c.subject} (${c.oldPeriod}, ${c.oldRoom}) is rescheduled to ${c.newPeriod} in ${c.newRoom} with Prof. ${c.newFaculty}.`
      );
    }
  }
  for (const u of unresolvable) {
    lines.push(
      `⚠️ ${u.className} (${u.period}): ${u.subject} is temporarily suspended — no free ${u.isLab ? 'lab' : 'faculty/room'} available.`
    );
  }
  return lines.join('\n');
}

/**
 * Apply a parsed disruption to the current state, returning updated state and full report.
 */
export function applyDisruption(currentState, parsed, rawMessage) {
  // Deep clone state so we never mutate on failed/partial runs
  const nextState = JSON.parse(JSON.stringify(currentState));
  const { resourceType, resourceName, unavailablePeriods, reason } = parsed;

  // 1. Mark resource unavailable for the specified periods
  if (resourceType === 'faculty' && nextState.faculty[resourceName]) {
    const set = new Set([
      ...nextState.faculty[resourceName].unavailablePeriods,
      ...unavailablePeriods,
    ]);
    nextState.faculty[resourceName].unavailablePeriods = [...set];
  } else if (resourceType === 'room' && nextState.rooms[resourceName]) {
    const set = new Set([
      ...nextState.rooms[resourceName].unavailablePeriods,
      ...unavailablePeriods,
    ]);
    nextState.rooms[resourceName].unavailablePeriods = [...set];
  }

  // 2. Identify all affected classes (including any earlier fixes that are now invalidated)
  const affectedEntries = nextState.timetable.filter((entry) => {
    if (entry.status === 'unresolvable') return false;
    if (!unavailablePeriods.includes(entry.period)) return false;
    if (resourceType === 'faculty' && entry.faculty === resourceName) return true;
    if (resourceType === 'room' && entry.room === resourceName) return true;
    return false;
  });

  const changes = [];
  const unresolvable = [];
  const repairedEarlierFixes = [];
  const candidateComparisons = [];

  for (const entry of affectedEntries) {
    const wasEarlierFix = entry.status === 'updated';
    const oldPeriod = entry.period;
    const oldFaculty = entry.faculty;
    const oldRoom = entry.room;

    if (wasEarlierFix) {
      repairedEarlierFixes.push(
        `Earlier fix for ${entry.className} ${entry.subject} (${oldPeriod}) using ${resourceName} is no longer valid and is being repaired.`
      );
    }

    let fixed = false;

    // Strategy A1: In-slot faculty replacement (ranked by Burnout Prevention & subject compatibility)
    if (resourceType === 'faculty') {
      const rawCandidates = Object.keys(nextState.faculty).filter((f) =>
        isFacultyFree(f, oldPeriod, nextState.timetable, nextState)
      );
      const rankedCandidates = rankReplacementCandidates(
        rawCandidates,
        entry,
        oldPeriod,
        nextState.timetable,
        nextState
      );

      for (const cand of rankedCandidates) {
        const candFaculty = cand.name;
        const snapshot = JSON.parse(JSON.stringify(nextState.timetable));
        const target = snapshot.find((e) => e.id === entry.id);
        target.faculty = candFaculty;
        target.status = 'updated';
        target.fixReason = `${candFaculty} is free during ${oldPeriod} (${cand.projectedCategory}, ${cand.projectedWorkloadScore}% workload${cand.consecutiveAfter === 0 ? ', no consecutive lectures' : ''}) and Room ${oldRoom} remains available.`;

        const check = validateTimetable(snapshot, nextState);
        if (check.valid) {
          nextState.timetable = snapshot;
          if (rankedCandidates.length > 0) {
            candidateComparisons.push({
              entryId: entry.id,
              className: entry.className,
              subject: entry.subject,
              period: oldPeriod,
              selectedFaculty: candFaculty,
              candidates: rankedCandidates,
            });
          }
          changes.push({
            entryId: entry.id,
            type: 'faculty_swap',
            className: entry.className,
            subject: entry.subject,
            isLab: entry.isLab,
            oldPeriod,
            newPeriod: oldPeriod,
            oldFaculty,
            newFaculty: candFaculty,
            oldRoom,
            newRoom: oldRoom,
            reason: target.fixReason,
            repairedEarlierFix: wasEarlierFix,
          });
          fixed = true;
          break;
        }
      }
    }

    // Strategy A2: In-slot room replacement (if room is unavailable)
    if (!fixed && resourceType === 'room') {
      const candidateRooms = Object.keys(nextState.rooms).filter((r) =>
        isRoomFree(r, oldPeriod, entry.isLab, nextState.timetable, nextState)
      );

      for (const candRoom of candidateRooms) {
        const snapshot = JSON.parse(JSON.stringify(nextState.timetable));
        const target = snapshot.find((e) => e.id === entry.id);
        target.room = candRoom;
        target.status = 'updated';
        target.fixReason = `${candRoom} is a free ${nextState.rooms[candRoom].roomKind} during ${oldPeriod} and ${oldFaculty} is available.`;

        const check = validateTimetable(snapshot, nextState);
        if (check.valid) {
          nextState.timetable = snapshot;
          changes.push({
            entryId: entry.id,
            type: 'room_swap',
            className: entry.className,
            subject: entry.subject,
            isLab: entry.isLab,
            oldPeriod,
            newPeriod: oldPeriod,
            oldFaculty,
            newFaculty: oldFaculty,
            oldRoom,
            newRoom: candRoom,
            reason: target.fixReason,
            repairedEarlierFix: wasEarlierFix,
          });
          fixed = true;
          break;
        }
      }
    }

    // Strategy B: Reschedule to another free period where class, faculty, and suitable room are all free
    if (!fixed) {
      for (const candPeriod of nextState.periods) {
        if (candPeriod === oldPeriod) continue;
        if (!isClassFree(entry.className, candPeriod, nextState.timetable, entry.id)) continue;

        // Candidate faculty at candPeriod (prefer original faculty if free at candPeriod, else rank by workload)
        const facultyCandidates = [];
        if (isFacultyFree(oldFaculty, candPeriod, nextState.timetable, nextState)) {
          facultyCandidates.push(oldFaculty);
        }
        const otherFreeFaculties = Object.keys(nextState.faculty).filter(
          (f) => f !== oldFaculty && isFacultyFree(f, candPeriod, nextState.timetable, nextState)
        );
        const rankedOther = rankReplacementCandidates(
          otherFreeFaculties,
          entry,
          candPeriod,
          nextState.timetable,
          nextState
        );
        for (const c of rankedOther) {
          facultyCandidates.push(c.name);
        }

        // Candidate room at candPeriod (prefer original room if free & suitable at candPeriod)
        const roomCandidates = [];
        if (isRoomFree(oldRoom, candPeriod, entry.isLab, nextState.timetable, nextState)) {
          roomCandidates.push(oldRoom);
        }
        for (const r of Object.keys(nextState.rooms)) {
          if (r !== oldRoom && isRoomFree(r, candPeriod, entry.isLab, nextState.timetable, nextState)) {
            roomCandidates.push(r);
          }
        }

        for (const candFaculty of facultyCandidates) {
          for (const candRoom of roomCandidates) {
            const snapshot = JSON.parse(JSON.stringify(nextState.timetable));
            const target = snapshot.find((e) => e.id === entry.id);
            target.period = candPeriod;
            target.faculty = candFaculty;
            target.room = candRoom;
            target.status = 'updated';
            target.fixReason = `No ${entry.isLab ? 'lab' : 'replacement'} was free at ${oldPeriod}, so rescheduled to ${candPeriod} in ${candRoom} with ${candFaculty} (class ${entry.className}, ${candFaculty}, and ${candRoom} are all free at ${candPeriod}).`;

            const check = validateTimetable(snapshot, nextState);
            if (check.valid) {
              nextState.timetable = snapshot;
              changes.push({
                entryId: entry.id,
                type: 'rescheduled',
                className: entry.className,
                subject: entry.subject,
                isLab: entry.isLab,
                oldPeriod,
                newPeriod: candPeriod,
                oldFaculty,
                newFaculty: candFaculty,
                oldRoom,
                newRoom: candRoom,
                reason: target.fixReason,
                repairedEarlierFix: wasEarlierFix,
              });
              fixed = true;
              break;
            }
          }
          if (fixed) break;
        }
        if (fixed) break;
      }
    }

    // Strategy C: Admit when there is no solution (never invent a teacher or room)
    if (!fixed) {
      const target = nextState.timetable.find((e) => e.id === entry.id);
      target.status = 'unresolvable';
      target.fixReason = `No solution: no free ${entry.isLab ? 'lab' : 'faculty or room'} is available for ${entry.className} ${entry.subject} at ${oldPeriod} or any other period without creating a clash.`;

      unresolvable.push({
        entryId: entry.id,
        className: entry.className,
        subject: entry.subject,
        isLab: entry.isLab,
        period: oldPeriod,
        faculty: oldFaculty,
        room: oldRoom,
        reason: target.fixReason,
      });
    }
  }

  // Final programmatic clash check on the entire resulting timetable
  const finalValidation = validateTimetable(nextState.timetable, nextState);

  const studentNotice =
    affectedEntries.length === 0
      ? `No scheduled classes were affected by ${resourceName} being unavailable during ${unavailablePeriods.join(', ')}.`
      : buildStudentNotice(changes, unresolvable);

  const disruptionRecord = {
    id: `dis-${nextState.disruptions.length + 1}`,
    timestamp: new Date().toISOString(),
    rawMessage,
    parsed,
    affectedCount: affectedEntries.length,
    changes,
    unresolvable,
    repairedEarlierFixes,
    candidateComparisons,
    wellness: calculateAllFacultyWorkloads(nextState),
    studentNotice,
    validation: finalValidation,
  };

  nextState.disruptions.push(disruptionRecord);

  return {
    state: nextState,
    report: disruptionRecord,
  };
}
