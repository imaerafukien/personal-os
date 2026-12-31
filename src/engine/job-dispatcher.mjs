/**
 * @purpose Core execution engine and telemetry miner for headless agent dispatch, quota fallback loops, job manifests, and observational verdict hooks.
 * @primitive Job, Telemetry, Verdict, Observability
 * @invariant Atomic manifest writes for RUNNING and COMPLETED/FAILED states; non-throwing safe telemetry fallbacks; incident reports never emit auto-promoted rule proposals.
 * @sideEffects Spawns agy.exe CLI processes, writes to .state/jobs/ and .state/jobs-ledger.json, records model cooldowns on 429 quota exhaustion, emits observational worker reports.
 * @whyNot Direct process execution with transcript JSONL log mining guarantees isolated turn tracking and exact token metrics compared to parent subagent turns.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  getMergedWorkerRegistry,
  inferDomainFromPath,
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
import { writeWorkerReport } from '../collectors/report-collector.mjs';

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
  };
  const idx = ledger.jobs.findIndex((j) => j.jobId === job.jobId);
  if (idx >= 0) ledger.jobs[idx] = { ...ledger.jobs[idx], ...summary };
  else ledger.jobs.unshift(summary);

  if (ledger.jobs.length > 500) {
    ledger.jobs = ledger.jobs.slice(0, 500);
  }

  ledger.updatedAt = new Date().toISOString();
  const tmpPath = `${ledgerPath}.tmp.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(ledger, null, 2), 'utf8');
  fs.renameSync(tmpPath, ledgerPath);
}

/**
 * @purpose Mines an Antigravity conversation transcript JSONL log to extract tool invocation counts, tool breakdowns, step error counts, and error snippets.
 * @primitive Telemetry
 * @invariant Returns safe zero-count telemetry without throwing if transcript file or directory does not exist or is malformed.
 * @sideEffects Reads filesystem at <appDataDir>/brain/<conversationId>/.system_generated/logs/transcript.jsonl.
 * @whyNot Chose direct JSONL streaming over agy CLI status polling because transcript JSONL provides raw, deterministic tool call names, individual step timings, and exact execution error strings.
 *
 * @param {string} conversationId - The Antigravity conversation UUID.
 * @param {object} [options]
 * @param {string} [options.appDataDir] - Root Antigravity app data directory (defaults to ~/.gemini/antigravity).
 * @param {string} [options.brainDir] - Explicit brain directory override if specified.
 * @returns {{
 *   toolCallCount: number,
 *   toolBreakdown: Record<string, number>,
 *   errorCount: number,
 *   stepErrors: Array<{ stepIndex: number, toolName: string, snippet: string }>
 * }}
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

      const isError = step.status === 'ERROR' || step.type === 'ERROR' || Boolean(step.error) ||
        (step.type === 'TOOL_RESULT' && /exit code [1-9]|error|failed/i.test(String(step.content || step.error || '')));

      if (isError) {
        result.errorCount++;
        const snippet = String(step.error ? (typeof step.error === 'string' ? step.error : JSON.stringify(step.error)) : (step.content || step.message || step.result || 'Unknown error')).slice(0, 500);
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
 * @purpose Dispatches a headless worker job via agy CLI using live resolved model candidates, captures output telemetry, executes automatic quota fallback loops on 429 exhaustion, mines conversation traces, and persists the job record.
 * @primitive Job
 * @invariant A job manifest is written with status 'RUNNING' prior to process spawning, and is updated to 'COMPLETED' or 'FAILED' atomically upon conclusion.
 * @sideEffects Spawns external CLI process (agy.exe), mutates .state/jobs/<jobId>.json, appends to .state/jobs-ledger.json, records model cooldowns on 429, and emits observational worker reports on fallback or error.
 * @whyNot Implemented in-process agy subprocess dispatch rather than subagent delegation because agy CLI with --output-format json guarantees exact token counts, duration metrics, and isolated process exit codes uncoupled from parent turn limits.
 *
 * @param {object} params
 * @param {string} params.workerId - The target worker ID from WORKER_REGISTRY.
 * @param {string} params.prompt - Instructions to pass to the worker.
 * @param {string} [params.ticketId] - Optional Linear ticket identifier (e.g. 'AGE-27').
 * @param {string} [params.domainId='OS'] - Domain key ('OS', 'EXP', 'GAME', 'JOB', 'BIZ').
 * @param {string} [params.stageId] - Funnel stage identifier ('STAGE_1_CONTEXT', etc.).
 * @param {string} [params.workspaceDir] - Working directory path passed to --add-dir.
 * @param {string} [params.repoRoot=process.cwd()] - Root of personal-os repository.
 * @param {string} [params.stateDir] - State directory for job manifests.
 * @param {string} [params.appDataDir] - Antigravity application data root.
 * @param {number} [params.timeoutMs=7200000] - Process execution timeout in milliseconds (default 2 hours).
 * @param {boolean} [params.dryRun=false] - If true, simulates dispatch without spawning agy.
 * @param {Function} [params.spawnFn] - Injected spawn function for deterministic unit testing.
 * @param {Function} [params.execFn] - Injected exec function for model discovery.
 * @returns {object} Completed or dry-run job manifest.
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
  claims = [],
  timeoutMs = 7200000,
  dryRun = false,
  spawnFn = null,
  execFn = null,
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
  const candidateSlugs = plan.candidateSlugs;
  const requestedSlug = plan.requestedSlug;
  const jobId = `job-${nowMs}-${workerId}-${crypto.randomBytes(3).toString('hex')}`;
  const effectiveStageId = stageId || workerDef.stageId || null;
  const resolvedDomainId =
    domainId || inferDomainFromPath(workspaceDir, { stateDir, fallback: 'OS' }) || 'OS';

  const rawDecisionInput = Array.isArray(decisionIds)
    ? decisionIds
    : (typeof decisionIds === 'string' ? decisionIds.split(',') : []);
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

  const baseJob = {
    jobId,
    workerId,
    prompt,
    intent: plan.intent,
    selectionMode: plan.selectionMode,
    resumedFrom: plan.resumedFrom,
    resumedConversationId: plan.resumedConversationId,
    staleResumeWarning: plan.staleResumeWarning || null,
    ticketId,
    domainId: resolvedDomainId,
    stageId: effectiveStageId,
    decisionIds: normalizedDecisionIds,
    workspaceDir,
    requestedEffort: plan.requestedEffort,
    requestedSlug,
    executedSlug: requestedSlug,
    fallbackTriggered: false,
    fallbackChainTried: [requestedSlug],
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
    claims: Array.isArray(claims) ? claims : (claims ? [claims] : []),
    verdict: null,
    notes: '',
  };

  if (plan.staleResumeWarning && !dryRun) {
    console.warn(`[STALE RESUME] ${plan.staleResumeWarning}`);
  }

  if (dryRun) {
    return {
      ...baseJob,
      status: 'DRY_RUN',
      decisionContract: decisionContractBlock || null,
      completedAt: new Date(nowFn()).toISOString(),
      response: '[DRY RUN] Worker execution simulated',
      notes: 'Dry run execution',
    };
  }

  const jobsDir = path.join(stateDir, 'jobs');
  fs.mkdirSync(jobsDir, { recursive: true });
  const runningJob = { ...baseJob, status: 'RUNNING' };
  fs.writeFileSync(path.join(jobsDir, `${jobId}.json`), JSON.stringify(runningJob, null, 2), 'utf8');
  updateJobsLedger(stateDir, runningJob);

  const fallbackChainTried = [];
  let fallbackTriggered = false;
  let executedCandidate = null;
  let agyRawOutput = null;
  let lastError = null;

  for (const candidate of candidateSlugs) {
    const cooldownInfo = isModelInCooldown(candidate.baseSlug, modelConfig.cooldownLedger);
    if (cooldownInfo?.inCooldown && candidateSlugs.length > 1 && fallbackChainTried.length === 0) {
      continue;
    }
    fallbackChainTried.push(candidate.slug);
    if (fallbackChainTried.length > 1) fallbackTriggered = true;

    try {
      const hygieneBlock = '[EXECUTION HYGIENE: For fast shell commands like git status, git diff, npm test, or npm run check-all, always pass WaitMsBeforeAsync: 10000 so commands complete synchronously instead of lingering as background tasks.]';
      const effectivePrompt = decisionContractBlock
        ? `${prompt}\n\n${decisionContractBlock}\n\n${hygieneBlock}`
        : `${prompt}\n\n${hygieneBlock}`;
      const args = [
        '--agent', workerId,
        ...(plan.resumedConversationId ? ['--conversation', plan.resumedConversationId] : []),
        '--prompt', effectivePrompt,
        '--model', candidate.baseSlug,
        '--effort', candidate.effort,
        '--add-dir', workspaceDir,
        '--output-format', 'json',
        '--dangerously-skip-permissions',
      ];
      const spawnEnv = { ...process.env, MISE_HEADLESS_WORKER: '1' };
      const result = spawnFn
        ? spawnFn('agy.exe', args, { cwd: workspaceDir, timeout: timeoutMs, env: spawnEnv })
        : spawnSync(process.platform === 'win32' ? 'agy.exe' : 'agy', args, {
            cwd: workspaceDir,
            timeout: timeoutMs,
            encoding: 'utf8',
            env: spawnEnv,
          });

      const stdoutText = (result && typeof result.stdout === 'string') ? result.stdout : (typeof result === 'string' ? result : '');
      const stderrText = (result && typeof result.stderr === 'string') ? result.stderr : '';
      const hasProcessError = Boolean(result?.error || result?.signal);
      const exitCode = typeof result?.status === 'number' ? result.status : (result?.status === 'ERROR' || hasProcessError ? 1 : 0);

      const errText = `${stderrText} ${result?.error?.message || ''} ${result?.signal ? `Process terminated by signal ${result.signal}` : ''} ${exitCode !== 0 ? stdoutText : ''}`;
      const quotaTelemetry = extractQuotaFailureTelemetry(errText);

      if (quotaTelemetry.isQuota || exitCode === 429) {
        recordModelCooldown({
          stateDir,
          baseSlug: quotaTelemetry.baseSlug || candidate.baseSlug,
          duration: quotaTelemetry.retryAfterMs ? `${Math.round(quotaTelemetry.retryAfterMs / 1000)}s` : '5h',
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
      const quotaTelemetry = extractQuotaFailureTelemetry(`${err.message} ${err.stderr || ''}`);
      if (quotaTelemetry.isQuota) {
        recordModelCooldown({
          stateDir,
          baseSlug: quotaTelemetry.baseSlug || candidate.baseSlug,
          duration: quotaTelemetry.retryAfterMs ? `${Math.round(quotaTelemetry.retryAfterMs / 1000)}s` : '5h',
          reason: quotaTelemetry.reason || 'Quota exhaustion',
        });
        continue;
      }
      lastError = err;
      break;
    }
  }

  const completedAtMs = Number(nowFn());
  const completedAt = new Date(completedAtMs).toISOString();
  const isResumed = Boolean(plan.resumedConversationId);
  let wallTime = Math.max(0, completedAtMs - new Date(baseJob.startedAt).getTime());
  let finalJob;

  if (executedCandidate && agyRawOutput) {
    let parsed = {};
    if (typeof agyRawOutput === 'object' && agyRawOutput !== null) {
      if (agyRawOutput.conversation_id || agyRawOutput.usage) parsed = agyRawOutput;
      else if (typeof agyRawOutput.stdout === 'string' && agyRawOutput.stdout.trim().startsWith('{')) {
        try { parsed = JSON.parse(agyRawOutput.stdout); } catch { /* ignore */ }
      }
    } else if (typeof agyRawOutput === 'string' && agyRawOutput.trim().startsWith('{')) {
      try { parsed = JSON.parse(agyRawOutput); } catch { /* ignore */ }
    }

    const conversationId = parsed.conversation_id || parsed.conversationId || plan.resumedConversationId || null;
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

    const parentCum = isResumed && plan.parentJob
      ? (plan.parentJob.cumulativeTokens || plan.parentJob.tokens || null)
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
    const cacheHitRatio = cacheDenom > 0 ? Number((deltaTokens.cache_read_tokens / cacheDenom).toFixed(4)) : 0;

    const transcript = conversationId
      ? mineConversationTranscript(conversationId, { appDataDir })
      : { toolCallCount: 0, toolBreakdown: {}, errorCount: 0, stepErrors: [] };
    const ctxMetrics = conversationId
      ? extractTranscriptContextMetrics(conversationId, { appDataDir })
      : { step1UncachedTokens: null, lastContextTokens: null };

    const parentToolCalls = isResumed && plan.parentJob
      ? (plan.parentJob.cumulativeToolCallCount ?? plan.parentJob.toolCallCount ?? 0)
      : 0;
    const deltaToolCalls = isResumed && transcript.toolCallCount >= parentToolCalls
      ? transcript.toolCallCount - parentToolCalls
      : transcript.toolCallCount;

    finalJob = {
      ...baseJob,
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
      step1UncachedTokens: ctxMetrics.step1UncachedTokens ?? (isResumed ? null : deltaTokens.input_tokens),
      lastContextTokens: ctxMetrics.lastContextTokens ?? (deltaTokens.input_tokens + deltaTokens.cache_read_tokens),
      conversationId,
      response: parsed.response || parsed.output || (typeof agyRawOutput.stdout === 'string' ? agyRawOutput.stdout : ''),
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
  } else {
    finalJob = {
      ...baseJob,
      status: 'FAILED',
      executedSlug: fallbackChainTried[fallbackChainTried.length - 1] || requestedSlug,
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

  fs.writeFileSync(path.join(jobsDir, `${jobId}.json`), JSON.stringify(finalJob, null, 2), 'utf8');
  updateJobsLedger(stateDir, finalJob);
  return finalJob;
}

/**
 * @purpose Updates a recorded job with a post-execution verdict (PASS, FAIL, PARTIAL, BOUNCED), optional verification claims, and review notes, automatically emitting an observational worker report if non-passing.
 * @primitive Verdict
 * @invariant Verdict must be one of 'PASS', 'FAIL', 'PARTIAL', 'BOUNCED'. Job must exist in stateDir.
 * @sideEffects Updates .state/jobs/<jobId>.json and .state/jobs-ledger.json; emits an observational report (proposals: []) via writeWorkerReport if verdict !== 'PASS'.
 * @whyNot Separating post-job verdicts from raw execution completion ensures that reviewing agents (outcome-reviewer, app-verifier) or operators can stamp quality gates independently of whether the LLM process completed without crashing.
 *
 * @param {object} options
 * @param {string} options.stateDir - State directory.
 * @param {string} options.jobId - Target job ID.
 * @param {'PASS'|'FAIL'|'PARTIAL'|'BOUNCED'} options.verdict - Verdict string.
 * @param {string} [options.notes=''] - Explanatory notes.
 * @param {string|string[]} [options.claims=[]] - Verified claims.
 * @returns {object} Updated job manifest.
 */
export function recordJobVerdict({ stateDir, jobId, verdict, notes = '', claims = [] }) {
  const VALID_VERDICTS = ['PASS', 'FAIL', 'PARTIAL', 'BOUNCED'];
  if (!VALID_VERDICTS.includes(verdict)) {
    throw new Error(`Invalid verdict '${verdict}'. Allowed: ${VALID_VERDICTS.join(', ')}`);
  }
  if (!stateDir || !jobId) throw new Error('recordJobVerdict requires stateDir and jobId');

  const jobPath = path.join(stateDir, 'jobs', `${jobId}.json`);
  if (!fs.existsSync(jobPath)) throw new Error(`Job manifest not found for ${jobId} at ${jobPath}`);

  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  job.verdict = verdict;
  job.notes = notes;
  job.claims = Array.isArray(claims) ? claims : [claims];

  fs.writeFileSync(jobPath, JSON.stringify(job, null, 2), 'utf8');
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
 *
 * @param {object} [options]
 * @param {string} [options.stateDir] - State directory.
 * @param {string} [options.workerId] - Filter by worker ID.
 * @param {string} [options.ticketId] - Filter by ticket ID.
 * @param {number} [options.limit=50] - Maximum records to return.
 * @returns {Array<object>} Filtered job summary array sorted newest to oldest.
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
 *
 * @param {object} [options]
 * @param {string} [options.stateDir] - State directory.
 * @returns {object} Aggregated stats metrics.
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
