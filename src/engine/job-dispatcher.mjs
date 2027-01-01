/**
 * @purpose Core execution engine and telemetry miner for headless agent dispatch, quota fallback loops, domain-invariants injection, recurrence tripwire, live heartbeat & timeout salvage, job manifests, and mechanical Writer != Verifier verdict locks.
 * @primitive Job, Telemetry, Verdict, Observability
 * @invariant Atomic manifest writes for RUNNING, heartbeat updates, and COMPLETED/TIMED_OUT/FAILED states; non-throwing safe telemetry fallbacks; incident reports never emit auto-promoted rule proposals; user-facing implementation PASS verdicts require independent verifier job or operator approval.
 * @sideEffects Spawns agy.exe CLI processes (sync or async), writes to .state/jobs/ and .state/jobs-ledger.json, records model cooldowns on 429 quota exhaustion, emits observational worker reports, writes heartbeat pulses to stderr.
 * @whyNot Direct process execution with transcript JSONL log mining guarantees isolated turn tracking, live progress visibility, partial-transcript salvage on timeout, and exact token metrics compared to parent subagent turns.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  DOMAIN_REGISTRY,
  MODEL_BASE_EFFORTS,
  getMergedWorkerRegistry,
  inferDomainFromPath,
  resolveWorkspaceProfile,
} from '../domain/registry.mjs';
import {
  verifyDecisionRecord,
  formatOperatorDecisionContract,
} from './decision-ledger.mjs';
import {
  collectAgentMarkdownErrors,
  resolveDispatchPlan,
} from './agent-registry.mjs';
import {
  loadExtendedModelConfig,
  isModelInCooldown,
  recordModelCooldown,
  extractQuotaFailureTelemetry,
} from './model-resolver.mjs';
import { loadProjectOverrides } from '../collectors/project-collector.mjs';
import { writeWorkerReport } from '../collectors/report-collector.mjs';
import { formatOpenPlaytestContract } from './playtest-queue.mjs';

const INDEPENDENT_VERIFIER_WORKERS = Object.freeze(
  new Set([
    'outcome-reviewer',
    'app-verifier',
    'visual-critic',
    'gameplay-critic',
    'self-healer',
    'maintainer',
  ])
);

const IMPLEMENTATION_WORKER_RE = /(-implementer$|^game-dev-worker$|^pro-coder$)/i;
const RECURRENCE_WINDOW_MS = 3 * 60 * 60 * 1000;
const DEFECT_CLASS_KEYWORD_RE =
  /\b(sync|clock|bpm|beat|hitstop|parry|poise|stair|ik|desync|timing|audio|rhythm|shader|collision|hitbox)\b/i;
const FIX_INTENT_KEYWORD_RE =
  /\b(fix|fixes|fixed|fixing|bug|broken|regression|patch|repair|re-?fix|hotfix)\b/i;

/**
 * @purpose Atomically writes JSON data to disk via a uniquely named temp file and rename.
 * @sideEffects Writes temp file and renames over target path.
 */
function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Normalizes a filesystem path into a canonical lowercased POSIX string for prefix and equality matching.
 */
