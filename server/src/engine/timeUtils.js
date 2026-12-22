/**
 * Time & period utilities for college timetable (12-hour day convention: 9–5).
 */

export const DEFAULT_PERIODS = ['10-11', '11-12', '12-1'];

/**
 * Normalize dash variants and whitespace in a period string, e.g. "10–11" -> "10-11".
 */
export function normalizePeriod(period) {
  return String(period)
    .trim()
    .replace(/[–—to]+/gi, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/:00/g, '');
}

/**
 * Convert a 12-hour college clock hour (8..12, 1..6) to linear 24h hour (8..18).
 */
export function to24Hour(hour) {
  const h = Number(hour);
  if (Number.isNaN(h)) return null;
  if (h >= 1 && h <= 7) return h + 12; // 1 PM .. 7 PM
  return h; // 8 AM .. 12 PM
}

/**
 * Parse a period like "10-11" or "12-1" into { start24, end24, label }.
 */
export function parsePeriodRange(period) {
  const norm = normalizePeriod(period);
  const match = norm.match(/^(\d{1,2})-(\d{1,2})$/);
  if (!match) return null;
  const start24 = to24Hour(Number(match[1]));
  const end24 = to24Hour(Number(match[2]));
  if (start24 === null || end24 === null || end24 <= start24) return null;
  return { start24, end24, label: norm };
}

/**
 * Expand a multi-hour free range like "10-12" or "11-1" or "10-1" into unit periods
 * from the known periods list (e.g. ['10-11', '11-12', '12-1']).
 */
export function expandRangeToPeriods(rangeStr, knownPeriods = DEFAULT_PERIODS) {
  const range = parsePeriodRange(rangeStr);
  if (!range) return [];
  return knownPeriods.filter((p) => {
    const pr = parsePeriodRange(p);
    return pr && pr.start24 >= range.start24 && pr.end24 <= range.end24;
  });
}

/**
 * Given a natural language time expression (e.g. "after 11", "post 11", "today", "11-12", "before 12"),
 * return matching periods from knownPeriods, or null if unclear/missing.
 */
export function extractPeriodsFromText(text, knownPeriods = DEFAULT_PERIODS) {
  const lower = text.toLowerCase();

  // Whole day / today / all day / full day
  if (/\b(today|all\s*day|full\s*day|whole\s*day|entire\s*day|for\s*the\s*day)\b/.test(lower)) {
    return [...knownPeriods];
  }

  // Explicit range: "from 11 to 1", "11-12", "11 to 12", "between 10 and 12"
  const rangeMatch =
    lower.match(/\b(\d{1,2})(?::00)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::00)?\b/) ||
    lower.match(/\bbetween\s+(\d{1,2})(?::00)?\s+and\s+(\d{1,2})(?::00)?\b/);
  if (rangeMatch) {
    const expanded = expandRangeToPeriods(`${rangeMatch[1]}-${rangeMatch[2]}`, knownPeriods);
    if (expanded.length > 0) return expanded;
  }

  // "after 11", "post 11", "from 11", "11 onwards", "starting 11", "since 11"
  const afterMatch = lower.match(
    /\b(?:after|post|from|since|starting(?:\s+at)?)\s+(\d{1,2})(?::00)?\b|\b(\d{1,2})(?::00)?\s*(?:onwards?|onward)\b/
  );
  if (afterMatch) {
    const hourNum = Number(afterMatch[1] || afterMatch[2]);
    const cutoff24 = to24Hour(hourNum);
    if (cutoff24 !== null) {
      return knownPeriods.filter((p) => {
        const pr = parsePeriodRange(p);
        return pr && pr.start24 >= cutoff24;
      });
    }
  }

  // "before 12", "until 12", "till 12", "upto 12"
  const beforeMatch = lower.match(/\b(?:before|until|till|up\s*to)\s+(\d{1,2})(?::00)?\b/);
  if (beforeMatch) {
    const cutoff24 = to24Hour(Number(beforeMatch[1]));
    if (cutoff24 !== null) {
      return knownPeriods.filter((p) => {
        const pr = parsePeriodRange(p);
        return pr && pr.end24 <= cutoff24;
      });
    }
  }

  // Single hour mention like "at 11" or "in the 11 lecture"
  const atMatch = lower.match(/\b(?:at|for|in)\s+(\d{1,2})(?::00)?\b/);
  if (atMatch) {
    const hour24 = to24Hour(Number(atMatch[1]));
    if (hour24 !== null) {
      return knownPeriods.filter((p) => {
        const pr = parsePeriodRange(p);
        return pr && pr.start24 === hour24;
      });
    }
  }

  return null;
}
