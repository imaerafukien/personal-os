import fs from 'node:fs';
import path from 'node:path';
import {
  stripPromptEnvelopes,
  classifyUserSignal,
  isIgnoredUserPrompt,
  DEFAULT_BRAIN_DIRS,
  readTranscriptLines,
} from '../collectors/retrospect-collector.mjs';

function deepFreeze(obj) {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
  }
  return obj;
}

export const GOLDEN_REPLAY_WORLDS = deepFreeze([
  {
    worldId: 'golden-operator-corrections',
    source: 'golden',
    errorStepsCount: 0,
    turns: [
      {
        stepIndex: 0,
        isUserTurn: true,
        rawContent: "Thanks. To clarify. I don't want to be a maintainer, sous should maintain the personal-os infrastructure.",
        content: "Thanks. To clarify. I don't want to be a maintainer, sous should maintain the personal-os infrastructure.",
        expectedKinds: ['CORRECTION'],
        isNoise: false,
      },
      {
        stepIndex: 1,
        isUserTurn: true,
        rawContent: 'to clarify, I want this to be heavily tied to linear and github',
        content: 'to clarify, I want this to be heavily tied to linear and github',
        expectedKinds: ['CORRECTION', 'PREFERENCE'],
        isNoise: false,
      },
      {
        stepIndex: 2,
        isUserTurn: true,
        rawContent: 'wrong, fix it',
        content: 'wrong, fix it',
        expectedKinds: ['CORRECTION'],
        isNoise: false,
      },
      {
        stepIndex: 3,
        isUserTurn: true,
        rawContent: 'ok',
        content: 'ok',
        expectedKinds: [],
        isNoise: true,
      },
    ],
  },
  {
    worldId: 'golden-friction-and-noise',
    source: 'golden',
    errorStepsCount: 0,
    turns: [
      {
        stepIndex: 0,
        isUserTurn: true,
        rawContent: 'It is hard to navigate and frustrating when tool calls fail and become slow.',
        content: 'It is hard to navigate and frustrating when tool calls fail and become slow.',
        expectedKinds: ['FRICTION'],
        isNoise: false,
      },
      {
        stepIndex: 1,
        isUserTurn: true,
        rawContent: 'Could we add more agents and improve the retrospect engine?',
        content: 'Could we add more agents and improve the retrospect engine?',
        expectedKinds: ['RECOMMENDATION'],
        isNoise: false,
      },
      {
        stepIndex: 2,
        isUserTurn: true,
        rawContent: 'Station ready (4 domains, 6 Linear issues, 0 pending proposals). Read .state/briefing.md first, then suggest next actions.',
        content: 'Station ready (4 domains, 6 Linear issues, 0 pending proposals). Read .state/briefing.md first, then suggest next actions.',
        expectedKinds: [],
        isNoise: true,
      },
      {
        stepIndex: 3,
        isUserTurn: true,
        rawContent: 'oops, please continue',
        content: 'oops, please continue',
        expectedKinds: [],
        isNoise: true,
      },
      {
        stepIndex: 4,
        isUserTurn: true,
        rawContent: '<USER_REQUEST>\nStation ready (4 domains, 6 Linear issues, 0 pending proposals). Read .state/briefing.md first, then recommend next priorities.\n</USER_REQUEST>',
        content: '<USER_REQUEST>\nStation ready (4 domains, 6 Linear issues, 0 pending proposals). Read .state/briefing.md first, then recommend next priorities.\n</USER_REQUEST>',
        expectedKinds: [],
        isNoise: true,
      },
      {
        stepIndex: 5,
        isUserTurn: true,
        rawContent: "Let's focus on mise for now. so #1 and can you check if this is applicable to mise https://www.dream-rsi.com/",
        content: "Let's focus on mise for now. so #1 and can you check if this is applicable to mise https://www.dream-rsi.com/",
        expectedKinds: ['PREFERENCE', 'RECOMMENDATION'],
        isNoise: false,
      },
    ],
  },
  {
    worldId: 'golden-envelope-and-tool-errors',
    source: 'golden',
    errorStepsCount: 2,
    turns: [
      {
        stepIndex: 0,
        isUserTurn: false,
        status: 'ERROR',
        error: 'GetFileAttributesEx invalid_args on Windows directory view_file',
      },
      {
        stepIndex: 1,
        isUserTurn: false,
        status: 'ERROR',
        toolCalls: [{ name: 'call_mcp_tool' }],
        error: 'Input validation error: Invalid arguments for tool list_issues',
      },
      {
        stepIndex: 2,
        isUserTurn: true,
        rawContent: '<USER_REQUEST>\nTo clarify, do not edit files without viewing them first.\n</USER_REQUEST>',
        content: '<USER_REQUEST>\nTo clarify, do not edit files without viewing them first.\n</USER_REQUEST>',
        expectedKinds: ['CORRECTION'],
        isNoise: false,
      },
    ],
  },
]);