function normalizeFsPath(p) {
  if (!p || typeof p !== 'string' || !p.trim()) return '';
  return path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * @purpose Determines whether a job or worker descriptor represents an implementation job subject to Writer != Verifier and Recurrence Tripwire locks.
 */
export function isImplementationJob(job) {
  if (!job || typeof job !== 'object') return false;
  if (job.stageId === 'STAGE_3_IMPLEMENTATION') return true;
  return IMPLEMENTATION_WORKER_RE.test(String(job.workerId || ''));
}

/**
 * @purpose Builds the exact agy CLI argument list for a candidate model, clamping unsupported efforts or omitting --effort entirely when MODEL_BASE_EFFORTS[baseSlug] is empty.
 * @invariant Never passes an unsupported --effort value to agy CLI (prevents gemini-4-flash --effort xhigh crashes).
 */
export function buildAgyDispatchArgs({
  workerId,
  resumedConversationId = null,
  effectivePrompt,
  candidate,
  workspaceDir,
}) {
  const args = ['--agent', workerId];
  if (resumedConversationId) {
    args.push('--conversation', resumedConversationId);
  }
  args.push('--prompt', effectivePrompt, '--model', candidate.baseSlug);

  const supported = MODEL_BASE_EFFORTS[candidate.baseSlug];
  if (Array.isArray(supported)) {
    if (supported.length > 0) {
      const effectiveEffort = supported.includes(candidate.effort)
        ? candidate.effort
        : supported[0];
      args.push('--effort', effectiveEffort);
    }
    // When supported.length === 0 (e.g. gemini-4-flash), omit --effort completely.
  } else if (candidate.effort) {
    args.push('--effort', candidate.effort);
  }

  args.push(
    '--add-dir',
    workspaceDir,
    '--output-format',
    'json',
    '--dangerously-skip-permissions'
  );
  return args;
}

/**
 * @purpose Extracts the root-invariant bullet summary (section `## 0.`) from a domain lessons markdown file, capped to <= maxChars for low token overhead.
 */
function extractRootInvariantsSummary(markdown, maxChars = 1200) {
  if (!markdown || typeof markdown !== 'string') return '';
  const lines = markdown.split(/\r?\n/);
  let startIdx = lines.findIndex((l) => /^##\s+0\b/i.test(l.trim()));
  if (startIdx < 0) {
    startIdx = lines.findIndex((l) => /^##\s+/.test(l.trim()));
  }
  if (startIdx < 0) return '';

  const sectionLines = [lines[startIdx].trim()];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (/^##\s+/.test(trimmed)) break;
    if (/^[-*]\s+/.test(trimmed)) {
      sectionLines.push(trimmed);
    }
  }
  if (sectionLines.length <= 1) return '';

  let joined = sectionLines.join('\n');
  if (joined.length > maxChars) {
    joined = `${joined.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
  }
  return joined;
}

/**
 * @purpose Builds a compact [DOMAIN_INVARIANTS_CONTRACT] prompt injection block from DOMAIN_REGISTRY, lessons/<DOMAIN>.md, .state/projects.json sub-workspace profiles, and open playtest feedback queue items.
 * @invariant Capped root-invariant summary (<= 1200 chars) and capped OPEN_PLAYTEST_FEEDBACK block (<= 900 chars); returns empty string when neither lesson file, sub-workspace contract metadata, nor open playtest items apply.
 */
export function buildDomainInvariantsContract({
  domainId,
  workspaceDir,
  repoRoot = process.cwd(),
  stateDir = null,
} = {}) {
  if (!domainId) return '';
  const domainCfg = DOMAIN_REGISTRY[domainId] || null;
  const projectOverrides = stateDir ? loadProjectOverrides(stateDir) : {};
  const workspaceProfile = resolveWorkspaceProfile({
    domainId,
    workspaceDir,
    projectOverrides,
    stateDir,
  });

  const lessonRel = projectOverrides?.[domainId]?.lessonFile || domainCfg?.lessonFile || null;
  const lessonAbsPath = lessonRel ? path.resolve(repoRoot, lessonRel).replace(/\\/g, '/') : null;
  const lessonExists = Boolean(lessonAbsPath && fs.existsSync(lessonAbsPath));

  const hasSubWorkspaceMeta = Boolean(
    workspaceProfile &&
      (workspaceProfile.matchedSubWorkspace ||
        workspaceProfile.criticWorkers.length > 0 ||
        workspaceProfile.priorArt.length > 0)
  );

  const openPlaytestBlock = stateDir
    ? formatOpenPlaytestContract({ stateDir, domainId })
    : '';

  if (!lessonExists && !hasSubWorkspaceMeta && !openPlaytestBlock) {
    return '';
  }

  const parts = [
    `[DOMAIN_INVARIANTS_CONTRACT domain="${domainId}" workspace="${workspaceProfile?.id || domainId.toLowerCase()}"]`,
  ];
  if (lessonExists) {
    parts.push(
      `MANDATORY: Read ${lessonAbsPath} (relevant sections) BEFORE editing any code in this domain.`
    );
  }
  if (workspaceProfile?.verifyCommand) {
    parts.push(`VERIFY_COMMAND: ${workspaceProfile.verifyCommand}`);
  }
  if (workspaceProfile?.criticWorkers?.length > 0) {
    parts.push(`REQUIRED_CRITICS: ${workspaceProfile.criticWorkers.join(', ')}`);
  }
  if (workspaceProfile?.priorArt?.length > 0) {
    parts.push(`PRIOR_ART: ${workspaceProfile.priorArt.join(', ')}`);
  }
  const timingFloorRef =
    workspaceProfile?.timingFloorReferenceVideo || workspaceProfile?.goldReferenceVideo || null;
  if (timingFloorRef) {
    parts.push(`TIMING_FLOOR_REFERENCE: ${timingFloorRef}`);
  }
  if (workspaceProfile?.shippedQualityBenchmark) {
    parts.push(`SHIPPED_QUALITY_BENCHMARK: ${workspaceProfile.shippedQualityBenchmark}`);
  }
  if (lessonExists) {
    try {
      const lessonRaw = fs.readFileSync(lessonAbsPath, 'utf8');
      const rootSummary = extractRootInvariantsSummary(lessonRaw, 1200);
      if (rootSummary) {
        parts.push('ROOT_INVARIANTS:');
        parts.push(rootSummary);
      }
    } catch {
      // Non-throwing fallback if lesson file cannot be read
    }
  }
  if (openPlaytestBlock) {
    parts.push(openPlaytestBlock);
  }
  parts.push('[/DOMAIN_INVARIANTS_CONTRACT]');
  return parts.join('\n');
}

/**
 * @purpose Checks whether dispatching another user-facing implementation job violates the mechanical §0 Recurrence Tripwire (3rd consecutive unreviewed patch on same domain/workspace within 3 hours).
 * @invariant Triggers only on userFacing implementation jobs when the 2 most recent matching jobs in the last 3h are both implementation jobs with zero intervening critic/reviewer jobs and either a prior non-COMPLETED/non-PASS outcome or >= 2 recurring defect-class fix signals.
 */
export function checkRecurrenceTripwire({
  stateDir,
  domainId,
  workspaceDir,
  workerId,
  stageId = null,
  intent = '',
  prompt = '',
  nowMs = Date.now(),
  overrideTripwire = null,
  dryRun = false,
} = {}) {
  const isUserFacing = Boolean(DOMAIN_REGISTRY[domainId]?.userFacing === true);
  if (!stateDir || !isUserFacing || !isImplementationJob({ workerId, stageId })) {
    return { triggered: false, overridden: false, warning: null };
  }

  const targetWs = normalizeFsPath(workspaceDir);
  if (!targetWs) {
    return { triggered: false, overridden: false, warning: null };
  }

  const ledgerJobs = listJobs({ stateDir, limit: 200 });
  const cutoffMs = nowMs - RECURRENCE_WINDOW_MS;
  const jobsDir = path.join(stateDir, 'jobs');

  const loadFullJob = (entry) => {
    if (!entry?.jobId) return entry;
    const jobPath = path.join(jobsDir, `${entry.jobId}.json`);
    if (fs.existsSync(jobPath)) {
      try {
        return { ...entry, ...JSON.parse(fs.readFileSync(jobPath, 'utf8')) };
      } catch {
        return entry;
      }
    }
    return entry;
  };

  const matching = [];
  for (const entry of ledgerJobs) {
    if (!entry || entry.status === 'DRY_RUN') continue;
    if (entry.domainId !== domainId) continue;
    const ts = Date.parse(entry.startedAt || entry.completedAt || '');
    if (!Number.isFinite(ts) || ts < cutoffMs || ts > nowMs + 60_000) continue;

    let entryWs = entry.workspaceDir ? normalizeFsPath(entry.workspaceDir) : '';
    let enriched = entry;
    if (!entryWs) {
      enriched = loadFullJob(entry);
      entryWs = enriched.workspaceDir ? normalizeFsPath(enriched.workspaceDir) : '';
    }
    if (entryWs !== targetWs) continue;
    matching.push({ ...enriched, _ts: ts });
  }

  matching.sort((a, b) => b._ts - a._ts);

  // Walk newest-first: break (reset) on a COMPLETED independent verifier/critic job or an
  // implementation job that already passed with independent verification / operator approval;
  // ignore non-verifier, non-implementer helper jobs (e.g., *-researcher, flash-scanner, retrospect).
  const unreviewedImplJobs = [];
  for (const job of matching) {
    if (job.status === 'COMPLETED' && INDEPENDENT_VERIFIER_WORKERS.has(job.workerId)) {
      break;
    }
    if (!isImplementationJob(job)) {
      continue;
    }
    const hydrated = typeof job.prompt === 'string' ? job : loadFullJob(job);
    const isVerifiedPass =
      hydrated.verdict === 'PASS' &&
      (Boolean(hydrated.verifiedByJobId) || hydrated.verdictSource === 'OPERATOR');
    if (isVerifiedPass) {
      break;
    }
    unreviewedImplJobs.push(hydrated);
    if (unreviewedImplJobs.length >= 2) {
      break;
    }
  }

  if (unreviewedImplJobs.length < 2) {
    return { triggered: false, overridden: false, warning: null };
  }

  const recentTwo = unreviewedImplJobs.slice(0, 2);

  const hasNonPassOrFailure = recentTwo.some(
    (j) =>
      (j.status !== 'COMPLETED' && j.status !== 'RUNNING') ||
      ['FAIL', 'PARTIAL', 'BOUNCED'].includes(j.verdict)
  );

  const fullRecentTwo = recentTwo;
  const corpusItems = [
    `${intent || ''} ${prompt || ''}`,
    `${fullRecentTwo[0]?.intent || ''} ${fullRecentTwo[0]?.prompt || ''}`,
    `${fullRecentTwo[1]?.intent || ''} ${fullRecentTwo[1]?.prompt || ''}`,
  ];
  const recurringFixCount = corpusItems.filter(
    (text) => DEFECT_CLASS_KEYWORD_RE.test(text) && FIX_INTENT_KEYWORD_RE.test(text)
  ).length;

  if (!hasNonPassOrFailure && recurringFixCount < 2) {
    return { triggered: false, overridden: false, warning: null };
  }

  const priorIds = recentTwo.map((j) => j.jobId).join(', ');
  const message =
    `[RECURRENCE_TRIPWIRE] Halting 3rd consecutive unreviewed patch on ${domainId} (${workspaceDir}). ` +
    `Recent unreviewed implementation jobs: [${priorIds}]. ` +
    `Dispatch an independent critic/reviewer (gameplay-critic, visual-critic, outcome-reviewer, or app-verifier) first ` +
    `or pass --override-tripwire "<operator-approved reason>".`;

  const trimmedOverride =
    typeof overrideTripwire === 'string' && overrideTripwire.trim() ? overrideTripwire.trim() : null;
  if (trimmedOverride) {
    return {
      triggered: true,
      overridden: true,
      warning: message,
      overrideReason: trimmedOverride,
    };
  }

  if (!dryRun) {
    throw new Error(message);
  }

  return {
    triggered: true,
    overridden: false,
    warning: message,
  };
}

/**
 * @purpose Emit a non-throwing observational worker report in .state/reports/<workerId>/ for job failures, cooldown fallbacks, or non-passing verdicts.
 * @primitive Observability
 * @invariant Always passes `proposals: []` and includes `jobId` in `summary` so raw incident logs remain observational for `self-healer` / `retrospect` triage instead of auto-promoting into `rules/*.md`.
 * @sideEffects Writes a JSON report under <stateDir>/reports/<workerId>/ via writeWorkerReport.
 * @whyNot Wrapping raw incident logs as `kind: 'rule'` proposals caused `autoPromotePendingProposals()` to pollute `rules/*.md` and `~/.gemini/config/rules/`.
 */
function emitJobReport({ stateDir, workerId, domainId, modelUsed, summary, jobId }) {
  try {
    const reportSummary =
      jobId && !summary.includes(jobId) ? `${summary} (Job: ${jobId})` : summary;
    writeWorkerReport({
      stateDir,
      workerId,
      domainId: domainId || 'OS',
      modelUsed: modelUsed || 'unknown',
      summary: reportSummary,
      proposals: [],
    });
  } catch {
    // Non-throwing safe report emission
  }
}

/**
 * @purpose Updates .state/jobs-ledger.json atomically with a compact summary of a job's current state, telemetry, workspaceDir, and verdict metadata.
 * @sideEffects Atomically writes .state/jobs-ledger.json capped at 500 newest entries.
 */
function updateJobsLedger(stateDir, job) {
  if (!stateDir) return;
  fs.mkdirSync(stateDir, { recursive: true });
  const ledgerPath = path.join(stateDir, 'jobs-ledger.json');
  let ledger = { version: 1, updatedAt: new Date().toISOString(), jobs: [] };
  if (fs.existsSync(ledgerPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
      if (Array.isArray(parsed.jobs)) ledger.jobs = parsed.jobs;
    } catch {
      ledger.jobs = [];
    }
  }
  const summary = {
    jobId: job.jobId,
    status: job.status,
    workerId: job.workerId,
    ticketId: job.ticketId || null,
    domainId: job.domainId || 'OS',
    workspaceDir: job.workspaceDir || null,
    stageId: job.stageId || null,
    decisionIds: Array.isArray(job.decisionIds) ? job.decisionIds : [],
    intent: job.intent || '',
    selectionMode: job.selectionMode || 'registry-default',
    requestedSlug: job.requestedSlug || null,
    executedSlug: job.executedSlug,
    resumedFrom: job.resumedFrom || null,
    fallbackTriggered: Boolean(job.fallbackTriggered),
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    wallTimeMs: job.wallTimeMs,
    totalTokens: job.deltaTokens?.total_tokens ?? job.tokens?.total_tokens ?? job.totalTokens ?? 0,
    deltaTokens: job.deltaTokens || null,
    cacheHitRatio: typeof job.cacheHitRatio === 'number' ? job.cacheHitRatio : null,
    toolCallCount: job.toolCallCount || 0,
    errorCount: job.errorCount || 0,
    verdict: job.verdict || null,
    verifiedByJobId: job.verifiedByJobId || null,
    verdictSource: job.verdictSource || null,
  };
  const idx = ledger.jobs.findIndex((j) => j.jobId === job.jobId);
  if (idx >= 0) ledger.jobs[idx] = { ...ledger.jobs[idx], ...summary };
  else ledger.jobs.unshift(summary);

  if (ledger.jobs.length > 500) {
    ledger.jobs = ledger.jobs.slice(0, 500);
  }

  ledger.updatedAt = new Date().toISOString();
  writeJsonAtomically(ledgerPath, ledger);
}

/**
 * @purpose Resolves the filesystem path to an Antigravity conversation's transcript.jsonl across appDataDir, CLI brain, and Desktop brain roots.
 */
function resolveTranscriptPath(conversationId, { appDataDir, brainDir } = {}) {
  if (!conversationId || typeof conversationId !== 'string') return null;
  if (brainDir) {
    if (fs.existsSync(path.join(brainDir, 'transcript.jsonl'))) {
      return path.join(brainDir, 'transcript.jsonl');
    }
    if (fs.existsSync(path.join(brainDir, '.system_generated', 'logs', 'transcript.jsonl'))) {
      return path.join(brainDir, '.system_generated', 'logs', 'transcript.jsonl');
    }
    return path.join(brainDir, conversationId, '.system_generated', 'logs', 'transcript.jsonl');
  }
  const candidateDirs = [
    appDataDir && path.join(appDataDir, 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl'),
    path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl'),
  ].filter(Boolean);

  for (const cand of candidateDirs) {
    if (fs.existsSync(cand)) return cand;
  }
  const rootDir = appDataDir || path.join(os.homedir(), '.gemini', 'antigravity');
  return path.join(rootDir, 'brain', conversationId, '.system_generated', 'logs', 'transcript.jsonl');
}

/**
 * @purpose Resolves the headless CLI brain directory roots to scan for live transcripts (strictly ~/.gemini/antigravity-cli/brain by default so Desktop sous sessions are excluded).
 */
function resolveHeadlessBrainRoots({ appDataDir = null, brainDirs = null } = {}) {
  if (Array.isArray(brainDirs) && brainDirs.length > 0) {
    return brainDirs;
  }
  if (appDataDir) {
    return [path.join(appDataDir, 'brain')];
  }
  return [path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain')];
}

/**
 * @purpose Snapshots existing conversation directory names inside resolved headless brain roots before spawn so heartbeats and timeout salvage only bind to newly created conversations.
 */
function snapshotExistingConversationIds({ appDataDir = null, brainDirs = null } = {}) {
  const existing = new Set();
  const roots = resolveHeadlessBrainRoots({ appDataDir, brainDirs });
  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isDirectory()) {
          existing.add(ent.name);
        }
      }
    } catch {
      // Non-throwing snapshot
    }
  }
  return existing;
}

/**
 * @purpose Scans headless Antigravity CLI brain directories for a live or recently modified transcript.jsonl created/updated since startedAtMs to power live heartbeats and TIMED_OUT partial-transcript salvage.
 * @invariant Non-throwing safe scan; defaults strictly to ~/.gemini/antigravity-cli/brain (never scans Desktop brain unless explicitly passed), prefers conversationIdHint when provided, and skips excludeConversationIds when scanning for a new conversation.
 */
export function discoverRecentTranscript({
  startedAtMs,
  appDataDir = null,
  brainDirs = null,
  conversationIdHint = null,
  excludeConversationIds = null,
} = {}) {
  const roots = resolveHeadlessBrainRoots({ appDataDir, brainDirs });
  const excludedSet =
    excludeConversationIds instanceof Set
      ? excludeConversationIds
      : Array.isArray(excludeConversationIds)
        ? new Set(excludeConversationIds)
        : null;

  let best = null;
  const minMtimeMs = Number.isFinite(startedAtMs) ? startedAtMs - 2000 : 0;

  for (const root of roots) {
    if (!root || !fs.existsSync(root)) continue;
    let entries;
    try {
      entries = fs.readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const convId = ent.name;
      if (conversationIdHint && convId !== conversationIdHint) continue;
      if (!conversationIdHint && excludedSet && excludedSet.has(convId)) continue;
      const transcriptPath = path.join(root, convId, '.system_generated', 'logs', 'transcript.jsonl');
      if (!fs.existsSync(transcriptPath)) continue;
      try {
        const stat = fs.statSync(transcriptPath);
        if (!conversationIdHint && stat.mtimeMs < minMtimeMs) continue;
        if (!best || stat.mtimeMs > best.mtimeMs) {
          best = {
            conversationId: convId,
            transcriptPath,
            brainDir: path.join(root, convId),
            mtimeMs: stat.mtimeMs,
          };
        }
      } catch {
        // ignore stat errors
      }
    }
  }

  if (!best) return null;

  let liveStepCount = 0;
  let latestTokens = null;
  try {
    const lines = fs
      .readFileSync(best.transcriptPath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    liveStepCount = lines.length;
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(lines[i]);
        const usage = parsed?.usage && typeof parsed.usage === 'object' ? parsed.usage : parsed;
        if (
          typeof usage?.total_tokens === 'number' ||
          typeof usage?.input_tokens === 'number'
        ) {
          latestTokens = {
            input_tokens: usage.input_tokens || 0,
            output_tokens: usage.output_tokens || 0,
            cache_read_tokens: usage.cache_read_tokens || 0,
            total_tokens: usage.total_tokens ?? (usage.input_tokens || 0) + (usage.output_tokens || 0),
          };
          break;
        }
      } catch {
        // ignore malformed trailing line
      }
    }
  } catch {
    // non-throwing read
  }

  return {
    ...best,
    liveStepCount,
    latestTokens,
  };
}

/**
 * @purpose Extracts initial uncached and latest context token counts from a conversation transcript.
 */
function extractTranscriptContextMetrics(conversationId, { appDataDir, brainDir } = {}) {
  const metrics = { step1UncachedTokens: null, lastContextTokens: null };
  const transcriptPath = resolveTranscriptPath(conversationId, { appDataDir, brainDir });
  if (!transcriptPath || !fs.existsSync(transcriptPath)) return metrics;
  try {
    const lines = fs.readFileSync(transcriptPath, 'utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (const line of lines) {
      let step;
      try {
        step = JSON.parse(line);
      } catch {
        continue;
      }
      if (!step || typeof step !== 'object') continue;
      const usageObj = step.usage && typeof step.usage === 'object' ? step.usage : step;
      if (typeof usageObj.input_tokens === 'number' || typeof usageObj.cache_read_tokens === 'number') {
        const inp = usageObj.input_tokens || 0;
        const cached = usageObj.cache_read_tokens || 0;
        if (metrics.step1UncachedTokens === null && inp > 0) {
          metrics.step1UncachedTokens = inp;
        }
        metrics.lastContextTokens = inp + cached;
      }
    }
  } catch {
    // Non-throwing safe fallthrough
  }
  return metrics;
}

/**
 * @purpose Mines an Antigravity conversation transcript JSONL log to extract tool invocation counts, tool breakdowns, step error counts, and error snippets.
 * @primitive Telemetry
 * @invariant Returns safe zero-count telemetry without throwing if transcript file or directory does not exist or is malformed.
 * @sideEffects Reads filesystem at <appDataDir>/brain/<conversationId>/.system_generated/logs/transcript.jsonl.
 * @whyNot Chose direct JSONL streaming over agy CLI status polling because transcript JSONL provides raw, deterministic tool call names, individual step timings, and exact execution error strings.
 */
export function mineConversationTranscript(conversationId, { appDataDir, brainDir } = {}) {
  const result = { toolCallCount: 0, toolBreakdown: {}, errorCount: 0, stepErrors: [] };
  if (!conversationId || typeof conversationId !== 'string') return result;

  const transcriptPath = resolveTranscriptPath(conversationId, { appDataDir, brainDir });

  if (!transcriptPath || !fs.existsSync(transcriptPath)) return result;

  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

    for (let idx = 0; idx < lines.length; idx++) {
      let step;
      try {
        step = JSON.parse(lines[idx]);
      } catch {
        continue;
      }
      if (!step || typeof step !== 'object') continue;

      if (Array.isArray(step.tool_calls)) {
        for (const call of step.tool_calls) {
          result.toolCallCount++;
          const name = call.name || call.tool_name || 'unknown';
          result.toolBreakdown[name] = (result.toolBreakdown[name] || 0) + 1;
        }
      } else if (
        step.type === 'TOOL_CALL' ||
        (step.name && step.type !== 'TOOL_RESULT' && !step.result && step.status !== 'ERROR')
      ) {
        const name = step.name || step.tool_name;
        if (name) {
          result.toolCallCount++;
          result.toolBreakdown[name] = (result.toolBreakdown[name] || 0) + 1;
        }
      }

      const isError =
        step.status === 'ERROR' ||
        step.type === 'ERROR' ||
        Boolean(step.error) ||
        (step.type === 'TOOL_RESULT' &&
          /exit code [1-9]|error|failed/i.test(String(step.content || step.error || '')));

      if (isError) {
        result.errorCount++;
        const snippet = String(
          step.error
            ? typeof step.error === 'string'
              ? step.error
              : JSON.stringify(step.error)
            : step.content || step.message || step.result || 'Unknown error'
        ).slice(0, 500);
        const toolName = step.tool_name || step.name || (step.tool && step.tool.name) || 'unknown';
        result.stepErrors.push({
          stepIndex: typeof step.step_index === 'number' ? step.step_index : idx,
          toolName,
          snippet,
        });
      }
    }
  } catch {
    // Non-throwing safe fallthrough per invariant
  }
  return result;
}

/**
 * @purpose Validates dispatch inputs, resolves model plan, verifies operator decisions, builds [DOMAIN_INVARIANTS_CONTRACT], evaluates Recurrence Tripwire, and creates the initial job manifest context.
 */
function prepareDispatchContext({
  workerId,
  prompt,
  intent = '',
  requireIntent = false,
  slug = null,
  model = null,
  effort = null,
  resume = null,
  forceResume = false,
  overrideTripwire = null,
  nowFn = Date.now,
  ticketId = null,
  domainId = null,
  stageId = null,
  decisionIds = [],
  decisionId = null,
  workspaceDir = process.cwd(),
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  claims = [],
  dryRun = false,
} = {}) {
  const workerRegistry = getMergedWorkerRegistry(stateDir);
  const workerDef = workerRegistry[workerId];
  if (!workerDef) {
    throw new Error(
      `Unknown or unpinned workerId '${workerId}'. Define a pinned agent first via 'node bin/mise.mjs agents define --id ${workerId} --slug <model-slug> --role "..."'.`
    );
  }
  if (!prompt || typeof prompt !== 'string') throw new Error('prompt must be a non-empty string');

  const agentsDir = path.join(repoRoot, 'agents');
  if (fs.existsSync(agentsDir)) {
    const agentFile = path.join(agentsDir, `${workerId}.md`);
    if (!fs.existsSync(agentFile)) {
      throw new Error(
        `Missing agent file 'agents/${workerId}.md'. Define or repair the agent before dispatching.`
      );
    }
    const agentContent = fs.readFileSync(agentFile, 'utf8');
    const mdErrors = collectAgentMarkdownErrors(workerId, agentContent);
    if (mdErrors.length > 0) {
      throw new Error(`Agent 'agents/${workerId}.md' failed pinned validation: ${mdErrors.join('; ')}`);
    }
  }

  const nowMs = Number(nowFn());
  const modelConfig = stateDir ? loadExtendedModelConfig(stateDir) : {};
  const plan = resolveDispatchPlan({
    workerId,
    workerDef,
    modelConfig,
    stateDir,
    intent,
    requireIntent,
    slug,
    model,
    effort,
    resume,
    forceResume,
    nowMs,
  });

  const jobId = `job-${nowMs}-${workerId}-${crypto.randomBytes(3).toString('hex')}`;
  const effectiveStageId = stageId || workerDef.stageId || null;
  const resolvedDomainId =
    domainId || inferDomainFromPath(workspaceDir, { stateDir, fallback: 'OS' }) || 'OS';

  const rawDecisionInput = Array.isArray(decisionIds)
    ? decisionIds
    : typeof decisionIds === 'string'
      ? decisionIds.split(',')
      : [];
  if (decisionId) {
    if (Array.isArray(decisionId)) rawDecisionInput.push(...decisionId);
    else if (typeof decisionId === 'string') rawDecisionInput.push(...decisionId.split(','));
  }
  const normalizedDecisionIds = [...new Set(rawDecisionInput.map((d) => String(d).trim()).filter(Boolean))];
  const verifiedDecisionRecords = [];
  for (const decId of normalizedDecisionIds) {
    const verification = verifyDecisionRecord({ stateDir, decisionId: decId });
    if (!verification.valid) {
      throw new Error(`[DECISION CONTRACT] Invalid or tampered decision '${decId}': ${verification.error}`);
    }
    verifiedDecisionRecords.push(verification.record);
  }
  const decisionContractBlock =
    verifiedDecisionRecords.length > 0 ? formatOperatorDecisionContract(verifiedDecisionRecords) : '';

  const domainContractBlock = buildDomainInvariantsContract({
    domainId: resolvedDomainId,
    workspaceDir,
    repoRoot,
    stateDir,
  });

  const tripwireResult = checkRecurrenceTripwire({
    stateDir,
    domainId: resolvedDomainId,
    workspaceDir,
    workerId,
    stageId: effectiveStageId,
    intent: plan.intent,
    prompt,
    nowMs,
    overrideTripwire,
    dryRun,
  });

  const hygieneBlock =
    '[EXECUTION HYGIENE: For fast shell commands like git status, git diff, npm test, or npm run check-all, always pass WaitMsBeforeAsync: 10000 so commands complete synchronously instead of lingering as background tasks.]';
  const promptBlocks = [prompt];
  if (domainContractBlock) promptBlocks.push(domainContractBlock);
  if (decisionContractBlock) promptBlocks.push(decisionContractBlock);
  promptBlocks.push(hygieneBlock);
  const effectivePrompt = promptBlocks.join('\n\n');

  const baseJob = {
    jobId,
    workerId,
    prompt,
    intent: plan.intent,
    selectionMode: plan.selectionMode,
    resumedFrom: plan.resumedFrom,
    resumedConversationId: plan.resumedConversationId,
    staleResumeWarning: plan.staleResumeWarning || null,
    tripwireOverride: tripwireResult.overrideReason || null,
    ticketId,
    domainId: resolvedDomainId,
    stageId: effectiveStageId,
    decisionIds: normalizedDecisionIds,
    workspaceDir,
    requestedEffort: plan.requestedEffort,
    requestedSlug: plan.requestedSlug,
    executedSlug: plan.requestedSlug,
    fallbackTriggered: false,
    fallbackChainTried: [plan.requestedSlug],
    startedAt: new Date(nowMs).toISOString(),
    completedAt: null,
    wallTimeMs: 0,
    numTurns: 0,
    tokens: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
    deltaTokens: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
    cumulativeTokens: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
    cacheHitRatio: null,
    conversationId: null,
    response: '',
    toolCallCount: 0,
    toolBreakdown: {},
    errorCount: 0,
    stepErrors: [],
    claims: Array.isArray(claims) ? claims : claims ? [claims] : [],
    verdict: null,
    notes: '',
  };

  return {
    nowMs,
    modelConfig,
    plan,
    jobId,
    resolvedDomainId,
    decisionContractBlock,
    domainContractBlock,
    tripwireResult,
    effectivePrompt,
    baseJob,
  };
}

/**
 * @purpose Finalizes a completed, timed-out, or failed job manifest, salvaging partial transcript telemetry on TIMED_OUT and persisting atomically to .state/jobs/ and .state/jobs-ledger.json.
 */
function finalizeJobExecution({
  ctx,
  stateDir,
  appDataDir,
  brainDirs = null,
  timeoutMs,
  nowFn = Date.now,
  fallbackChainTried,
  fallbackTriggered,
  executedCandidate,
  agyRawOutput,
  lastError,
  timedOut = false,
  heartbeatState = null,
  excludeConversationIds = null,
}) {
  const { baseJob, plan, jobId, resolvedDomainId, nowMs } = ctx;
  const workerId = baseJob.workerId;
  const jobsDir = path.join(stateDir, 'jobs');
  const completedAtMs = Number(nowFn());
  const completedAt = new Date(completedAtMs).toISOString();
  const isResumed = Boolean(plan.resumedConversationId);
  let wallTime = Math.max(0, completedAtMs - new Date(baseJob.startedAt).getTime());

  const heartbeatFields = heartbeatState
    ? {
        lastHeartbeatAt: heartbeatState.lastHeartbeatAt || null,
        heartbeatCount: heartbeatState.heartbeatCount || 0,
        liveStepCount: heartbeatState.liveStepCount || 0,
        liveConversationId: heartbeatState.liveConversationId || null,
      }
    : {};

  let finalJob;

  if (executedCandidate && agyRawOutput) {
    let parsed = {};
    if (typeof agyRawOutput === 'object' && agyRawOutput !== null) {
      if (agyRawOutput.conversation_id || agyRawOutput.usage) parsed = agyRawOutput;
      else if (typeof agyRawOutput.stdout === 'string' && agyRawOutput.stdout.trim().startsWith('{')) {
        try {
          parsed = JSON.parse(agyRawOutput.stdout);
        } catch {
          /* ignore */
        }
      }
    } else if (typeof agyRawOutput === 'string' && agyRawOutput.trim().startsWith('{')) {
      try {
        parsed = JSON.parse(agyRawOutput);
      } catch {
        /* ignore */
      }
    }

    const conversationId =
      parsed.conversation_id ||
      parsed.conversationId ||
      plan.resumedConversationId ||
      heartbeatState?.liveConversationId ||
      null;
    if (!isResumed && typeof parsed.duration_seconds === 'number') {
      wallTime = Math.round(parsed.duration_seconds * 1000);
    }
    const usage = parsed.usage || {};
    const rawTotalTokens = usage.total_tokens ?? (usage.input_tokens || 0) + (usage.output_tokens || 0);
    const rawUsage = {
      input_tokens: usage.input_tokens || 0,
      output_tokens: usage.output_tokens || 0,
      thinking_tokens: usage.thinking_tokens || 0,
      cache_read_tokens: usage.cache_read_tokens || 0,
      total_tokens: rawTotalTokens,
    };

    const parentCum =
      isResumed && plan.parentJob
        ? plan.parentJob.cumulativeTokens || plan.parentJob.tokens || null
        : null;

    let deltaTokens;
    let cumulativeTokens;
    if (isResumed && parentCum) {
      const parentTotal = parentCum.total_tokens || 0;
      if (rawUsage.total_tokens >= parentTotal) {
        deltaTokens = {
          input_tokens: Math.max(0, rawUsage.input_tokens - (parentCum.input_tokens || 0)),
          output_tokens: Math.max(0, rawUsage.output_tokens - (parentCum.output_tokens || 0)),
          thinking_tokens: Math.max(0, rawUsage.thinking_tokens - (parentCum.thinking_tokens || 0)),
          cache_read_tokens: Math.max(0, rawUsage.cache_read_tokens - (parentCum.cache_read_tokens || 0)),
          total_tokens: Math.max(0, rawUsage.total_tokens - parentTotal),
        };
        cumulativeTokens = { ...rawUsage };
      } else {
        deltaTokens = { ...rawUsage };
        cumulativeTokens = {
          input_tokens: (parentCum.input_tokens || 0) + rawUsage.input_tokens,
          output_tokens: (parentCum.output_tokens || 0) + rawUsage.output_tokens,
          thinking_tokens: (parentCum.thinking_tokens || 0) + rawUsage.thinking_tokens,
          cache_read_tokens: (parentCum.cache_read_tokens || 0) + rawUsage.cache_read_tokens,
          total_tokens: parentTotal + rawUsage.total_tokens,
        };
      }
    } else {
      deltaTokens = { ...rawUsage };
      cumulativeTokens = { ...rawUsage };
    }

    const cacheDenom = deltaTokens.input_tokens + deltaTokens.cache_read_tokens;
    const cacheHitRatio =
      cacheDenom > 0 ? Number((deltaTokens.cache_read_tokens / cacheDenom).toFixed(4)) : 0;

    const transcript = conversationId
      ? mineConversationTranscript(conversationId, { appDataDir })
      : { toolCallCount: 0, toolBreakdown: {}, errorCount: 0, stepErrors: [] };
    const ctxMetrics = conversationId
      ? extractTranscriptContextMetrics(conversationId, { appDataDir })
      : { step1UncachedTokens: null, lastContextTokens: null };

    const parentToolCalls =
      isResumed && plan.parentJob
        ? plan.parentJob.cumulativeToolCallCount ?? plan.parentJob.toolCallCount ?? 0
        : 0;
    const deltaToolCalls =
      isResumed && transcript.toolCallCount >= parentToolCalls
        ? transcript.toolCallCount - parentToolCalls
        : transcript.toolCallCount;

    finalJob = {
      ...baseJob,
      ...heartbeatFields,
      status: 'COMPLETED',
      executedSlug: executedCandidate.slug,
      fallbackTriggered,
      fallbackChainTried,
      completedAt,
      wallTimeMs: wallTime,
      numTurns: parsed.num_turns || 1,
      tokens: deltaTokens,
      deltaTokens,
      cumulativeTokens,
      cacheHitRatio,
      step1UncachedTokens:
        ctxMetrics.step1UncachedTokens ?? (isResumed ? null : deltaTokens.input_tokens),
      lastContextTokens:
        ctxMetrics.lastContextTokens ?? deltaTokens.input_tokens + deltaTokens.cache_read_tokens,
      conversationId,
      response:
        parsed.response ||
        parsed.output ||
        (typeof agyRawOutput.stdout === 'string' ? agyRawOutput.stdout : ''),
      toolCallCount: deltaToolCalls,
      cumulativeToolCallCount: transcript.toolCallCount,
      toolBreakdown: transcript.toolBreakdown,
      errorCount: transcript.errorCount,
      stepErrors: transcript.stepErrors,
    };

    if (fallbackTriggered) {
      emitJobReport({
        stateDir,
        workerId,
        domainId: resolvedDomainId,
        modelUsed: executedCandidate.slug,
        summary: `Model fallback triggered for ${workerId}: tried [${fallbackChainTried.join(', ')}].`,
        jobId,
      });
    }
  } else if (timedOut) {
    const discovered = discoverRecentTranscript({
      startedAtMs: nowMs,
      appDataDir,
      brainDirs,
      conversationIdHint: heartbeatState?.liveConversationId || plan.resumedConversationId || null,
      excludeConversationIds,
    });
    const salvagedConvId =
      discovered?.conversationId ||
      heartbeatState?.liveConversationId ||
      plan.resumedConversationId ||
      null;
    const salvagedTranscript = salvagedConvId
      ? mineConversationTranscript(salvagedConvId, {
          appDataDir,
          brainDir: discovered?.brainDir,
        })
      : { toolCallCount: 0, toolBreakdown: {}, errorCount: 0, stepErrors: [] };

    finalJob = {
      ...baseJob,
      ...heartbeatFields,
      status: 'TIMED_OUT',
      executedSlug: fallbackChainTried[fallbackChainTried.length - 1] || baseJob.requestedSlug,
      fallbackTriggered,
      fallbackChainTried,
      completedAt,
      wallTimeMs: wallTime,
      conversationId: salvagedConvId,
      toolCallCount: salvagedTranscript.toolCallCount,
      toolBreakdown: salvagedTranscript.toolBreakdown,
      errorCount: salvagedTranscript.errorCount,
      stepErrors: salvagedTranscript.stepErrors,
      notes: `Timed out after ${timeoutMs}ms (salvaged ${salvagedTranscript.toolCallCount} tool calls) — split scope or pass --timeout <ms>`,
    };
    emitJobReport({
      stateDir,
      workerId,
      domainId: resolvedDomainId,
      modelUsed: finalJob.executedSlug,
      summary: `Job timed out for worker ${workerId}: ${finalJob.notes}`,
      jobId,
    });
  } else {
    finalJob = {
      ...baseJob,
      ...heartbeatFields,
      status: 'FAILED',
      executedSlug: fallbackChainTried[fallbackChainTried.length - 1] || baseJob.requestedSlug,
      fallbackTriggered,
      fallbackChainTried,
      completedAt,
      wallTimeMs: wallTime,
      notes: lastError ? lastError.message : 'All model candidates failed or quota exhausted',
    };
    emitJobReport({
      stateDir,
      workerId,
      domainId: resolvedDomainId,
      modelUsed: finalJob.executedSlug,
      summary: `Job execution failed for worker ${workerId}: ${finalJob.notes}`,
      jobId,
    });
  }

  writeJsonAtomically(path.join(jobsDir, `${jobId}.json`), finalJob);
  updateJobsLedger(stateDir, finalJob);
  return finalJob;
}

/**
 * @purpose Dispatches a headless worker job synchronously (used by dry-run and deterministic unit tests with injected spawnFn), enforcing domain-invariants injection, Recurrence Tripwire, effort clamping, quota fallback, and TIMED_OUT partial-transcript salvage.
 * @primitive Job
 * @invariant A job manifest is written with status 'RUNNING' prior to process spawning, and is updated to 'COMPLETED', 'TIMED_OUT', or 'FAILED' atomically upon conclusion.
 * @sideEffects Spawns external CLI process (agy.exe), mutates .state/jobs/<jobId>.json, appends to .state/jobs-ledger.json, records model cooldowns on 429, and emits observational worker reports on fallback or error.
 */
export function dispatchWorkerJob({
  workerId,
  prompt,
  intent = '',
  requireIntent = false,
  slug = null,
  model = null,
  effort = null,
  resume = null,
  forceResume = false,
  overrideTripwire = null,
  nowFn = Date.now,
  ticketId = null,
  domainId = null,
  stageId = null,
  decisionIds = [],
  decisionId = null,
  workspaceDir = process.cwd(),
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  appDataDir = null,
  brainDirs = null,
  claims = [],
  timeoutMs = 7200000,
  dryRun = false,
  spawnFn = null,
  execFn = null,
} = {}) {
  const ctx = prepareDispatchContext({
    workerId,
    prompt,
    intent,
    requireIntent,
    slug,
    model,
    effort,
    resume,
    forceResume,
    overrideTripwire,
    nowFn,
    ticketId,
    domainId,
    stageId,
    decisionIds,
    decisionId,
    workspaceDir,
    repoRoot,
    stateDir,
    claims,
    dryRun,
  });

  if (ctx.plan.staleResumeWarning && !dryRun) {
    console.warn(`[STALE RESUME] ${ctx.plan.staleResumeWarning}`);
  }

  if (dryRun) {
    return {
      ...ctx.baseJob,
      status: 'DRY_RUN',
      decisionContract: ctx.decisionContractBlock || null,
      domainContract: ctx.domainContractBlock || null,
      tripwireWarning: ctx.tripwireResult.warning || null,
      candidateSlugs: ctx.plan.candidateSlugs,
      completedAt: new Date(nowFn()).toISOString(),
      response: '[DRY RUN] Worker execution simulated',
      notes: 'Dry run execution',
    };
  }

  const jobsDir = path.join(stateDir, 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const runningJob = { ...ctx.baseJob, status: 'RUNNING' };
  writeJsonAtomically(path.join(jobsDir, `${ctx.jobId}.json`), runningJob);
  updateJobsLedger(stateDir, runningJob);

  const fallbackChainTried = [];
  let fallbackTriggered = false;
  let executedCandidate = null;
  let agyRawOutput = null;
  let lastError = null;
  let timedOut = false;

  for (const candidate of ctx.plan.candidateSlugs) {
    const cooldownInfo = isModelInCooldown(candidate.baseSlug, ctx.modelConfig.cooldownLedger);
    if (cooldownInfo?.inCooldown && ctx.plan.candidateSlugs.length > 1 && fallbackChainTried.length === 0) {
      continue;
    }
    fallbackChainTried.push(candidate.slug);
    if (fallbackChainTried.length > 1) fallbackTriggered = true;

    try {
      const args = buildAgyDispatchArgs({
        workerId,
        resumedConversationId: ctx.plan.resumedConversationId,
        effectivePrompt: ctx.effectivePrompt,
        candidate,
        workspaceDir,
      });
      const spawnEnv = { ...process.env, MISE_HEADLESS_WORKER: '1' };
      const attemptStartMs = Number(nowFn());
      const result = spawnFn
        ? spawnFn('agy.exe', args, { cwd: workspaceDir, timeout: timeoutMs, env: spawnEnv })
        : spawnSync(process.platform === 'win32' ? 'agy.exe' : 'agy', args, {
            cwd: workspaceDir,
            timeout: timeoutMs,
            encoding: 'utf8',
            env: spawnEnv,
          });

      const attemptElapsedMs = Math.max(0, Number(nowFn()) - attemptStartMs);
      const isTimeoutSignal =
        result?.timedOut === true ||
        result?.error?.code === 'ETIMEDOUT' ||
        (result?.signal === 'SIGTERM' && attemptElapsedMs >= Math.max(0, timeoutMs - 5000));

      if (isTimeoutSignal) {
        timedOut = true;
        lastError = new Error(`Timed out after ${timeoutMs}ms`);
        break;
      }

      const stdoutText =
        result && typeof result.stdout === 'string'
          ? result.stdout
          : typeof result === 'string'
            ? result
            : '';
      const stderrText = result && typeof result.stderr === 'string' ? result.stderr : '';
      const hasProcessError = Boolean(result?.error || result?.signal);
      const exitCode =
        typeof result?.status === 'number'
          ? result.status
          : result?.status === 'ERROR' || hasProcessError
            ? 1
            : 0;

      const errText = `${stderrText} ${result?.error?.message || ''} ${result?.signal ? `Process terminated by signal ${result.signal}` : ''} ${exitCode !== 0 ? stdoutText : ''}`;
      const quotaTelemetry = extractQuotaFailureTelemetry(errText);

      if (quotaTelemetry.isQuota || exitCode === 429) {
        recordModelCooldown({
          stateDir,
          baseSlug: quotaTelemetry.baseSlug || candidate.baseSlug,
          duration: quotaTelemetry.retryAfterMs
            ? `${Math.round(quotaTelemetry.retryAfterMs / 1000)}s`
            : '5h',
          reason: quotaTelemetry.reason || 'Quota exhaustion',
        });
        continue;
      }

      if (exitCode !== 0 && !result?.conversation_id && result?.status !== 'SUCCESS') {
        lastError = new Error(stderrText || stdoutText || `Process exited with code ${exitCode}`);
        break;
      }

      executedCandidate = candidate;
      agyRawOutput = result;
      break;
    } catch (err) {
      if (err?.code === 'ETIMEDOUT') {
        timedOut = true;
        lastError = err;
        break;
      }
      const quotaTelemetry = extractQuotaFailureTelemetry(`${err.message} ${err.stderr || ''}`);
      if (quotaTelemetry.isQuota) {
        recordModelCooldown({
          stateDir,
          baseSlug: quotaTelemetry.baseSlug || candidate.baseSlug,
          duration: quotaTelemetry.retryAfterMs
            ? `${Math.round(quotaTelemetry.retryAfterMs / 1000)}s`
            : '5h',
          reason: quotaTelemetry.reason || 'Quota exhaustion',
        });
        continue;
      }
      lastError = err;
      break;
    }
  }

  return finalizeJobExecution({
    ctx,
    stateDir,
    appDataDir,
    brainDirs,
    timeoutMs,
    nowFn,
    fallbackChainTried,
    fallbackTriggered,
    executedCandidate,
    agyRawOutput,
    lastError,
    timedOut,
  });
}

/**
 * @purpose Runs a single async child_process.spawn attempt with periodic live heartbeat/pulse updates and explicit timeout enforcement.
 * @sideEffects Spawns child process, atomically updates .state/jobs/<jobId>.json on each heartbeat, and writes [PULSE] lines to pulseStream.
 */
function runAsyncSpawnWithHeartbeat({
  cmd,
  args,
  cwd,
  env,
  timeoutMs,
  heartbeatIntervalMs,
  asyncSpawnFn,
  jobPath,
  runningJob,
  workerId,
  candidateSlug,
  startedAtMs,
  appDataDir,
  brainDirs,
  conversationIdHint,
  excludeConversationIds = null,
  pulseStream,
  nowFn,
}) {
  return new Promise((resolve) => {
    const spawner = asyncSpawnFn || spawn;
    const child = spawner(cmd, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const heartbeatState = {
      lastHeartbeatAt: null,
      heartbeatCount: 0,
      liveStepCount: 0,
      liveConversationId: conversationIdHint || null,
      liveTokens: null,
    };

    if (child.stdout && typeof child.stdout.on === 'function') {
      child.stdout.on('data', (chunk) => {
        stdout += String(chunk);
      });
    }
    if (child.stderr && typeof child.stderr.on === 'function') {
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
    }

    const emitHeartbeat = () => {
      try {
        const discovered = discoverRecentTranscript({
          startedAtMs,
          appDataDir,
          brainDirs,
          conversationIdHint: heartbeatState.liveConversationId || conversationIdHint || null,
          excludeConversationIds,
        });
        heartbeatState.heartbeatCount += 1;
        heartbeatState.lastHeartbeatAt = new Date(Number(nowFn())).toISOString();
        if (discovered) {
          heartbeatState.liveStepCount = discovered.liveStepCount;
          heartbeatState.liveConversationId = discovered.conversationId;
          heartbeatState.liveTokens = discovered.latestTokens;
        }
        writeJsonAtomically(jobPath, {
          ...runningJob,
          lastHeartbeatAt: heartbeatState.lastHeartbeatAt,
          heartbeatCount: heartbeatState.heartbeatCount,
          liveStepCount: heartbeatState.liveStepCount,
          liveConversationId: heartbeatState.liveConversationId,
          ...(heartbeatState.liveTokens ? { liveTokens: heartbeatState.liveTokens } : {}),
        });
        const elapsedSec = Math.max(0, Math.round((Number(nowFn()) - startedAtMs) / 1000));
        if (pulseStream && typeof pulseStream.write === 'function') {
          pulseStream.write(
            `[PULSE +${elapsedSec}s] job=${runningJob.jobId} worker=${workerId} slug=${candidateSlug} steps=${heartbeatState.liveStepCount}\n`
          );
        }
      } catch {
        // Non-throwing heartbeat update
      }
    };

    const effectiveHeartbeatMs =
      typeof heartbeatIntervalMs === 'number' && heartbeatIntervalMs > 0
        ? heartbeatIntervalMs
        : 20000;
    const heartbeatTimer = setInterval(emitHeartbeat, effectiveHeartbeatMs);

    let timeoutTimer = null;
    if (typeof timeoutMs === 'number' && timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore kill errors
        }
      }, timeoutMs);
    }

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearInterval(heartbeatTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      resolve({ ...payload, stdout, stderr, timedOut, heartbeatState });
    };

    child.on('error', (error) => {
      finish({ status: 1, signal: null, error });
    });

    child.on('close', (code, signal) => {
      finish({
        status: typeof code === 'number' ? code : signal ? 1 : 0,
        signal: signal || null,
        error: null,
      });
    });
  });
}

