import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SIGNAL_KINDS } from '../domain/registry.mjs';

const DEFAULT_BRAIN_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

const SIGNAL_PATTERNS = Object.freeze({
  CORRECTION: /\b(to clarify|i don't want|do not|don't|instead of|wrong|fix|oops|not a maintainer|stop)\b/i,
  PREFERENCE: /\b(i want|i prefer|i'm expecting|expecting|my ux|always|never|heavily tied|proactive|lean into)\b/i,
  FRICTION: /\b(hard to|inconvenience|inconveniences|annoying|frustrating|slow|broken|failed|tedious|manual)\b/i,
  RECOMMENDATION: /\b(add more agents|retrospect|recommend|recommendations|improve|suggest|could we|should be)\b/i,
});

export function stripPromptEnvelopes(rawContent) {
  if (!rawContent || typeof rawContent !== 'string') return '';
  const requestMatch = rawContent.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  const extracted = requestMatch ? requestMatch[1] : rawContent;
  return extracted
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '')
    .replace(/<CONTEXT_SUMMARY>[\s\S]*?<\/CONTEXT_SUMMARY>/gi, '')
    .trim();
}

export function classifyUserSignal(text) {
  if (!text || typeof text !== 'string') return [];
  const matched = [];
  for (const kind of SIGNAL_KINDS) {
    const pattern = SIGNAL_PATTERNS[kind];
    if (pattern && pattern.test(text)) {
      matched.push(kind);
    }
  }
  return matched;
}

function readTranscriptLines(sessionDir) {
  const logsDir = path.join(sessionDir, '.system_generated', 'logs');
  const compactPath = path.join(logsDir, 'transcript.jsonl');
  if (!fs.existsSync(compactPath)) return [];

  const compactRaw = fs.readFileSync(compactPath, 'utf8').trim();
  if (!compactRaw) return [];
  const compactLines = compactRaw.split(/\r?\n/);

  let fullLines = null;
  const fullPath = path.join(logsDir, 'transcript_full.jsonl');

  const steps = [];
  for (let idx = 0; idx < compactLines.length; idx += 1) {
    const line = compactLines[idx];
    if (!line) continue;
    try {
      let parsed = JSON.parse(line);
      if (
        Array.isArray(parsed.truncated_fields) &&
        parsed.truncated_fields.includes('content') &&
        (parsed.source === 'USER_EXPLICIT' || parsed.type === 'USER_INPUT')
      ) {
        if (fullLines === null) {
          fullLines = fs.existsSync(fullPath)
            ? fs.readFileSync(fullPath, 'utf8').trim().split(/\r?\n/)
            : [];
        }
        if (fullLines[idx]) {
          try {
            parsed = JSON.parse(fullLines[idx]);
          } catch {}
        }
      }
      steps.push(parsed);
    } catch {}
  }

  return steps;
}

export function collectSessionRetrospect({
  brainDir = DEFAULT_BRAIN_DIR,
  conversationId = null,
  maxSessions = 15,
} = {}) {
  const signalsByKind = {
    CORRECTION: [],
    PREFERENCE: [],
    FRICTION: [],
    RECOMMENDATION: [],
  };

  if (!fs.existsSync(brainDir)) {
    return {
      sessionsScanned: 0,
      humanSessionsCount: 0,
      errorCount: 0,
      signals: [],
      signalsByKind,
    };
  }

  let candidateDirs = [];
  if (conversationId) {
    const specificDir = path.join(brainDir, conversationId);
    if (fs.existsSync(specificDir)) {
      candidateDirs = [{ id: conversationId, dirPath: specificDir, mtimeMs: Date.now() }];
    }
  } else {
    const entries = fs.readdirSync(brainDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dirPath = path.join(brainDir, entry.name);
      const compactPath = path.join(dirPath, '.system_generated', 'logs', 'transcript.jsonl');
      if (!fs.existsSync(compactPath)) continue;
      try {
        const stat = fs.statSync(compactPath);
        candidateDirs.push({ id: entry.name, dirPath, mtimeMs: stat.mtimeMs });
      } catch {}
    }
    candidateDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    candidateDirs = candidateDirs.slice(0, maxSessions);
  }

  let humanSessionsCount = 0;
  let errorCount = 0;
  const signals = [];
  const seenExcerpts = new Set();

  for (const session of candidateDirs) {
    const steps = readTranscriptLines(session.dirPath);
    let hasHumanInput = false;
    let sessionErrors = 0;

    for (const step of steps) {
      if (step.status === 'ERROR') {
        sessionErrors += 1;
      }

      const isUserTurn = step.source === 'USER_EXPLICIT' || step.type === 'USER_INPUT';
      if (!isUserTurn) continue;

      const cleanText = stripPromptEnvelopes(step.content);
      if (!cleanText) continue;

      hasHumanInput = true;
      const matchedKinds = classifyUserSignal(cleanText);
      if (matchedKinds.length === 0) continue;

      const excerpt = cleanText.replace(/\s+/g, ' ').slice(0, 240);
      const dedupeKey = `${matchedKinds.join(',')}:${excerpt}`;
      if (seenExcerpts.has(dedupeKey)) continue;
      seenExcerpts.add(dedupeKey);

      const signalRecord = {
        conversationId: session.id,
        stepIndex: step.step_index ?? 0,
        createdAt: step.created_at || null,
        kinds: matchedKinds,
        excerpt,
      };
      signals.push(signalRecord);

      for (const kind of matchedKinds) {
        if (signalsByKind[kind]) {
          signalsByKind[kind].push(signalRecord);
        }
      }
    }

    if (hasHumanInput) {
      humanSessionsCount += 1;
      errorCount += sessionErrors;
    }
  }

  return {
    sessionsScanned: candidateDirs.length,
    humanSessionsCount,
    errorCount,
    signals,
    signalsByKind,
  };
}
