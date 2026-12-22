import { applyDisruption } from './solver.js';
import { isSubjectCompatible, calculateFacultyWorkload } from './workload.js';

/**
 * Analyze the direct and indirect (ripple) consequences of a disruption
 * BEFORE applying any recovery plan to the live timetable.
 */
export function analyzeRippleEffect(currentState, parsed, rawMessage) {
  const { resourceType, resourceName, unavailablePeriods, reason } = parsed;

  // 1. Direct Impact: identify directly affected classes, faculty, rooms
  const affectedEntries = currentState.timetable.filter((entry) => {
    if (entry.status === 'unresolvable') return false;
    if (!unavailablePeriods.includes(entry.period)) return false;
    if (resourceType === 'faculty' && entry.faculty === resourceName) return true;
    if (resourceType === 'room' && entry.room === resourceName) return true;
    return false;
  });

  const affectedClasses = affectedEntries.map((e) => ({
    id: e.id,
    className: e.className,
    subject: e.subject,
    period: e.period,
    faculty: e.faculty,
    room: e.room,
    isLab: e.isLab,
  }));

  const affectedFaculty = [...new Set(affectedEntries.map((e) => e.faculty))];
  const affectedRooms = [...new Set(affectedEntries.map((e) => e.room))];

  const directConsequences =
    affectedEntries.length === 0
      ? [
          `${resourceName} is unavailable during ${unavailablePeriods.join(', ')}, but has 0 scheduled classes in those periods.`,
        ]
      : [
          `${resourceName} (${resourceType}) is unavailable during ${unavailablePeriods.join(', ')} (${reason}).`,
          ...affectedEntries.map(
            (e) =>
              `${e.className} ${e.subject} at ${e.period} in ${e.room} (Prof. ${e.faculty}) loses its assigned ${resourceType}.`
          ),
        ];

  // 2. Simulate recovery without mutating currentState
  const { state: simulatedState, report: simulatedReport } = applyDisruption(
    currentState,
    parsed,
    rawMessage
  );

  // 3. Secondary Impact: replacement availability, subject compatibility, rooms/labs, conflicts
  const availableFacultyChecks = [];
  const roomAndLabChecks = [];
  const potentialConflicts = [];
  const secondaryConsequences = [];

  for (const entry of affectedEntries) {
    if (resourceType === 'faculty') {
      const freeFacs = Object.values(currentState.faculty).filter(
        (f) =>
          f.name !== resourceName &&
          !f.unavailablePeriods.includes(entry.period) &&
          f.freePeriods.includes(entry.period) &&
          !currentState.timetable.some(
            (t) => t.status !== 'unresolvable' && t.period === entry.period && t.faculty === f.name
          )
      );

      availableFacultyChecks.push({
        entryId: entry.id,
        className: entry.className,
        subject: entry.subject,
        period: entry.period,
        candidates: freeFacs.map((f) => ({
          name: f.name,
          subjectCompatible: isSubjectCompatible(f, entry.subject),
          workload: calculateFacultyWorkload(f.name, currentState),
        })),
      });

      if (freeFacs.length === 0) {
        potentialConflicts.push(
          `No free replacement faculty available at ${entry.period} for ${entry.className} ${entry.subject}.`
        );
      } else {
        secondaryConsequences.push(
          `Replacement faculty required for ${entry.className} ${entry.subject} (${entry.period}): ${freeFacs.length} free candidate(s) found (${freeFacs.map((f) => f.name).join(', ')}).`
        );
      }
    }

    if (resourceType === 'room') {
      const freeRoomsSameSlot = Object.values(currentState.rooms).filter(
        (r) =>
          r.name !== resourceName &&
          (!entry.isLab || r.roomKind === 'lab') &&
          !r.unavailablePeriods.includes(entry.period) &&
          r.freePeriods.includes(entry.period) &&
          !currentState.timetable.some(
            (t) => t.status !== 'unresolvable' && t.period === entry.period && t.room === r.name
          )
      );

      roomAndLabChecks.push({
        entryId: entry.id,
        className: entry.className,
        subject: entry.subject,
        period: entry.period,
        isLab: entry.isLab,
        inSlotAvailable: freeRoomsSameSlot.map((r) => r.name),
      });

      if (freeRoomsSameSlot.length === 0) {
        const msg = entry.isLab
          ? `No free lab available at ${entry.period} for ${entry.className} ${entry.subject} (ordinary classrooms excluded by lab constraint).`
          : `No free classroom available at ${entry.period} for ${entry.className} ${entry.subject}.`;
        potentialConflicts.push(msg);
        secondaryConsequences.push(
          `${msg} Cross-slot rescheduling check triggered.`
        );
      } else {
        secondaryConsequences.push(
          `In-slot room replacement available at ${entry.period}: ${freeRoomsSameSlot.map((r) => r.name).join(', ')}.`
        );
      }
    }
  }

  // Check if any proposed change causes cross-slot reschedule or elevated faculty workload
  const hasReschedule = simulatedReport.changes.some((c) => c.type === 'rescheduled');
  if (hasReschedule) {
    for (const c of simulatedReport.changes.filter((ch) => ch.type === 'rescheduled')) {
      secondaryConsequences.push(
        `Time-slot shift required: ${c.className} ${c.subject} shifts from ${c.oldPeriod} to ${c.newPeriod} (${c.newRoom}, Prof. ${c.newFaculty}).`
      );
    }
  }

  let workloadStrain = false;
  for (const comp of simulatedReport.candidateComparisons || []) {
    const selected = comp.candidates.find((c) => c.selected);
    if (selected && (selected.projectedCategory === 'High Workload' || selected.projectedCategory === 'Overloaded')) {
      workloadStrain = true;
      potentialConflicts.push(
        `Assigning ${selected.name} increases their load to ${selected.projectedWorkloadScore}% (${selected.projectedCategory}).`
      );
    }
    const strainedRejected = comp.candidates.filter((c) => !c.selected && c.willCauseConsecutive);
    if (strainedRejected.length > 0) {
      secondaryConsequences.push(
        `Burnout prevention avoided consecutive-lecture strain on ${strainedRejected.map((s) => s.name).join(', ')}.`
      );
    }
  }

  if (simulatedReport.unresolvable.length > 0) {
    for (const u of simulatedReport.unresolvable) {
      potentialConflicts.push(
        `Unresolvable conflict: ${u.className} ${u.subject} (${u.period}) has no clash-free recovery option.`
      );
    }
  }

  // 4. Transparent Impact Severity Score (0 - 100)
  const totalScheduled = Math.max(1, currentState.timetable.length);
  const formulaBreakdown = [];

  const affectedPoints = Math.round((affectedEntries.length / totalScheduled) * 45);
  formulaBreakdown.push({
    factor: 'Affected Classes Ratio',
    points: affectedPoints,
    detail: `${affectedEntries.length} of ${totalScheduled} scheduled classes affected`,
  });

  const labPoints = affectedEntries.some((e) => e.isLab) ? 20 : 0;
  if (labPoints > 0) {
    formulaBreakdown.push({
      factor: 'Lab Infrastructure Constraint',
      points: labPoints,
      detail: 'Lab session requires specialized lab room',
    });
  }

  const reschedulePoints = hasReschedule ? 15 : 0;
  if (reschedulePoints > 0) {
    formulaBreakdown.push({
      factor: 'Cross-Slot Rescheduling',
      points: reschedulePoints,
      detail: 'Class must move to a different time period',
    });
  }

  const unresolvablePoints = simulatedReport.unresolvable.length * 25;
  if (unresolvablePoints > 0) {
    formulaBreakdown.push({
      factor: 'Unresolvable Class Penalty',
      points: unresolvablePoints,
      detail: `${simulatedReport.unresolvable.length} class(es) cannot be recovered`,
    });
  }

  const strainPoints = workloadStrain ? 10 : 0;
  if (strainPoints > 0) {
    formulaBreakdown.push({
      factor: 'Faculty Workload Strain',
      points: strainPoints,
      detail: 'Selected replacement reaches High/Overloaded tier',
    });
  }

  const severityScore = Math.min(
    100,
    affectedPoints + labPoints + reschedulePoints + unresolvablePoints + strainPoints
  );
  const severityLevel =
    severityScore === 0
      ? 'None'
      : severityScore < 35
        ? 'Low'
        : severityScore < 65
          ? 'Medium'
          : 'High';

  const explanation =
    affectedEntries.length === 0
      ? `Zero classes are affected because ${resourceName} has no scheduled lectures during ${unavailablePeriods.join(', ')}.`
      : `${affectedEntries.length} class(es) directly impacted (${affectedClasses.map((c) => `${c.className} ${c.subject}`).join(', ')}). ${
          simulatedReport.unresolvable.length === 0
            ? `All ${simulatedReport.changes.length} impacted class(es) can be recovered with zero clashes.`
            : `${simulatedReport.unresolvable.length} class(es) have no feasible recovery.`
        }`;

  // 5. 6-Stage Interactive Impact Tree (Red=direct, Orange=secondary, Green=none, Blue/Purple=recovery)
  const impactTree = [
    {
      id: 'disruption',
      title: 'Disruption Detected',
      status: 'direct',
      summary: `${resourceName} (${resourceType}) unavailable: ${unavailablePeriods.join(', ')}`,
      details: [reason],
    },
    {
      id: 'faculty',
      title: 'Affected Faculty',
      status: affectedFaculty.length > 0 ? 'direct' : 'none',
      summary:
        affectedFaculty.length > 0
          ? affectedFaculty.map((f) => `Prof. ${f}`).join(', ')
          : 'No faculty impacted',
      details:
        affectedFaculty.length > 0
          ? [`${affectedFaculty.length} faculty schedule(s) disrupted`]
          : ['All scheduled faculty remain unaffected'],
    },
    {
      id: 'classes',
      title: 'Affected Classes',
      status: affectedClasses.length > 0 ? 'direct' : 'none',
      summary:
        affectedClasses.length > 0
          ? affectedClasses.map((c) => `${c.className} · ${c.subject} (${c.period})`).join(', ')
          : '0 classes affected',
      details: affectedClasses.map((c) => `Room: ${c.room}${c.isLab ? ' (Lab)' : ''}`),
    },
    {
      id: 'dependencies',
      title: 'Resource Dependencies',
      status: secondaryConsequences.length > 0 ? 'secondary' : 'none',
      summary:
        secondaryConsequences.length > 0
          ? `${secondaryConsequences.length} dependency check(s) evaluated`
          : 'No replacement dependencies needed',
      details: secondaryConsequences,
    },
    {
      id: 'conflicts',
      title: 'Potential Conflicts',
      status: potentialConflicts.length > 0 ? 'secondary' : 'none',
      summary:
        potentialConflicts.length > 0
          ? `${potentialConflicts.length} potential conflict/strain detected`
          : 'No secondary conflicts detected',
      details:
        potentialConflicts.length > 0
          ? potentialConflicts
          : ['All candidate slots pass teacher, class, room, and lab checks'],
    },
    {
      id: 'recovery',
      title: 'Recovery Possibilities',
      status: simulatedReport.unresolvable.length > 0 ? 'direct' : 'recovery',
      summary:
        affectedEntries.length === 0
          ? 'No recovery action needed'
          : simulatedReport.unresolvable.length === 0
            ? `${simulatedReport.changes.length} clash-free recovery plan ready`
            : `${simulatedReport.unresolvable.length} class(es) unresolvable`,
      details: [
        ...simulatedReport.changes.map((c) => c.reason),
        ...simulatedReport.unresolvable.map((u) => u.reason),
      ],
    },
  ];

  return {
    rawMessage,
    parsed,
    directImpact: {
      resourceName,
      resourceType,
      unavailablePeriods,
      reason,
      totalAffectedClasses: affectedClasses.length,
      affectedClasses,
      affectedFaculty,
      affectedRooms,
      directConsequences,
    },
    secondaryImpact: {
      replacementRequiredCount: affectedEntries.length,
      availableFacultyChecks,
      roomAndLabChecks,
      potentialConflicts,
      secondaryConsequences,
    },
    severity: {
      score: severityScore,
      level: severityLevel,
      formulaBreakdown,
      explanation,
    },
    impactTree,
    proposedRecovery: {
      changes: simulatedReport.changes,
      unresolvable: simulatedReport.unresolvable,
      candidateComparisons: simulatedReport.candidateComparisons,
      wellnessAfter: simulatedReport.wellness,
      studentNotice: simulatedReport.studentNotice,
    },
  };
}