export function buildReplayWorldPool({
  brainDir = null,
  brainDirs = null,
  maxSessions = 15,
  includeGolden = true,
} = {}) {
  const targetBrainDirs = Array.isArray(brainDirs)
    ? brainDirs
    : brainDir
      ? [brainDir]
      : DEFAULT_BRAIN_DIRS;

  const existingDirs = targetBrainDirs.filter((dir) => dir && fs.existsSync(dir));
  const candidateDirs = [];
  const seenSessionIds = new Set();

  for (const dir of existingDirs) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {}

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
  const selectedSessions = candidateDirs.slice(0, maxSessions);

  const historicalWorlds = [];
  for (const session of selectedSessions) {
    const steps = readTranscriptLines(session.dirPath);
    let errorStepsCount = 0;
    const turns = [];

    for (let idx = 0; idx < steps.length; idx += 1) {
      const step = steps[idx];
      const isUserTurn = step.source === 'USER_EXPLICIT' || step.type === 'USER_INPUT';
      if (step.status === 'ERROR') {
        errorStepsCount += 1;
      }

      turns.push({
        stepIndex: step.step_index ?? idx,
        isUserTurn,
        source: step.source || step.type || null,
        status: step.status || null,
        rawContent: typeof step.content === 'string' ? step.content : '',
        content: typeof step.content === 'string' ? step.content : '',
        error: step.error || (step.status === 'ERROR' ? step.content : null),
        toolCalls: step.tool_calls || null,
        createdAt: step.created_at || null,
      });
    }

    historicalWorlds.push({
      worldId: session.id,
      source: 'history',
      turns,
      errorStepsCount,
    });
  }

  const worlds = [];
  if (includeGolden) {
    worlds.push(...GOLDEN_REPLAY_WORLDS);
  }
  worlds.push(...historicalWorlds);

  return worlds;
}

export function evaluatePolicyReplay({
  classifyFn = classifyUserSignal,
  ignoreFn = isIgnoredUserPrompt,
  stripFn = stripPromptEnvelopes,
  worlds = null,
  brainDir = null,
  brainDirs = null,
  maxSessions = 15,
  includeGolden = true,
} = {}) {
  const replayWorlds =
    worlds ??
    buildReplayWorldPool({
      brainDir,
      brainDirs,
      maxSessions,
      includeGolden,
    });

  let totalExpectedSignalTurns = 0;
  let matchedSignalTurns = 0;
  let totalNoiseTurns = 0;
  let rejectedNoiseTurns = 0;
  let historicalSignalsExtracted = 0;

  for (const world of replayWorlds) {
    for (const turn of world.turns) {
      const raw = turn.rawContent ?? turn.content ?? '';
      const clean = stripFn(raw);

      if (Array.isArray(turn.expectedKinds) && turn.expectedKinds.length > 0) {
        totalExpectedSignalTurns += 1;
        const isIgnored = ignoreFn(clean);
        const detected = classifyFn(clean);
        const allDetected = !isIgnored && turn.expectedKinds.every((k) => detected.includes(k));
        if (allDetected) {
          matchedSignalTurns += 1;
        }
      }

      if (turn.isNoise === true) {
        totalNoiseTurns += 1;
        const isIgnored = ignoreFn(clean);
        const detected = classifyFn(clean);
        const isRejected = isIgnored === true || detected.length === 0;
        if (isRejected) {
          rejectedNoiseTurns += 1;
        }
      }

      if (world.source === 'history' && turn.isUserTurn) {
        const isIgnored = ignoreFn(clean);
        if (!isIgnored) {
          const detected = classifyFn(clean);
          if (detected.length > 0) {
            historicalSignalsExtracted += 1;
          }
        }
      }
    }
  }

  const signalRecall =
    totalExpectedSignalTurns > 0
      ? Number((matchedSignalTurns / totalExpectedSignalTurns).toFixed(4))
      : 1;

  const noiseRejection =
    totalNoiseTurns > 0
      ? Number((rejectedNoiseTurns / totalNoiseTurns).toFixed(4))
      : 1;

  const rawScore = 0.6 * signalRecall + 0.4 * noiseRejection;
  const score = Number(rawScore.toFixed(4));

  const goldenWorldsCount = replayWorlds.filter((w) => w.source === 'golden').length;
  const historicalWorldsCount = replayWorlds.filter((w) => w.source === 'history').length;

  return {
    score,
    signalRecall,
    noiseRejection,
    historicalSignalsExtracted,
    worldsCount: replayWorlds.length,
    goldenWorldsCount,
    historicalWorldsCount,
    summary: `Dream-RSI Replay: ${replayWorlds.length} worlds (${historicalWorldsCount} live, ${goldenWorldsCount} golden) | Score: ${score} (Recall: ${signalRecall}, Noise Rejection: ${noiseRejection})`,
  };
}

export function comparePoliciesOnReplay({
  baselinePolicy = {},
  candidatePolicy = {},
  worlds = null,
  brainDir = null,
  brainDirs = null,
  maxSessions = 15,
  includeGolden = true,
} = {}) {
  const replayWorlds =
    worlds ??
    buildReplayWorldPool({
      brainDir,
      brainDirs,
      maxSessions,
      includeGolden,
    });

  const baseline = evaluatePolicyReplay({
    classifyFn: baselinePolicy.classifyFn ?? classifyUserSignal,
    ignoreFn: baselinePolicy.ignoreFn ?? isIgnoredUserPrompt,
    stripFn: baselinePolicy.stripFn ?? stripPromptEnvelopes,
    worlds: replayWorlds,
  });

  const candidate = evaluatePolicyReplay({
    classifyFn: candidatePolicy.classifyFn ?? classifyUserSignal,
    ignoreFn: candidatePolicy.ignoreFn ?? isIgnoredUserPrompt,
    stripFn: candidatePolicy.stripFn ?? stripPromptEnvelopes,
    worlds: replayWorlds,
  });

  const delta = Number((candidate.score - baseline.score).toFixed(4));
  const passed = candidate.score >= baseline.score;

  return {
    passed,
    baselineScore: baseline.score,
    candidateScore: candidate.score,
    delta,
    baseline,
    candidate,
  };
}
