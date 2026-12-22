/**
 * Deterministic Clash & Constraint Checker.
 * Never relies on AI — programmatically verifies every timetable candidate.
 */

export function validateTimetable(timetable, state) {
  const clashes = [];
  const activeEntries = timetable.filter((e) => e.status !== 'unresolvable');

  // 1. Check Teacher, Class, and Room clashes within each period
  const byPeriod = new Map();
  for (const entry of activeEntries) {
    if (!byPeriod.has(entry.period)) byPeriod.set(entry.period, []);
    byPeriod.get(entry.period).push(entry);
  }

  for (const [period, entries] of byPeriod.entries()) {
    const teacherSeen = new Map();
    const classSeen = new Map();
    const roomSeen = new Map();

    for (const entry of entries) {
      // Teacher clash
      if (teacherSeen.has(entry.faculty)) {
        clashes.push({
          type: 'teacher_clash',
          period,
          resource: entry.faculty,
          entries: [teacherSeen.get(entry.faculty).id, entry.id],
          message: `Faculty ${entry.faculty} has two classes at ${period}.`,
        });
      } else {
        teacherSeen.set(entry.faculty, entry);
      }

      // Class clash
      if (classSeen.has(entry.className)) {
        clashes.push({
          type: 'class_clash',
          period,
          resource: entry.className,
          entries: [classSeen.get(entry.className).id, entry.id],
          message: `Class ${entry.className} has two lectures at ${period}.`,
        });
      } else {
        classSeen.set(entry.className, entry);
      }

      // Room clash
      if (roomSeen.has(entry.room)) {
        clashes.push({
          type: 'room_clash',
          period,
          resource: entry.room,
          entries: [roomSeen.get(entry.room).id, entry.id],
          message: `Room ${entry.room} has two classes at ${period}.`,
        });
      } else {
        roomSeen.set(entry.room, entry);
      }

      // Lab requirement check
      const roomInfo = state.rooms[entry.room];
      if (entry.isLab && (!roomInfo || roomInfo.roomKind !== 'lab')) {
        clashes.push({
          type: 'lab_room_mismatch',
          period,
          resource: entry.room,
          entries: [entry.id],
          message: `${entry.className} ${entry.subject} is a lab session and cannot be placed in classroom ${entry.room}.`,
        });
      }

      // Faculty unavailability check
      const facultyInfo = state.faculty[entry.faculty];
      if (facultyInfo && facultyInfo.unavailablePeriods.includes(period)) {
        clashes.push({
          type: 'faculty_unavailable',
          period,
          resource: entry.faculty,
          entries: [entry.id],
          message: `Faculty ${entry.faculty} is unavailable at ${period}.`,
        });
      }

      // Room unavailability check
      if (roomInfo && roomInfo.unavailablePeriods.includes(period)) {
        clashes.push({
          type: 'room_unavailable',
          period,
          resource: entry.room,
          entries: [entry.id],
          message: `Room ${entry.room} is unavailable at ${period}.`,
        });
      }
    }
  }

  return {
    valid: clashes.length === 0,
    clashes,
  };
}
