import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSampleState } from './data/sampleData.js';
import { parseDisruptionMessage } from './engine/nluParser.js';
import { applyDisruption } from './engine/solver.js';
import { validateTimetable } from './engine/clashChecker.js';
import { analyzeRippleEffect } from './engine/rippleAnalyzer.js';
import { calculateAllFacultyWorkloads } from './engine/workload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// In-memory state (initialized with the AIgnite 2026 sample data)
let appState = createSampleState();

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'ClassRescue API' });
});

app.get('/api/timetable', (req, res) => {
  const validation = validateTimetable(appState.timetable, appState);
  const wellness = calculateAllFacultyWorkloads(appState);
  res.json({
    ...appState,
    validation,
    wellness,
  });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const { message } = req.body || {};
    const parsed = await parseDisruptionMessage(message, appState);

    if (parsed.status === 'clarify') {
      return res.json({
        status: 'clarify',
        question: parsed.question,
      });
    }

    const analysis = analyzeRippleEffect(appState, parsed, message);
    return res.json({
      status: 'analyzed',
      analysis,
    });
  } catch (err) {
    console.error('Error analyzing ripple effect:', err);
    return res.status(500).json({ error: 'Failed to analyze disruption impact.' });
  }
});

app.post('/api/disrupt', async (req, res) => {
  try {
    const { message } = req.body || {};
    const parsed = await parseDisruptionMessage(message, appState);

    if (parsed.status === 'clarify') {
      return res.json({
        status: 'clarify',
        question: parsed.question,
        state: appState,
      });
    }

    const analysis = analyzeRippleEffect(appState, parsed, message);
    const { state: updatedState, report } = applyDisruption(appState, parsed, message);
    appState = updatedState;

    return res.json({
      status: report.unresolvable.length > 0 && report.changes.length === 0 ? 'no_solution' : 'resolved',
      report,
      analysis,
      state: {
        ...appState,
        validation: report.validation,
        wellness: report.wellness,
      },
    });
  } catch (err) {
    console.error('Error processing disruption:', err);
    return res.status(500).json({ error: 'Failed to process disruption.' });
  }
});

app.post('/api/reset', (req, res) => {
  appState = createSampleState();
  res.json({
    status: 'reset',
    state: {
      ...appState,
      validation: validateTimetable(appState.timetable, appState),
      wellness: calculateAllFacultyWorkloads(appState),
    },
  });
});

// Serve built React frontend in production if client/dist exists
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ClassRescue backend running on http://0.0.0.0:${PORT}`);
  });
}

export default app;