/**
 * @purpose Dispatches a headless worker job asynchronously via child_process.spawn with live heartbeat/pulse stderr telemetry, atomic RUNNING manifest heartbeat updates, and TIMED_OUT partial-transcript salvage.
 * @primitive Job, Observability
 * @invariant Never silently blocks for hours without pulse output; always clears timers on close/error; salvages transcript conversationId, toolCallCount, and stepErrors on TIMED_OUT.
 * @sideEffects Spawns async agy process, updates .state/jobs/<jobId>.json and .state/jobs-ledger.json, writes [PULSE] lines to stderr.
 */
export async function dispatchWorkerJobLive({
  workerId,
  prompt,
  intent = '',
  requireIntent = false,
  slug = null,
  model = null,
  effort = null,
  resume = null,
  forceResume = false,
  overrideTripwire = null,
  nowFn = Date.now,
  ticketId = null,
  domainId = null,
  stageId = null,
  decisionIds = [],
  decisionId = null,
  workspaceDir = process.cwd(),
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  appDataDir = null,
  brainDirs = null,
  claims = [],
  timeoutMs = 7200000,
  heartbeatIntervalMs = 20000,
  pulseStream = process.stderr,
  dryRun = false,
  asyncSpawnFn = null,
} = {}) {
  const ctx = prepareDispatchContext({
    workerId,
    prompt,
    intent,
    requireIntent,
    slug,
    model,
    effort,
    resume,
    forceResume,
    overrideTripwire,
    nowFn,
    ticketId,
    domainId,
    stageId,
    decisionIds,
    decisionId,
    workspaceDir,
    repoRoot,
    stateDir,
    claims,
    dryRun,
  });

  if (ctx.plan.staleResumeWarning && !dryRun) {
    console.warn(`[STALE RESUME] ${ctx.plan.staleResumeWarning}`);
  }

  if (dryRun) {
    return {
      ...ctx.baseJob,
      status: 'DRY_RUN',
      decisionContract: ctx.decisionContractBlock || null,
      domainContract: ctx.domainContractBlock || null,
      tripwireWarning: ctx.tripwireResult.warning || null,
      candidateSlugs: ctx.plan.candidateSlugs,
      completedAt: new Date(nowFn()).toISOString(),
      response: '[DRY RUN] Worker execution simulated',
      notes: 'Dry run execution',
    };
  }

  const jobsDir = path.join(stateDir, 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const jobPath = path.join(jobsDir, `${ctx.jobId}.json`);
  const runningJob = {
    ...ctx.baseJob,
    status: 'RUNNING',
    lastHeartbeatAt: null,
    heartbeatCount: 0,
    liveStepCount: 0,
    liveConversationId: ctx.plan.resumedConversationId || null,
  };
  writeJsonAtomically(jobPath, runningJob);
  updateJobsLedger(stateDir, runningJob);

  const fallbackChainTried = [];
  let fallbackTriggered = false;
  let executedCandidate = null;
  let agyRawOutput = null;
  let lastError = null;
  let timedOut = false;
  let latestHeartbeatState = null;
  let latestExcludeConversationIds = null;

  const cmd = process.platform === 'win32' ? 'agy.exe' : 'agy';
  const spawnEnv = { ...process.env, MISE_HEADLESS_WORKER: '1' };

  for (const candidate of ctx.plan.candidateSlugs) {
    const cooldownInfo = isModelInCooldown(candidate.baseSlug, ctx.modelConfig.cooldownLedger);
    if (cooldownInfo?.inCooldown && ctx.plan.candidateSlugs.length > 1 && fallbackChainTried.length === 0) {
      continue;
    }
    fallbackChainTried.push(candidate.slug);
    if (fallbackChainTried.length > 1) fallbackTriggered = true;

    const args = buildAgyDispatchArgs({
      workerId,
      resumedConversationId: ctx.plan.resumedConversationId,
      effectivePrompt: ctx.effectivePrompt,
      candidate,
      workspaceDir,
    });

    const preExistingConversationIds = ctx.plan.resumedConversationId
      ? null
      : snapshotExistingConversationIds({ appDataDir, brainDirs });
    latestExcludeConversationIds = preExistingConversationIds;

    const result = await runAsyncSpawnWithHeartbeat({
      cmd,
      args,
      cwd: workspaceDir,
      env: spawnEnv,
      timeoutMs,
      heartbeatIntervalMs,
      asyncSpawnFn,
      jobPath,
      runningJob,
      workerId,
      candidateSlug: candidate.slug,
      startedAtMs: ctx.nowMs,
      appDataDir,
      brainDirs,
      conversationIdHint: ctx.plan.resumedConversationId || null,
      excludeConversationIds: preExistingConversationIds,
      pulseStream,
      nowFn,
    });

    latestHeartbeatState = result.heartbeatState;

    if (result.timedOut) {
      timedOut = true;
      lastError = new Error(`Timed out after ${timeoutMs}ms`);
      break;
    }

    const stdoutText = result.stdout || '';
    const stderrText = result.stderr || '';
    const hasProcessError = Boolean(result.error || result.signal);
    const exitCode = typeof result.status === 'number' ? result.status : hasProcessError ? 1 : 0;

    const errText = `${stderrText} ${result.error?.message || ''} ${result.signal ? `Process terminated by signal ${result.signal}` : ''} ${exitCode !== 0 ? stdoutText : ''}`;
    const quotaTelemetry = extractQuotaFailureTelemetry(errText);

    if (quotaTelemetry.isQuota || exitCode === 429) {
      recordModelCooldown({
        stateDir,
        baseSlug: quotaTelemetry.baseSlug || candidate.baseSlug,
        duration: quotaTelemetry.retryAfterMs
          ? `${Math.round(quotaTelemetry.retryAfterMs / 1000)}s`
          : '5h',
        reason: quotaTelemetry.reason || 'Quota exhaustion',
      });
      continue;
    }

    if (exitCode !== 0) {
      lastError = new Error(stderrText || stdoutText || `Process exited with code ${exitCode}`);
      break;
    }

    executedCandidate = candidate;
    agyRawOutput = result;
    break;
  }

  return finalizeJobExecution({
    ctx,
    stateDir,
    appDataDir,
    brainDirs,
    timeoutMs,
    nowFn,
    fallbackChainTried,
    fallbackTriggered,
    executedCandidate,
    agyRawOutput,
    lastError,
    timedOut,
    heartbeatState: latestHeartbeatState,
    excludeConversationIds: latestExcludeConversationIds,
  });
}

/**
 * @purpose Extracts the final VERDICT token (PASS, FAIL, or REJECT) from a verifier job response after stripping Markdown emphasis characters (*, `, _).
 * @invariant Evaluates the last VERDICT match so rubric quotes earlier in a report never override the final verdict; returns null if no VERDICT line exists.
 */
function extractLastResponseVerdict(response) {
  if (typeof response !== 'string' || !response) return null;
  const cleaned = response.replace(/[*`_]/g, '');
  const matches = [...cleaned.matchAll(/\bVERDICT\s*:\s*(PASS|FAIL|REJECT)\b/gi)];
  if (matches.length === 0) return null;
  return matches[matches.length - 1][1].toUpperCase();
}

/**
 * @purpose Updates a recorded job with a post-execution verdict (PASS, FAIL, PARTIAL, BOUNCED), enforcing the mechanical Writer != Verifier lock on user-facing implementation jobs and preserving verdictHistory audit provenance.
 * @primitive Verdict
 * @invariant Verdict must be one of 'PASS', 'FAIL', 'PARTIAL', 'BOUNCED'. PASS on userFacing implementation jobs requires status === 'COMPLETED', non-empty notes or claims, AND either an independent completed verifier job (verifiedByJobId with completedAt >= job.completedAt and non-failing verdict) or explicit operatorApproved string.
 * @sideEffects Updates .state/jobs/<jobId>.json and .state/jobs-ledger.json; emits an observational report (proposals: []) via writeWorkerReport if verdict !== 'PASS'.
 * @whyNot Separating post-job verdicts from raw execution completion and enforcing verifiedByJobId prevents sous from prematurely self-stamping PASS before independent verification runs.
 */
export function recordJobVerdict({
  stateDir,
  jobId,
  verdict,
  notes = '',
  claims = [],
  verifiedByJobId = null,
  operatorApproved = null,
}) {
  const VALID_VERDICTS = ['PASS', 'FAIL', 'PARTIAL', 'BOUNCED'];
  if (!VALID_VERDICTS.includes(verdict)) {
    throw new Error(`Invalid verdict '${verdict}'. Allowed: ${VALID_VERDICTS.join(', ')}`);
  }
  if (!stateDir || !jobId) throw new Error('recordJobVerdict requires stateDir and jobId');

  const jobPath = path.join(stateDir, 'jobs', `${jobId}.json`);
  if (!fs.existsSync(jobPath)) throw new Error(`Job manifest not found for ${jobId} at ${jobPath}`);

  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  const normalizedClaims = (Array.isArray(claims) ? claims : claims ? [claims] : [])
    .map((c) => String(c).trim())
    .filter(Boolean);
  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
  const trimmedVerifiedBy =
    typeof verifiedByJobId === 'string' && verifiedByJobId.trim() ? verifiedByJobId.trim() : null;
  const trimmedOperatorApproved =
    typeof operatorApproved === 'string' && operatorApproved.trim()
      ? operatorApproved.trim()
      : null;

  const isUserFacing = Boolean(DOMAIN_REGISTRY[job.domainId]?.userFacing === true);
  const requiresIndependentLock =
    verdict === 'PASS' && isUserFacing && isImplementationJob(job);

  if (requiresIndependentLock) {
    if (job.status !== 'COMPLETED') {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Cannot stamp PASS on job '${jobId}': status is '${job.status}' (must be 'COMPLETED').`
      );
    }
    if (!trimmedNotes && normalizedClaims.length === 0) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Cannot stamp PASS on user-facing implementation job '${jobId}' without non-empty --notes or --claims.`
      );
    }
    if (!trimmedVerifiedBy && !trimmedOperatorApproved) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Cannot stamp PASS on user-facing implementation job '${jobId}' (${job.domainId} / ${job.workerId}) without --verified-by-job <verifierJobId> or --operator-approved "<quote/ref>".`
      );
    }
  }

  if (trimmedVerifiedBy) {
    const verifierPath = path.join(stateDir, 'jobs', `${trimmedVerifiedBy}.json`);
    if (!fs.existsSync(verifierPath)) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job manifest '${trimmedVerifiedBy}' not found at ${verifierPath}.`
      );
    }
    const verifierJob = JSON.parse(fs.readFileSync(verifierPath, 'utf8'));
    if (verifierJob.status !== 'COMPLETED') {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' status is '${verifierJob.status}' (must be 'COMPLETED').`
      );
    }
    if (verifierJob.workerId === job.workerId) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' workerId '${verifierJob.workerId}' cannot match implementation workerId '${job.workerId}'.`
      );
    }
    if (!INDEPENDENT_VERIFIER_WORKERS.has(verifierJob.workerId)) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' worker '${verifierJob.workerId}' is not an independent non-implementer reviewer/critic/verifier (${[...INDEPENDENT_VERIFIER_WORKERS].join(', ')}).`
      );
    }
    const implCompletedMs = Date.parse(job.completedAt || job.startedAt || '');
    const verifierCompletedMs = Date.parse(verifierJob.completedAt || '');
    if (!Number.isFinite(verifierCompletedMs)) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' is missing a valid completedAt timestamp.`
      );
    }
    if (Number.isFinite(implCompletedMs) && verifierCompletedMs < implCompletedMs) {
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' completedAt (${verifierJob.completedAt}) precedes implementation job '${jobId}' completedAt (${job.completedAt || job.startedAt}).`
      );
    }
    const lastResponseVerdict = extractLastResponseVerdict(verifierJob.response);
    const hasFailedJobVerdict = ['FAIL', 'BOUNCED', 'PARTIAL'].includes(verifierJob.verdict);
    const hasRejectedResponse =
      lastResponseVerdict === 'FAIL' || lastResponseVerdict === 'REJECT';
    const hasPositivePassEvidence =
      lastResponseVerdict === 'PASS' || verifierJob.verdict === 'PASS';

    if (hasFailedJobVerdict || hasRejectedResponse || !hasPositivePassEvidence) {
      const effectiveVerdict = hasRejectedResponse
        ? lastResponseVerdict
        : verifierJob.verdict || 'NONE';
      throw new Error(
        `[WRITER != VERIFIER LOCK] Verifier job '${trimmedVerifiedBy}' did not pass (verdict=${effectiveVerdict}; requires explicit VERDICT: PASS or verifierJob.verdict === 'PASS').`
      );
    }
  }

  const stampedAt = new Date().toISOString();
  const verdictSource = trimmedVerifiedBy
    ? 'INDEPENDENT_JOB'
    : trimmedOperatorApproved
      ? 'OPERATOR'
      : 'DIRECT';

  job.verdict = verdict;
  job.notes = notes;
  job.claims = normalizedClaims;
  job.verifiedByJobId = trimmedVerifiedBy;
  job.operatorApproved = trimmedOperatorApproved;
  job.verdictSource = verdictSource;
  job.verdictStampedAt = stampedAt;
  if (!Array.isArray(job.verdictHistory)) {
    job.verdictHistory = [];
  }
  job.verdictHistory.push({
    verdict,
    notes,
    claims: [...normalizedClaims],
    verifiedByJobId: trimmedVerifiedBy,
    operatorApproved: trimmedOperatorApproved,
    verdictSource,
    stampedAt,
  });

  writeJsonAtomically(jobPath, job);
  updateJobsLedger(stateDir, job);

  if (verdict !== 'PASS') {
    emitJobReport({
      stateDir,
      workerId: job.workerId || 'maintainer',
      domainId: job.domainId || 'OS',
      modelUsed: job.executedSlug || 'unknown',
      summary: `Self-healing report for job ${jobId} with non-passing verdict: ${verdict}. Notes: ${notes}`,
      jobId,
    });
  }

  return job;
}

