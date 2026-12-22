import { parsePeriodRange } from './timeUtils.js';

/**
 * Classify numeric workload score (0–100) into burnout-prevention categories.
 */
export function classifyWorkload(score) {
  if (score >= 85) return 'Overloaded';
  if (score >= 65) return 'High Workload';
  if (score >= 40) return 'Moderate Workload';
  return 'Balanced';
}

/**
 * Check if a faculty member is compatible with a subject.
 */
export function isSubjectCompatible(facultyObj, subject) {
  if (!facultyObj || !Array.isArray(facultyObj.subjects) || facultyObj.subjects.length === 0) {
    return true;
  }
  const target = subject.toLowerCase();
  return facultyObj.subjects.some((s) => {
    const sub = s.toLowerCase();
    return sub === target || target.includes(sub) || sub.includes(target);
  });
}

/**
 * Calculate detailed workload metrics for a single faculty member.
 */
export function calculateFacultyWorkload(facultyName, state, timetableOverride = null) {
  const timetable = timetableOverride || state.timetable;
  const fac = state.faculty[facultyName];
  const periods = state.periods || ['10-11', '11-12', '12-1'];
  const totalSlots = Math.max(1, periods.length);

  const activeEntries = timetable.filter(
    (e) => e.status !== 'unresolvable' && e.faculty === facultyName
  );

  const assignedLectures = activeEntries.length;

  let totalTeachingHours = 0;
  for (const e of activeEntries) {
    const pr = parsePeriodRange(e.period);
    totalTeachingHours += pr ? pr.end24 - pr.start24 : 1;
  }

  // Calculate maximum consecutive lectures streak across ordered periods
  const activePeriodSet = new Set(activeEntries.map((e) => e.period));
  let maxStreak = 0;
  let currentStreak = 0;
  for (const p of periods) {
    if (activePeriodSet.has(p)) {
      currentStreak += 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else {
      currentStreak = 0;
    }
  }
  // Consecutive lectures means 2+ back-to-back lectures
  const consecutiveLectures = maxStreak >= 2 ? maxStreak : 0;

  // Additional lectures assigned via timetable adjustments
  const additionalLectures = activeEntries.filter(
    (e) => e.status === 'updated' && e.original && e.original.faculty !== facultyName
  ).length;

  // Remaining available free periods
  const freePeriodsList = fac ? fac.freePeriods : [];
  const unavailableSet = new Set(fac ? fac.unavailablePeriods : []);
  const remainingFreePeriods = freePeriodsList.filter(
    (p) => !unavailableSet.has(p) && !activePeriodSet.has(p)
  ).length;

  // Transparent Workload Score formula (0 - 100)
  const baseLoad = (totalTeachingHours / totalSlots) * 65;
  const consecutivePenalty = consecutiveLectures >= 2 ? (consecutiveLectures - 1) * 15 : 0;
  const adjustmentPenalty = additionalLectures * 10;
  const workloadScore = Math.min(100, Math.round(baseLoad + consecutivePenalty + adjustmentPenalty));
  const category = classifyWorkload(workloadScore);

  const isUnavailableAllDay =
    fac && periods.every((p) => fac.unavailablePeriods.includes(p));

  return {
    name: facultyName,
    subjects: fac?.subjects || [],
    assignedLectures,
    totalTeachingHours,
    consecutiveLectures,
    additionalLectures,
    remainingFreePeriods,
    workloadScore,
    category,
    isUnavailable: Boolean(isUnavailableAllDay),
    unavailablePeriods: fac ? fac.unavailablePeriods : [],
  };
}

/**
 * Compute wellness dashboard metrics for all faculty members.
 */
export function calculateAllFacultyWorkloads(state) {
  const facultyList = Object.keys(state.faculty).map((name) =>
    calculateFacultyWorkload(name, state)
  );

  const summary = {
    totalFaculty: facultyList.length,
    availableFaculty: facultyList.filter((f) => !f.isUnavailable && f.remainingFreePeriods > 0).length,
    balancedCount: facultyList.filter((f) => f.category === 'Balanced').length,
    moderateCount: facultyList.filter((f) => f.category === 'Moderate Workload').length,
    highWorkloadCount: facultyList.filter((f) => f.category === 'High Workload').length,
    overloadedCount: facultyList.filter((f) => f.category === 'Overloaded').length,
    consecutiveFacultyCount: facultyList.filter((f) => f.consecutiveLectures >= 2).length,
  };

  return {
    summary,
    faculty: facultyList,
  };
}

/**
 * Rank feasible replacement faculty candidates using soft burnout-prevention optimization.
 * Hard constraints (availability, zero clashes) are already satisfied by candidateNames.
 * Priority:
 *  1. Subject compatibility
 *  2. Avoid consecutive lectures (>= 2)
 *  3. Lower projected workload score
 *  4. More remaining free periods
 */
export function rankReplacementCandidates(candidateNames, entry, targetPeriod, timetable, state) {
  const scored = candidateNames.map((candName) => {
    const facObj = state.faculty[candName];
    const compatible = isSubjectCompatible(facObj, entry.subject);
    const before = calculateFacultyWorkload(candName, state, timetable);

    // Simulate assigning this lecture to candName at targetPeriod
    const simulatedTimetable = JSON.parse(JSON.stringify(timetable));
    const target = simulatedTimetable.find((e) => e.id === entry.id);
    if (target) {
      target.period = targetPeriod;
      target.faculty = candName;
      target.status = 'updated';
    }
    const after = calculateFacultyWorkload(candName, state, simulatedTimetable);

    return {
      name: candName,
      availability: 'Available',
      subjectCompatible: compatible,
      subjects: facObj?.subjects || [],
      currentWorkloadScore: before.workloadScore,
      currentCategory: before.category,
      projectedWorkloadScore: after.workloadScore,
      projectedCategory: after.category,
      consecutiveAfter: after.consecutiveLectures,
      assignedLecturesBefore: before.assignedLectures,
      assignedLecturesAfter: after.assignedLectures,
      remainingFreePeriodsAfter: after.remainingFreePeriods,
      willCauseConsecutive: after.consecutiveLectures > before.consecutiveLectures,
    };
  });

  scored.sort((a, b) => {
    // 1. Subject compatibility first
    if (a.subjectCompatible !== b.subjectCompatible) {
      return a.subjectCompatible ? -1 : 1;
    }
    // 2. Lower projected workload score
    if (a.projectedWorkloadScore !== b.projectedWorkloadScore) {
      return a.projectedWorkloadScore - b.projectedWorkloadScore;
    }
    // 3. Fewer consecutive lectures
    if (a.consecutiveAfter !== b.consecutiveAfter) {
      return a.consecutiveAfter - b.consecutiveAfter;
    }
    // 4. More remaining free periods
    return b.remainingFreePeriodsAfter - a.remainingFreePeriodsAfter;
  });

  return scored.map((c, idx) => ({
    ...c,
    rank: idx + 1,
    selected: idx === 0,
    selectionReason:
      idx === 0
        ? `Best balanced choice (${c.projectedCategory}, ${c.projectedWorkloadScore}% projected load${c.consecutiveAfter === 0 ? ', no consecutive lectures' : `, ${c.consecutiveAfter} consecutive lectures`}).`
        : `Higher projected load (${c.projectedCategory}, ${c.projectedWorkloadScore}%${c.consecutiveAfter >= 2 ? `, creates ${c.consecutiveAfter} consecutive lectures` : ''}).`,
  }));
}
