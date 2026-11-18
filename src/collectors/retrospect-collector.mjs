import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SIGNAL_KINDS } from '../domain/registry.mjs';
import { extractQuotaFailureTelemetry } from '../engine/model-resolver.mjs';

export const DEFAULT_BRAIN_DIRS = Object.freeze([
  path.join(os.homedir(), '.gemini', 'antigravity', 'brain'),
  path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain'),
]);

const SIGNAL_PATTERNS = Object.freeze({
  CORRECTION: /\b(to clarify|i don't want|do not|don't|instead of|wrong|fix|not a maintainer|stop)\b/i,
  PREFERENCE: /\b(i want|i prefer|i'm expecting|expecting|my ux|always|never|heavily tied|proactive|lean into|let's focus on|focus on)\b/i,
  FRICTION: /\b(hard to|inconvenience|inconveniences|annoying|frustrating|slow|broken|failed|tedious|manual)\b/i,
  RECOMMENDATION: /\b(add more agents|retrospect|recommend|recommendations|improve|suggest|could we|should be|check if this is applicable|is this applicable)\b/i,
});

const IGNORED_PROMPT_PREFIXES = Object.freeze([
  /^Station ready \(\d+ domains,/i,
  /^oops,?\s*please continue\.?$/i,
]);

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

export function readTranscriptLines(sessionDir) {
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

export function isIgnoredUserPrompt(cleanText) {
  if (!cleanText || typeof cleanText !== 'string') return true;
  const trimmed = cleanText.trim();
  if (!trimmed) return true;
  if (IGNORED_PROMPT_PREFIXES.some((pattern) => pattern.test(trimmed))) return true;
  if (trimmed.length < 16 && classifyUserSignal(trimmed).length === 0) return true;
  return false;
}

function extractStepErrorSummary(step) {
  if (!step || step.status !== 'ERROR') return null;
  if (typeof step.error === 'string' && step.error.trim()) {
    return step.error.trim().replace(/\s+/g, ' ').slice(0, 240);
  }
  if (step.error && typeof step.error.message === 'string' && step.error.message.trim()) {
    return step.error.message.trim().replace(/\s+/g, ' ').slice(0, 240);
  }
  if (typeof step.content === 'string' && step.content.trim()) {
    return step.content.trim().replace(/\s+/g, ' ').slice(0, 240);
  }
  if (Array.isArray(step.tool_calls) && step.tool_calls.length > 0) {
    const names = step.tool_calls.map((tc) => tc.name || tc.tool_name || 'tool').join(', ');
    return `Tool call error in: ${names}`;
  }
  return `Step ${step.step_index ?? '?'} (${step.type || 'UNKNOWN'}) status=ERROR`;
}

export function loadAcknowledgedIds(ackFilePath) {
  if (!ackFilePath || !fs.existsSync(ackFilePath)) return new Set();
  try {
    const parsedAck = JSON.parse(fs.readFileSync(ackFilePath, 'utf8'));
    if (Array.isArray(parsedAck.ackedKeys)) {
      return new Set(parsedAck.ackedKeys);
    }
  } catch {}
  return new Set();
}

export function loadResolvedMistakes(stateDir = path.join(process.cwd(), '.state')) {
  if (!stateDir) return { resolved: {} };
  const filePath = path.join(stateDir, 'mistakes-resolved.json');
  if (!fs.existsSync(filePath)) return { resolved: {} };
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.resolved === 'object' ? parsed : { resolved: {} };
  } catch {
    return { resolved: {} };
  }
}

export function resolveMistakes(
  stateDir = path.join(process.cwd(), '.state'),
  mistakeIds = [],
  resolvedBy = 'manual'
) {
  if (!Array.isArray(mistakeIds) || mistakeIds.length === 0) return { resolved: {} };
  const current = loadResolvedMistakes(stateDir);
  const now = new Date().toISOString();
  for (const id of mistakeIds) {
    if (typeof id === 'string' && id.trim()) {
      current.resolved[id.trim()] = {
        resolvedBy,
        resolvedAt: now,
      };
    }
  }
  const filePath = path.join(stateDir, 'mistakes-resolved.json');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(current, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
  return current;
}

export function loadDispatchedJobMatchers(stateDir) {
  const conversationIds = new Set();
  const promptPrefixes = [];
  if (!stateDir) return { conversationIds, promptPrefixes };
  const jobsDir = path.join(stateDir, 'jobs');
  if (!fs.existsSync(jobsDir)) return { conversationIds, promptPrefixes };
  try {
    const files = fs.readdirSync(jobsDir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      try {
        const job = JSON.parse(fs.readFileSync(path.join(jobsDir, file), 'utf8'));
        if (job?.conversationId) conversationIds.add(job.conversationId);
        if (job?.resumedConversationId) conversationIds.add(job.resumedConversationId);
        if (typeof job?.prompt === 'string' && job.prompt.trim().length >= 24) {
          promptPrefixes.push(job.prompt.trim().replace(/\s+/g, ' ').slice(0, 120));
        }
      } catch {}
    }
  } catch {}
  return { conversationIds, promptPrefixes };
}

export function collectSessionRetrospect({
  brainDir = null,
  brainDirs = null,
  conversationId = null,
  maxSessions = 15,
  stateDir = null,
  persistAck = false,
} = {}) {
  const ackFilePath = stateDir ? path.join(stateDir, 'retrospect-ack.json') : null;
  const ackedIds = loadAcknowledgedIds(ackFilePath);
  const resolvedMap = loadResolvedMistakes(stateDir).resolved || {};
  const dispatchedMatchers = loadDispatchedJobMatchers(stateDir);

  const signalsByKind = {
    CORRECTION: [],
    PREFERENCE: [],
    FRICTION: [],
    RECOMMENDATION: [],
  };

  const targetBrainDirs = Array.isArray(brainDirs)
    ? brainDirs
    : brainDir
      ? [brainDir]
      : DEFAULT_BRAIN_DIRS;

  const existingBrainDirs = targetBrainDirs.filter((dir) => dir && fs.existsSync(dir));
  if (existingBrainDirs.length === 0) {
    return {
      sessionsScanned: 0,
      humanSessionsCount: 0,
      subagentSessionsCount: 0,
      errorCount: 0,
      subagentErrorCount: 0,
      unacknowledgedErrorsCount: 0,
      unacknowledgedSignalsCount: 0,
      recentErrors: [],
      signals: [],
      signalsByKind,
      unresolvedMistakes: [],
    };
  }

  let candidateDirs = [];
  if (conversationId) {
    for (const dir of existingBrainDirs) {
      const specificDir = path.join(dir, conversationId);
      if (fs.existsSync(specificDir)) {
        candidateDirs.push({ id: conversationId, dirPath: specificDir, mtimeMs: Date.now() });
      }
    }
  } else {
    const seenSessionIds = new Set();
    for (const dir of existingBrainDirs) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || seenSessionIds.has(entry.name)) continue;
        const dirPath = path.join(dir, entry.name);
        const compactPath = path.join(dirPath, '.system_generated', 'logs', 'transcript.jsonl');
        if (!fs.existsSync(compactPath)) continue;
        try {
          const stat = fs.statSync(compactPath);
          seenSessionIds.add(entry.name);
          candidateDirs.push({ id: entry.name, dirPath, mtimeMs: stat.mtimeMs });
        } catch {}
      }
    }
    candidateDirs.sort((a, b) => b.mtimeMs - a.mtimeMs);
    candidateDirs = candidateDirs.slice(0, maxSessions);
  }

  let humanSessionsCount = 0;
  let subagentSessionsCount = 0;
  let errorCount = 0;
  let subagentErrorCount = 0;
  let unacknowledgedErrorsCount = 0;
  let unacknowledgedSignalsCount = 0;
  const recentErrors = [];
  const signals = [];
  const seenExcerpts = new Set();
  const newlyAcked = new Set(ackedIds);

  for (const session of candidateDirs) {
    const steps = readTranscriptLines(session.dirPath);
    let hasHumanInput = false;
    let sessionErrors = 0;
    const sessionErrorRecords = [];

    // Pre-check for human turns (excluding headless mise dispatch worker prompts)
    const isKnownDispatchedConversation = dispatchedMatchers.conversationIds.has(session.id);
    if (!isKnownDispatchedConversation) {
      for (const step of steps) {
        const isUserTurn = step.source === 'USER_EXPLICIT' || step.type === 'USER_INPUT';
        if (isUserTurn && step.content) {
          const clean = stripPromptEnvelopes(step.content);
          if (clean && !isIgnoredUserPrompt(clean)) {
            const normClean = clean.replace(/\s+/g, ' ');
            const isDispatchedPrompt = dispatchedMatchers.promptPrefixes.some((prefix) =>
              normClean.startsWith(prefix)
            );
            if (!isDispatchedPrompt) {
              hasHumanInput = true;
              break;
            }
          }
        }
      }
    }
    const sessionRole = hasHumanInput ? 'human' : 'subagent';

    if (hasHumanInput) {
      humanSessionsCount += 1;
    } else {
      subagentSessionsCount += 1;
    }

    for (const step of steps) {
      if (step.status === 'ERROR') {
        sessionErrors += 1;
        const summary = extractStepErrorSummary(step);
        const errKey = `err:${session.id}:${step.step_index ?? 0}`;
        const mistakeId = `err:${session.id.slice(0, 8)}:${step.step_index ?? 0}`;
        const isAcked = ackedIds.has(errKey);
        const isResolved = Boolean(resolvedMap[mistakeId]);
        const resolvedBy = resolvedMap[mistakeId]?.resolvedBy || null;
        newlyAcked.add(errKey);
        if (summary && sessionErrorRecords.length < 5) {
          const quota = extractQuotaFailureTelemetry(summary);
          sessionErrorRecords.push({
            conversationId: session.id,
            stepIndex: step.step_index ?? 0,
            createdAt: step.created_at || null,
            error: summary,
            sessionRole,
            mistakeId,
            acknowledged: isAcked,
            resolved: isResolved,
            resolvedBy,
            isQuota: quota.isQuota,
            quotaModel: quota.baseSlug,
            retryAfterMs: quota.retryAfterMs,
          });
        }
      }

      const isUserTurn = step.source === 'USER_EXPLICIT' || step.type === 'USER_INPUT';
      if (!isUserTurn || sessionRole === 'subagent') continue;

      const cleanText = stripPromptEnvelopes(step.content);
      if (!cleanText) continue;

      if (isIgnoredUserPrompt(cleanText)) continue;

      const matchedKinds = classifyUserSignal(cleanText);
      if (matchedKinds.length === 0) continue;

      const excerpt = cleanText.replace(/\s+/g, ' ').slice(0, 600);
      const dedupeKey = `${matchedKinds.join(',')}:${excerpt}`;
      if (seenExcerpts.has(dedupeKey)) continue;
      seenExcerpts.add(dedupeKey);

      const sigKey = `sig:${session.id}:${step.step_index ?? 0}`;
      const mistakeId = `sig:${session.id.slice(0, 8)}:${step.step_index ?? 0}`;
      const isSigAcked = ackedIds.has(sigKey);
      const isResolved = Boolean(resolvedMap[mistakeId]);
      const resolvedBy = resolvedMap[mistakeId]?.resolvedBy || null;
      newlyAcked.add(sigKey);
      if (!isSigAcked) {
        unacknowledgedSignalsCount += 1;
      }

      const signalRecord = {
        conversationId: session.id,
        stepIndex: step.step_index ?? 0,
        createdAt: step.created_at || null,
        kinds: matchedKinds,
        excerpt,
        mistakeId,
        acknowledged: isSigAcked,
        resolved: isResolved,
        resolvedBy,
      };
      signals.push(signalRecord);

      for (const kind of matchedKinds) {
        if (signalsByKind[kind]) {
          signalsByKind[kind].push(signalRecord);
        }
      }
    }

    errorCount += sessionErrors;
    if (!hasHumanInput) {
      subagentErrorCount += sessionErrors;
    }

    for (const rec of sessionErrorRecords) {
      if (!rec.acknowledged) {
        unacknowledgedErrorsCount += 1;
      }
      if (recentErrors.length < 10) {
        recentErrors.push(rec);
      }
    }
  }

  const unresolvedMistakes = [];
  for (const err of recentErrors) {
    if (!err.resolved && unresolvedMistakes.length < 10) {
      unresolvedMistakes.push({
        mistakeId: err.mistakeId,
        type: 'step_error',
        sessionRole: err.sessionRole,
        summary: err.error,
        conversationId: err.conversationId,
        stepIndex: err.stepIndex,
        createdAt: err.createdAt,
      });
    }
  }
  for (const sig of signals) {
    const isProblemSignal = sig.kinds.includes('CORRECTION') || sig.kinds.includes('FRICTION');
    if (isProblemSignal && !sig.resolved && unresolvedMistakes.length < 10) {
      unresolvedMistakes.push({
        mistakeId: sig.mistakeId,
        type: 'user_signal',
        kinds: sig.kinds,
        summary: sig.excerpt,
        conversationId: sig.conversationId,
        stepIndex: sig.stepIndex,
        createdAt: sig.createdAt,
      });
    }
  }

  if (persistAck && ackFilePath) {
    try {
      fs.mkdirSync(path.dirname(ackFilePath), { recursive: true });
      fs.writeFileSync(
        ackFilePath,
        JSON.stringify(
          {
            updatedAt: new Date().toISOString(),
            ackedKeys: Array.from(newlyAcked),
          },
          null,
          2
        ),
        'utf8'
      );
    } catch {}
  }

  return {
    sessionsScanned: candidateDirs.length,
    humanSessionsCount,
    subagentSessionsCount,
    errorCount,
    subagentErrorCount,
    unacknowledgedErrorsCount,
    unacknowledgedSignalsCount,
    recentErrors,
    signals,
    signalsByKind,
    unresolvedMistakes,
  };
}