/**
 * @purpose Lists recorded jobs from the persistent ledger with optional worker, ticket, and limit filters.
 * @primitive Telemetry
 * @invariant Returns empty array without error if jobs ledger does not exist.
 * @sideEffects Reads .state/jobs-ledger.json or scans .state/jobs/*.json.
 * @whyNot Reads ledger index first to avoid scanning thousands of individual JSON manifests on disk.
 */
export function listJobs({ stateDir, workerId, ticketId, limit = 50 } = {}) {
  if (!stateDir) return [];
  const ledgerPath = path.join(stateDir, 'jobs-ledger.json');
  let jobs = [];

  if (fs.existsSync(ledgerPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
      if (Array.isArray(data.jobs)) jobs = data.jobs;
    } catch {
      jobs = [];
    }
  }

  if (jobs.length === 0) {
    const jobsDir = path.join(stateDir, 'jobs');
    if (fs.existsSync(jobsDir)) {
      try {
        const files = fs.readdirSync(jobsDir).filter((f) => f.endsWith('.json'));
        for (const f of files) {
          try {
            jobs.push(JSON.parse(fs.readFileSync(path.join(jobsDir, f), 'utf8')));
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    }
  }

  if (workerId) jobs = jobs.filter((j) => j.workerId === workerId);
  if (ticketId) jobs = jobs.filter((j) => j.ticketId === ticketId);

  jobs.sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime());
  return jobs.slice(0, limit);
}

/**
 * @purpose Aggregates statistical metrics across all recorded jobs, including token totals, average duration, status counts, verdict distribution, and error totals.
 * @primitive Observability
 * @invariant Returns zeroed statistics structure if no jobs exist.
 * @sideEffects Reads .state/jobs-ledger.json.
 * @whyNot Provides constant-time dashboard metrics for station snapshots and operator status checks.
 */
export function computeJobStats({ stateDir } = {}) {
  const stats = {
    totalJobs: 0,
    statusBreakdown: {},
    verdictBreakdown: {},
    totalTokens: 0,
    totalUncachedInputTokens: 0,
    totalCacheReadTokens: 0,
    avgCacheHitRatio: 0,
    totalToolCalls: 0,
    totalErrors: 0,
    avgWallTimeMs: 0,
    fallbackCount: 0,
  };

  const jobs = listJobs({ stateDir, limit: 10000 });
  if (jobs.length === 0) return stats;

  let totalWallTime = 0;
  let cacheRatioSum = 0;
  let cacheRatioCount = 0;
  stats.totalJobs = jobs.length;

  for (const job of jobs) {
    const status = job.status || 'UNKNOWN';
    stats.statusBreakdown[status] = (stats.statusBreakdown[status] || 0) + 1;
    if (job.verdict) stats.verdictBreakdown[job.verdict] = (stats.verdictBreakdown[job.verdict] || 0) + 1;

    const jobTokens = job.deltaTokens ?? job.tokens;
    stats.totalTokens += job.deltaTokens?.total_tokens ?? job.totalTokens ?? job.tokens?.total_tokens ?? 0;
    stats.totalUncachedInputTokens += jobTokens?.input_tokens || 0;
    stats.totalCacheReadTokens += jobTokens?.cache_read_tokens || 0;
    if (typeof job.cacheHitRatio === 'number') {
      cacheRatioSum += job.cacheHitRatio;
      cacheRatioCount++;
    }
    stats.totalToolCalls += job.toolCallCount || 0;
    stats.totalErrors += job.errorCount || 0;
    totalWallTime += job.wallTimeMs || 0;
    if (job.fallbackTriggered) stats.fallbackCount++;
  }

  stats.avgWallTimeMs = Math.round(totalWallTime / stats.totalJobs);
  stats.avgCacheHitRatio = cacheRatioCount > 0 ? Number((cacheRatioSum / cacheRatioCount).toFixed(4)) : 0;
  return stats;
}
