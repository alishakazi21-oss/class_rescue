import { extractPeriodsFromText } from './timeUtils.js';

/**
 * Natural Language Understanding for disruption messages.
 * Uses optional Gemini API when GEMINI_API_KEY is set, with a deterministic NLP parser
 * as primary/fallback so the app works reliably offline or online.
 */

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Match faculty or room names mentioned in the user's message.
 */
function matchResources(message, state) {
  const lower = message.toLowerCase();
  const matches = [];

  for (const fac of Object.values(state.faculty)) {
    const regex = new RegExp(`\\b${escapeRegex(fac.name.toLowerCase())}\\b`, 'i');
    if (regex.test(lower)) {
      matches.push({ resourceType: 'faculty', resourceName: fac.name });
    }
  }

  for (const room of Object.values(state.rooms)) {
    const candidates = [room.name, ...(room.aliases || [])];
    const hit = candidates.some((alias) => {
      const regex = new RegExp(`\\b${escapeRegex(alias.toLowerCase())}\\b`, 'i');
      return regex.test(lower);
    });
    if (hit) {
      matches.push({ resourceType: 'room', resourceName: room.name });
    }
  }

  return matches;
}

/**
 * Extract a short human-readable reason from the message.
 */
function inferReason(message, resourceType) {
  const lower = message.toLowerCase();
  if (/leave|absent|sick|unavailable|won't be|not coming|not available|emergency/.test(lower)) {
    return resourceType === 'faculty' ? 'on leave / unavailable' : 'unavailable';
  }
  if (/pc|computer|power|down|broken|maintenance|not working|issue|fault/.test(lower)) {
    return 'equipment / maintenance issue';
  }
  if (/event|meeting|exam|occupied|reserved|needed/.test(lower)) {
    return 'reassigned / occupied';
  }
  return 'unavailable';
}

/**
 * Optional Gemini LLM parser for tricky phrasings.
 */
async function parseWithGemini(message, state) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const facultyList = Object.keys(state.faculty).join(', ');
  const roomList = Object.keys(state.rooms).join(', ');
  const periodsList = state.periods.join(', ');

  const prompt = `You are a timetable disruption parser for ClassRescue.
Known faculty: ${facultyList}
Known rooms/labs: ${roomList}
Known periods: ${periodsList}

User message: "${message}"

Return ONLY valid JSON with one of these two shapes:
1) If clear:
{"status":"ok","resourceType":"faculty"|"room","resourceName":"exact name from known lists","unavailablePeriods":["11-12"],"reason":"short reason"}
2) If unclear (missing/ambiguous person, room, or time):
{"status":"clarify","question":"polite short clarifying question"}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    if (parsed.status === 'ok' || parsed.status === 'clarify') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Parse a disruption message into structured intent or a clarification question.
 */
export async function parseDisruptionMessage(message, state) {
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    return {
      status: 'clarify',
      question: 'Please describe what went wrong (for example: "Patil sir is on leave after 11" or "Lab 2 PCs are down today").',
    };
  }

  // Deterministic match first
  const resourceMatches = matchResources(trimmed, state);
  const periods = extractPeriodsFromText(trimmed, state.periods);

  // If deterministic match is completely clear, return immediately (fast & zero-hallucination)
  if (resourceMatches.length === 1 && periods !== null && periods.length > 0) {
    const match = resourceMatches[0];
    return {
      status: 'ok',
      resourceType: match.resourceType,
      resourceName: match.resourceName,
      unavailablePeriods: periods,
      reason: inferReason(trimmed, match.resourceType),
    };
  }

  // If Gemini API key is configured, try LLM for nuanced phrasing
  const llmResult = await parseWithGemini(trimmed, state);
  if (llmResult) {
    if (llmResult.status === 'ok') {
      const validPeriods = (llmResult.unavailablePeriods || []).filter((p) =>
        state.periods.includes(p)
      );
      const validResource =
        (llmResult.resourceType === 'faculty' && state.faculty[llmResult.resourceName]) ||
        (llmResult.resourceType === 'room' && state.rooms[llmResult.resourceName]);
      if (validResource && validPeriods.length > 0) {
        return {
          status: 'ok',
          resourceType: llmResult.resourceType,
          resourceName: llmResult.resourceName,
          unavailablePeriods: validPeriods,
          reason: llmResult.reason || inferReason(trimmed, llmResult.resourceType),
        };
      }
    } else if (llmResult.status === 'clarify' && llmResult.question) {
      return llmResult;
    }
  }

  // Deterministic clarification responses (never guess when unclear!)
  if (resourceMatches.length === 0) {
    const knownFaculty = Object.keys(state.faculty).join(', ');
    const knownRooms = Object.keys(state.rooms).join(', ');
    return {
      status: 'clarify',
      question: `I couldn't identify which teacher or room is unavailable. Please specify one of — Faculty: ${knownFaculty}; Rooms/Labs: ${knownRooms}.`,
    };
  }

  if (resourceMatches.length > 1) {
    const names = resourceMatches.map((m) => m.resourceName).join(' and ');
    return {
      status: 'clarify',
      question: `You mentioned multiple resources (${names}). Which one is unavailable, or should I handle them one at a time?`,
    };
  }

  // resourceMatches.length === 1, but periods is null or empty
  const target = resourceMatches[0].resourceName;
  if (periods === null) {
    return {
      status: 'clarify',
      question: `From what time or for which periods is ${target} unavailable? (Available periods: ${state.periods.join(', ')}, or say "today")`,
    };
  }

  return {
    status: 'clarify',
    question: `No scheduled periods matched that time range for ${target}. Today's periods are: ${state.periods.join(', ')}. Which periods are affected?`,
  };
}
