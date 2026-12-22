import { expandRangeToPeriods, normalizePeriod } from '../engine/timeUtils.js';

/**
 * Sample data from the AIgnite 2026 Problem Statement (Page 3).
 */
export function createSampleState() {
  const periods = ['10-11', '11-12', '12-1'];

  const timetable = [
    {
      id: 'cls-1',
      period: '10-11',
      className: 'SY-A',
      subject: 'DSA',
      isLab: false,
      faculty: 'Patil',
      room: '301',
      status: 'original',
      original: { period: '10-11', faculty: 'Patil', room: '301' },
    },
    {
      id: 'cls-2',
      period: '11-12',
      className: 'SY-A',
      subject: 'DBMS Lab',
      isLab: true,
      faculty: 'Kulkarni',
      room: 'Lab 2',
      status: 'original',
      original: { period: '11-12', faculty: 'Kulkarni', room: 'Lab 2' },
    },
    {
      id: 'cls-3',
      period: '11-12',
      className: 'SY-B',
      subject: 'DSA',
      isLab: false,
      faculty: 'Patil',
      room: '302',
      status: 'original',
      original: { period: '11-12', faculty: 'Patil', room: '302' },
    },
    {
      id: 'cls-4',
      period: '12-1',
      className: 'SY-B',
      subject: 'Maths',
      isLab: false,
      faculty: 'Joshi',
      room: '302',
      status: 'original',
      original: { period: '12-1', faculty: 'Joshi', room: '302' },
    },
  ];

  // Free periods from the second table on Page 3 (with subject specializations)
  const freeResourcesRaw = [
    { name: 'Joshi', type: 'faculty', subjects: ['Maths', 'DSA'], freeRange: '10-12' },
    { name: 'Deshmukh', type: 'faculty', subjects: ['DSA', 'DBMS', 'DBMS Lab'], freeRange: '11-1' },
    { name: 'Kulkarni', type: 'faculty', subjects: ['DBMS Lab', 'DBMS'], freeRange: '12-1' },
    { name: '303', aliases: ['Room 303'], type: 'room', roomKind: 'classroom', freeRange: '10-1' },
    { name: 'Lab 1', type: 'room', roomKind: 'lab', freeRange: '12-1' },
  ];

  // Build complete resource registry (including resources currently scheduled in timetable)
  const facultyMap = new Map();
  const roomMap = new Map();

  for (const r of freeResourcesRaw) {
    const freePeriods = expandRangeToPeriods(r.freeRange, periods);
    if (r.type === 'faculty') {
      facultyMap.set(r.name, {
        name: r.name,
        subjects: r.subjects || [],
        freePeriods: new Set(freePeriods),
        unavailablePeriods: new Set(),
      });
    } else {
      roomMap.set(r.name, {
        name: r.name,
        aliases: r.aliases || [],
        roomKind: r.roomKind,
        freePeriods: new Set(freePeriods),
        unavailablePeriods: new Set(),
      });
    }
  }

  for (const entry of timetable) {
    if (!facultyMap.has(entry.faculty)) {
      facultyMap.set(entry.faculty, {
        name: entry.faculty,
        subjects: [entry.subject],
        freePeriods: new Set(),
        unavailablePeriods: new Set(),
      });
    } else {
      const fac = facultyMap.get(entry.faculty);
      if (!fac.subjects.includes(entry.subject)) fac.subjects.push(entry.subject);
    }
    if (!roomMap.has(entry.room)) {
      const inferredKind = /lab/i.test(entry.room) ? 'lab' : 'classroom';
      roomMap.set(entry.room, {
        name: entry.room,
        aliases: inferredKind === 'classroom' ? [`Room ${entry.room}`] : [],
        roomKind: inferredKind,
        freePeriods: new Set(),
        unavailablePeriods: new Set(),
      });
    }
  }

  return {
    periods: periods.map(normalizePeriod),
    timetable,
    faculty: Object.fromEntries(
      [...facultyMap.entries()].map(([k, v]) => [
        k,
        {
          name: v.name,
          subjects: v.subjects,
          freePeriods: [...v.freePeriods],
          unavailablePeriods: [...v.unavailablePeriods],
        },
      ])
    ),
    rooms: Object.fromEntries(
      [...roomMap.entries()].map(([k, v]) => [
        k,
        {
          name: v.name,
          aliases: v.aliases,
          roomKind: v.roomKind,
          freePeriods: [...v.freePeriods],
          unavailablePeriods: [...v.unavailablePeriods],
        },
      ])
    ),
    disruptions: [],
  };
}
