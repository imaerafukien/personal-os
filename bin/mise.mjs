#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  syncAssetsToGlobal,
  buildStationSnapshot,
  renderBriefingMarkdown,
  writeWorkerReport,
  collectSessionRetrospect,
  promoteProposal,
  autoPromotePendingProposals,
  launchSousSession,
  buildReplayWorldPool,
  evaluatePolicyReplay,
  saveProjectOverride,
  collectProjectProfile,
  getDomainConfig,
  inferDomainFromPath,
  DOMAIN_REGISTRY,
  POLICY_LOCK_REL_PATH,
  buildPolicySnapshot,
  readPolicyLock,
  validatePolicyLock,
  approvePolicyLock,
  captureAskQuestionDecision,
  verifyDecisionRecord,
  formatOperatorDecisionContract,
  listDecisionRecords,
  auditProjectMaintainability,
  sliceMaintainabilityTickets,
  formatMaintainabilityReport,
  getPipelineManifest,
  advancePipelineStage,
  recordExecutiveDecision,
  listPipelineManifests,
  graduateLesson,
  resolveAllWorkerModels,
  saveModelConfig,
  loadModelConfig,
  loadExtendedModelConfig,
  applyPinnedModelsToAgents,
  publishVerificationProof,
  recordModelCooldown,
  clearModelCooldown,
  parseCooldownDuration,
  probeAgyUsageQuota,
  parseAgyUsageOutput,
  DEFAULT_ROLE_POOLS,
  MODEL_BASE_EFFORTS,
  DEFAULT_MODEL_FAMILIES,
  EFFORT_LADDER,
  WORKER_REGISTRY,
  getMergedWorkerRegistry,
  definePinnedAgent,
  listPinnedAgents,
  validateAgentRegistry,
  dispatchWorkerJob,
  dispatchWorkerJobLive,
  recordJobVerdict,
  listJobs,
  computeJobStats,
  mineConversationTranscript,
  PLAYTEST_CATEGORIES,
  PLAYTEST_SEVERITIES,
  PLAYTEST_STATUSES,
  addPlaytestItem,
  listPlaytestItems,
  updatePlaytestItem,
  importPlaytestBundle,
} from '../src/index.mjs';
import {
  collectBloodRadar,
  formatBloodRadarReport,
} from '../lib/radar.mjs';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOLEAN_FLAGS = new Set([
  'dry-run',
  'status',
  'json',
  'help',
  'all',
  'branch',
  'tradeoffs',
  'allow-unlisted',
  'fallback',
  'probe',
  'list',
  'stats',
  'strict',
  'force-resume',
  'latest',
  'bootstrap-lock',
  'bug',
  'offline',
]);
const SUBCOMMANDS = new Set([
  'sync',
  'report',
  'promote',
  'retrospect',
  'status',
  'dream',
  'onboard',
  'pipeline',
  'graduate',
  'models',
  'agents',
  'publish-proof',
  'maintain',
  'dispatch',
  'job',
  'policy',
  'decisions',
  'radar',
  'playtest',
]);
const VALUE_FLAGS = new Set([
  'repo-root',
  'session',
  'worker',
  'domain',
  'kind',
  'title',
  'target',
  'content',
  'why',
  'id',
  'ticket',
  'goal',
  'path',
  'repo',
  'verify',
  'model',
  'autonomy',
  'standards',
  'resolves',
  'stage',
  'status',
  'decision',
  'constraints',
  'summary',
  'agent',
  'gate',
  'bounced-reason',
  'lesson',
  'into',
  'issue',
  'url',
  'family',
  'effort',
  'slug',
  'images-dir',
  'pr',
  'issue-number',
  'role',
  'models',
  'ttl',
  'reason',
  'position',
  'replace',
  'efforts',
  'resolved-slug',
  'resolved-base',
  'resolved-effort',
  'reserve',
  'project',
  'mode',
  'prompt',
  'prompt-file',
  'cwd',
  'timeout',
  'claims',
  'verdict',
  'notes',
  'limit',
  'advance',
  'writer',
  'reviewer',
  'verifier',
  'skills',
  'mcp',
  'instructions',
  'intent',
  'resume',
  'conversation',
  'lane',
  'global-config-dir',
  'global-gemini-path',
  'bloodshot-dir',
  'verified-by-job',
  'operator-approved',
  'override-tripwire',
  'heartbeat-ms',
  'reporter',
  'category',
  'severity',
  'room',
  'note',
  'clip',
  'timestamp',
  'build',
  'file',
]);

export function parseArgs(args) {
  const parsed = {
    command: null,
    positionals: [],
    flags: {},
    values: {},
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const nextArg = i + 1 < args.length ? args[i + 1] : null;
      // Treat --status as a value flag in `pipeline` or when followed by a non-flag, non-subcommand value
      // (e.g. BOUNCED_TO_IMPLEMENTER / COMPLETED) while keeping standalone `--status` boolean.
      const isContextualStatusValue =
        key === 'status' &&
        nextArg !== null &&
        !nextArg.startsWith('-') &&
        (parsed.command === 'pipeline' || parsed.command === 'playtest' || !SUBCOMMANDS.has(nextArg));
      const isBooleanOnly = BOOLEAN_FLAGS.has(key) && !isContextualStatusValue;
      const isExplicitValueFlag = VALUE_FLAGS.has(key);
      if (
        !isBooleanOnly &&
        nextArg !== null &&
        (isExplicitValueFlag || (!nextArg.startsWith('-') && !SUBCOMMANDS.has(nextArg)))
      ) {
        parsed.values[key] = nextArg;
        i += 2;
      } else {
        parsed.flags[key] = true;
        i += 1;
      }
    } else if (arg.startsWith('-')) {
      const key = arg.slice(1);
      parsed.flags[key] = true;
      i += 1;
    } else {
      if (!parsed.command) {
        parsed.command = arg;
      } else {
        parsed.positionals.push(arg);
      }
      i += 1;
    }
  }

  return parsed;
}

/**
 * @purpose Guards models subcommand mutations (pin, unpin, chain, add, remove) against config/policy-lock.json drift unless a verified --decision is passed.
 */
function guardModelsPolicyMutation({
  repoRoot,
  stateDir,
  decisionId,
  workerId = null,
  workerUpdate = null,
  isUnpin = false,
  role = null,
  proposedPool = null,
}) {
  const lock = readPolicyLock({ repoRoot });
  if (!lock) return { allowed: true };

  if (decisionId) {
    const check = verifyDecisionRecord({ stateDir, decisionId });
    if (!check.valid) {
      return {
        allowed: false,
        error: `[POLICY LOCK] Invalid --decision '${decisionId}': ${check.error}`,
      };
    }
    return { allowed: true, decisionId };
  }

  const reasons = [];
  const existingCheck = validatePolicyLock({ repoRoot, stateDir });
  if (!existingCheck.valid) {
    for (const d of existingCheck.diffs.slice(0, 3)) {
      reasons.push(`${d.path}: ${JSON.stringify(d.lockedValue)} -> ${JSON.stringify(d.currentValue)}`);
    }
  }

  if (workerId && workerUpdate) {
    const lockedWorker = lock.workers?.[workerId];
    if (!lockedWorker) {
      reasons.push(`workers.${workerId}: unlocked/unknown worker`);
    } else {
      if (workerUpdate.targetEffort && lockedWorker.targetEffort !== workerUpdate.targetEffort) {
        reasons.push(`workers.${workerId}.targetEffort: ${JSON.stringify(lockedWorker.targetEffort)} -> ${JSON.stringify(workerUpdate.targetEffort)}`);
      }
      if (workerUpdate.pinnedSlug && lockedWorker.pinnedSlug !== workerUpdate.pinnedSlug) {
        reasons.push(`workers.${workerId}.pinnedSlug: ${JSON.stringify(lockedWorker.pinnedSlug)} -> ${JSON.stringify(workerUpdate.pinnedSlug)}`);
      }
      if (workerUpdate.rolePool && lockedWorker.rolePool !== workerUpdate.rolePool) {
        reasons.push(`workers.${workerId}.rolePool: ${JSON.stringify(lockedWorker.rolePool)} -> ${JSON.stringify(workerUpdate.rolePool)}`);
      }
      if (workerUpdate.family && lockedWorker.modelTier !== workerUpdate.family) {
        reasons.push(`workers.${workerId}.modelTier: ${JSON.stringify(lockedWorker.modelTier)} -> ${JSON.stringify(workerUpdate.family)}`);
      }
    }
  }

  if (workerId && isUnpin) {
    const currentCfg = loadModelConfig(stateDir);
    const hasOverride =
      currentCfg.workers?.[workerId] && Object.keys(currentCfg.workers[workerId]).length > 0;
    const lockedWorker = lock.workers?.[workerId];
    const registryWorker = getMergedWorkerRegistry(stateDir)[workerId];
    const unpinChangesLocked =
      hasOverride ||
      (lockedWorker &&
        registryWorker &&
        (lockedWorker.targetEffort !== registryWorker.targetEffort ||
          lockedWorker.pinnedSlug !== registryWorker.pinnedSlug ||
          lockedWorker.rolePool !== registryWorker.rolePool));
    if (unpinChangesLocked) {
      reasons.push(`workers.${workerId}: unpinning worker override requires --decision`);
    }
  }

  if (role && Array.isArray(proposedPool)) {
    const lockedPool = lock.rolePools?.[role] || DEFAULT_ROLE_POOLS[role] || [];
    if (JSON.stringify(proposedPool) !== JSON.stringify(lockedPool)) {
      reasons.push(
        `rolePools.${role}: [${lockedPool.join(', ')}] -> [${proposedPool.join(', ')}]`
      );
    } else {
      for (const [wId, lockedW] of Object.entries(lock.workers || {})) {
        if (lockedW.rolePool !== role) continue;
        const baseMatch = typeof lockedW.pinnedSlug === 'string'
          ? lockedW.pinnedSlug.match(/^(.*?)-(?:max|xhigh|high|medium|low)$/)
          : null;
        const lockedBase = baseMatch ? baseMatch[1] : lockedW.pinnedSlug;
        if (lockedBase && !proposedPool.includes(lockedBase)) {
          reasons.push(
            `rolePools.${role} removes base model for locked worker '${wId}' (${lockedW.pinnedSlug})`
          );
        }
      }
    }
  }

  if (reasons.length > 0) {
    return {
      allowed: false,
      error:
        `[POLICY LOCK] Refusing mutation drifting from ${POLICY_LOCK_REL_PATH}: ${reasons.join('; ')}.\n` +
        `Pass --decision <decId> (and run 'node bin/mise.mjs policy approve --decision <decId>') to authorize.`,
    };
  }

  return { allowed: true };
}

export async function runCli(args = process.argv.slice(2)) {
  const parsed = parseArgs(args);
  const repoRoot = parsed.values['repo-root']
    ? path.resolve(parsed.values['repo-root'])
    : DEFAULT_REPO_ROOT;
  const stateDir = path.join(repoRoot, '.state');

  if (parsed.command === 'sync') {
    const dryRun = Boolean(parsed.flags['dry-run']);
    const globalConfigDir = parsed.values['global-config-dir']
      ? path.resolve(parsed.values['global-config-dir'])
      : undefined;
    const globalGeminiPath = parsed.values['global-gemini-path']
      ? path.resolve(parsed.values['global-gemini-path'])
      : undefined;
    const result = syncAssetsToGlobal({
      repoRoot,
      stateDir,
      globalConfigDir,
      globalGeminiPath,
      dryRun,
    });
    console.log(
      `Synced ${result.copiedFiles.length} files to global config (${result.unchangedFiles.length} unchanged).`
    );
    for (const file of result.copiedFiles) {
      console.log(`  + ${file}`);
    }
    return 0;
  }

  if (parsed.command === 'retrospect') {
    const dryRun = Boolean(parsed.flags['dry-run']);
    const conversationId = parsed.values.session || null;
    const retrospectData = collectSessionRetrospect({ conversationId, stateDir, persistAck: !dryRun });
    if (!dryRun) {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(
        path.join(stateDir, 'retrospect.json'),
        JSON.stringify(retrospectData, null, 2),
        'utf8'
      );
    }
    console.log(
      `Scanned ${retrospectData.sessionsScanned} sessions (${retrospectData.humanSessionsCount} human, ${retrospectData.errorCount} step errors). Extracted ${retrospectData.signals.length} signals (${retrospectData.unacknowledgedSignalsCount ?? retrospectData.signals.length} new).`
    );
    for (const sig of retrospectData.signals.slice(0, 8)) {
      console.log(`  [${sig.kinds.join(', ')}] (${sig.conversationId.slice(0, 8)}): ${sig.excerpt}`);
    }
    return 0;
  }

  if (parsed.command === 'dream') {
    const dryRun = Boolean(parsed.flags['dry-run']);
    const pool = buildReplayWorldPool();
    const evaluation = evaluatePolicyReplay({ worlds: pool });
    const goldenCount = pool.filter((w) => w.source === 'golden').length;
    const historicalCount = pool.filter((w) => w.source === 'history').length;

    if (!dryRun) {
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(
        path.join(stateDir, 'dream-replay.json'),
        JSON.stringify(
          {
            timestamp: new Date().toISOString(),
            score: evaluation.score,
            signalRecall: evaluation.signalRecall,
            noiseRejection: evaluation.noiseRejection,
            historicalSignalsExtracted: evaluation.historicalSignalsExtracted,
            worldsCount: evaluation.worldsCount,
            historicalWorldsCount: historicalCount,
            goldenWorldsCount: goldenCount,
          },
          null,
          2
        ),
        'utf8'
      );
    }

    console.log(
      `Dream-RSI Replay: ${evaluation.worldsCount} worlds (${historicalCount} live, ${goldenCount} golden) | Score: ${evaluation.score} (Recall: ${evaluation.signalRecall}, Noise Rejection: ${evaluation.noiseRejection})`
    );
    return 0;
  }

  if (parsed.command === 'report') {
    const workerId = parsed.values.worker;
    const domainId = parsed.values.domain;
    const kind = parsed.values.kind;
    const title = parsed.values.title;
    const target = parsed.values.target;
    const content = parsed.values.content;
    const why = parsed.values.why || '';
    const resolves = parsed.values.resolves
      ? parsed.values.resolves
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    if (!workerId || !domainId || !kind || !title || !target || !content) {
      console.error(
        'Usage: mise report --worker <id> --domain <domain> --kind <rule|skill|agent|code|lesson> --title <t> --target <path> --content <c> [--why <w>] [--resolves <ids>]'
      );
      return 1;
    }

    const report = writeWorkerReport({
      stateDir,
      workerId,
      domainId,
      summary: `Proposal from ${workerId}: ${title}`,
      proposals: [
        {
          kind,
          title,
          target,
          content,
          why,
          resolves,
        },
      ],
    });

    console.log(`Worker report recorded at ${report.reportId}. Proposal ID: ${report.proposals[0].id}`);
    return 0;
  }

  if (parsed.command === 'promote') {
    const dryRun = Boolean(parsed.flags['dry-run']);
    const promoteAll = Boolean(parsed.flags.all);
    if (promoteAll) {
      const batch = autoPromotePendingProposals({
        repoRoot,
        stateDir,
        dryRun,
        includeCode: true,
      });
      console.log(
        `Auto-promoted ${batch.promoted.length} proposals (${batch.failed.length} failed verification).`
      );
      return batch.failed.length > 0 ? 1 : 0;
    }

    const proposalId = parsed.values.id;
    const ticketId = parsed.values.ticket || 'age-5';
    const createBranchAndPr = Boolean(parsed.flags.branch);
    if (!proposalId) {
      console.error(
        'Usage: mise promote (--id <proposal-id> | --all) [--ticket <age-num>] [--branch] [--dry-run]'
      );
      return 1;
    }

    const result = promoteProposal({
      repoRoot,
      stateDir,
      proposalId,
      ticketId,
      dryRun,
      createBranchAndPr,
    });

    if (result.dryRun) {
      console.log(`[DRY RUN] Proposal ${proposalId} would be written to ${result.targetPath}`);
    } else if (result.rolledBack) {
      console.error(`Verification failed for ${proposalId}. Rolled back ${result.targetPath}.`);
      return 1;
    } else {
      syncAssetsToGlobal({ repoRoot, dryRun: false });
      console.log(
        `Promoted ${proposalId} to ${result.targetPath}. Archived: ${result.archivedTo || 'pending sibling proposals remain'}.`
      );
    }
    return 0;
  }

  if (parsed.command === 'onboard') {
    const domainId =
      parsed.values.domain ||
      (parsed.values.ticket ? parsed.values.ticket.toUpperCase() : null);
    if (!domainId) {
      console.error(
        'Usage: mise onboard --domain <EXP|GAME|JOB|BIZ> [--path <dir>] [--repo <slug>] [--verify <cmd>] [--model <flash|pro|carbon>] [--autonomy <L1|L2|L3|L4>] [--lane <funnel|game_studio|discovery>] [--standards <f1,f2>] [--dry-run]'
      );
      return 1;
    }

    const baseConfig = getDomainConfig(domainId) || { id: domainId, name: domainId };
    const override = {};

    if (parsed.values.lane) {
      const normalizedLane = String(parsed.values.lane).trim().toUpperCase().replace(/-/g, '_');
      if (normalizedLane !== 'FUNNEL' && normalizedLane !== 'DISCOVERY' && normalizedLane !== 'GAME_STUDIO') {
        console.error(
          `Error: Invalid workflow lane '${parsed.values.lane}'. Allowed lanes: funnel, game_studio, discovery.`
        );
        return 1;
      }
      override.workflowLane = normalizedLane;
    }

    if (parsed.values.path) {
      override.localPath = parsed.values.path;
    }
    if (parsed.values.repo) {
      const parts = parsed.values.repo.split('/');
      if (parts.length === 2) {
        override.repoOwner = parts[0];
        override.repoName = parts[1];
      } else {
        override.repoName = parsed.values.repo;
      }
    }
    if (parsed.values.verify) {
      override.verifyCommand = parsed.values.verify;
    }
    if (parsed.values.model) {
      override.defaultModelTier = parsed.values.model;
    }
    if (parsed.values.autonomy) {
      override.maxAutoLevel = parsed.values.autonomy;
    }
    if (parsed.values.standards) {
      override.standardsFiles = parsed.values.standards
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }

    const dryRun = Boolean(parsed.flags['dry-run']);
    let profile;
    if (!dryRun) {
      saveProjectOverride(stateDir, domainId, override);
      profile = collectProjectProfile(baseConfig, { stateDir });
    } else {
      profile = collectProjectProfile({ ...baseConfig, ...override }, { stateDir });
    }

    const prefix = dryRun ? '[DRY RUN] ' : '';
    console.log(`${prefix}Project profile for ${domainId} (${profile.name}):`);
    console.log(`  Onboarded: ${profile.onboarded}`);
    console.log(`  Local Path: ${profile.localPath || 'n/a'}`);
    console.log(`  Repo: ${profile.repoSlug || 'n/a'}`);
    console.log(`  Model Tier: ${profile.defaultModelTier}`);
    console.log(`  Max Autonomy: ${profile.maxAutoLevel}`);
    console.log(`  Workflow Lane: ${profile.workflowLane}`);
    console.log(`  Verify Command: ${profile.verifyCommand}`);
    console.log(
      `  Discovered Standards: ${profile.discoveredStandardsFiles.join(', ') || 'none'}`
    );

    return 0;
  }

  if (parsed.command === 'pipeline') {
    const ticketId = parsed.values.ticket || parsed.values.id;
    if (!ticketId) {
      console.error('Error: mise pipeline requires --ticket <id>');
      return 1;
    }

    if (parsed.values.decision) {
      const updated = recordExecutiveDecision({
        stateDir,
        ticketId,
        decisionSummary: parsed.values.decision,
        translatedTechnicalConstraints: parsed.values.constraints || '',
      });
      console.log(
        `Executive decision recorded for ticket ${ticketId}. Current stage: ${updated.currentStage}`
      );
      return 0;
    }

    const ADVANCE_TO_COMPLETED_STAGE = {
      STAGE_2_SPEC: 'STAGE_1_CONTEXT',
      STAGE_3_IMPLEMENTATION: 'STAGE_2_SPEC',
      STAGE_4_REVIEW: 'STAGE_3_IMPLEMENTATION',
      STAGE_5_VERIFICATION: 'STAGE_4_REVIEW',
      STAGE_6_RELEASE: 'STAGE_5_VERIFICATION',
    };
    const targetStage =
      parsed.values.stage ||
      ADVANCE_TO_COMPLETED_STAGE[parsed.values.advance] ||
      parsed.values.advance;
    const agentId =
      parsed.values.agent ||
      parsed.values.writer ||
      parsed.values.reviewer ||
      parsed.values.verifier ||
      null;

    if (targetStage) {
      const updated = advancePipelineStage({
        stateDir,
        ticketId,
        domainId: parsed.values.domain || null,
        stageId: targetStage,
        status: parsed.values.status || 'COMPLETED',
        summary: parsed.values.summary || '',
        title: parsed.values.title || null,
        isBug: Boolean(parsed.flags.bug),
        agentId,
        hasTradeoffs: Boolean(parsed.flags.tradeoffs),
        bouncedReason: parsed.values['bounced-reason'] || null,
        resolvedSlug: parsed.values['resolved-slug'] || null,
        resolvedBaseSlug: parsed.values['resolved-base'] || null,
        resolvedEffort: parsed.values['resolved-effort'] || null,
        activeFallback: Boolean(parsed.flags.fallback),
      });
      console.log(
        `Pipeline stage advanced for ticket ${ticketId}. Current stage: ${updated.currentStage} (Awaiting executive decision: ${updated.awaitingExecutiveDecision})`
      );
      if (updated.postMortemRequired && updated.postMortemHook) {
        console.log(
          `[POST-MORTEM REQUIRED] Bug-fix ticket ${ticketId} reached release/closeout (${updated.postMortemReason || 'bug signal'}).`
        );
        console.log(`  Recommended hook: ${updated.postMortemHook}`);
      }
      return 0;
    }

    const manifest = getPipelineManifest(stateDir, ticketId);
    console.log(`Pipeline manifest for ticket ${ticketId}:`);
    console.log(`  Current Stage: ${manifest.currentStage}`);
    console.log(`  Awaiting Executive Decision: ${manifest.awaitingExecutiveDecision}`);
    console.log(`  Executive Gate: ${manifest.executiveGate || 'none'}`);
    console.log(`  Next Stage: ${manifest.nextStage || 'none'}`);
    console.log(
      `  Completed Stages: ${Object.keys(manifest.stages).join(', ') || 'none'}`
    );
    if (manifest.postMortemRequired) {
      console.log(
        `  Post-Mortem Required: true (${manifest.postMortemReason || 'bug ticket'})`
      );
      if (manifest.postMortemHook) {
        console.log(`  Post-Mortem Hook: ${manifest.postMortemHook}`);
      }
    }
    return 0;
  }

  if (parsed.command === 'graduate') {
    const domainId =
      parsed.values.domain ||
      (parsed.values.ticket ? parsed.values.ticket.toUpperCase() : null);
    const lessonTitle = parsed.values.lesson;
    const graduatedInto = parsed.values.into;
    const issueRef = parsed.values.issue;
    const mergeUrl = parsed.values.url;
    const summary = parsed.values.summary || '';
    const dryRun = Boolean(parsed.flags['dry-run']);

    if (!domainId || !lessonTitle || !graduatedInto || !issueRef || !mergeUrl) {
      console.error(
        'Usage: mise graduate --domain <ID> --lesson "<heading>" --into "<target>" --issue "<AGE-X>" --url "<PR/commit URL>" [--summary "<text>"] [--dry-run]'
      );
      return 1;
    }

    const result = graduateLesson({
      repoRoot,
      domainId,
      lessonTitle,
      graduatedInto,
      issueRef,
      mergeUrl,
      summary,
      dryRun,
    });

    const prefix = dryRun ? '[DRY RUN] ' : '';
    console.log(
      `${prefix}Graduated lesson "${result.sectionTitle}" for domain ${domainId} into ${graduatedInto} (${issueRef}).`
    );
    return 0;
  }

  if (parsed.command === 'models') {
    const isDryRun = Boolean(parsed.flags['dry-run']);
    const isJson = Boolean(parsed.flags.json);
    const sub = parsed.positionals[0];

    const ALLOWED_SUBCOMMANDS = new Set([
      'status',
      'chain',
      'add',
      'remove',
      'pin',
      'unpin',
      'cooldown',
      'clear-cooldown',
      'sync',
      'probe',
    ]);
    const ALLOWED_ROLES = Object.keys(DEFAULT_ROLE_POOLS);
    const ALLOWED_WORKERS = Object.keys(getMergedWorkerRegistry(stateDir));

    if (parsed.flags.help || sub === 'help') {
      console.log('Usage: node bin/mise.mjs models <subcommand> [options]');
      console.log('');
      console.log('Agent-Optimized Subcommands:');
      console.log('  status [--json]');
      console.log('    Displays configured role pools, catalog entries, cooldowns, and resolved workers.');
      console.log('    Example: node bin/mise.mjs models status');
      console.log('');
      console.log('  probe [--reserve <number>] [--json] [--dry-run]');
      console.log('    Probes live agy /usage quota, evaluates reserve thresholds, and updates cooldown ledger.');
      console.log('    Example: node bin/mise.mjs models probe --reserve 0.05');
      console.log('');
      console.log('  chain --role <breadth|depth|orchestrator|flash|hydrogen|neon|maintainer> (--models <m1,m2,...> | --replace <old=new>) [--dry-run]');
      console.log('    Configures role priority chains or replaces a model in the chain.');
      console.log('    Example: node bin/mise.mjs models chain --role depth --replace gemini-4-neon=gemini-4-carbon');
      console.log('');
      console.log('  add --model <baseSlug> [--efforts <e1,e2,...>] [--role <breadth|depth|orchestrator|flash|hydrogen|neon|maintainer>] [--position <start|end>] [--allow-unlisted] [--dry-run]');
      console.log('    Registers a model into the catalog and/or assigns it to a role pool.');
      console.log('    Example: node bin/mise.mjs models add --model gemini-5-pro --efforts max,xhigh,high,medium,low --role depth');
      console.log('');
      console.log('  remove --role <breadth|depth|orchestrator|flash|hydrogen|neon|maintainer> --model <baseSlug> [--dry-run]');
      console.log('    Removes a model from a role pool.');
      console.log('    Example: node bin/mise.mjs models remove --role depth --model gemini-4-neon');
      console.log('');
      console.log('  pin --worker <workerId> (--slug <slug> | --effort <effort> | --role <role>) [--dry-run]');
      console.log('    Pins an override for a specific worker.');
      console.log('    Example: node bin/mise.mjs models pin --worker flash-implementer --effort high');
      console.log('');
      console.log('  unpin --worker <workerId> [--dry-run]');
      console.log('    Removes a worker-specific override.');
      console.log('    Example: node bin/mise.mjs models unpin --worker spec-architect');
      console.log('');
      console.log('  cooldown --model <baseSlug> [--ttl <duration>] [--reason <text>] [--dry-run]');
      console.log('    Places a model on cooldown in the ledger.');
      console.log('    Example: node bin/mise.mjs models cooldown --model gemini-4-neon --ttl 5h --reason "429 quota exhaustion"');
      console.log('');
      console.log('  clear-cooldown (--model <baseSlug> | --all) [--dry-run]');
      console.log('    Clears a model cooldown or all active cooldowns.');
      console.log('    Example: node bin/mise.mjs models clear-cooldown --model gemini-4-neon');
      console.log('');
      console.log('  sync [--probe] [--reserve <number>] [--dry-run]');
      console.log('    Re-resolves all workers, updates agent frontmatter comments, and syncs assets.');
      console.log('    Example: node bin/mise.mjs models sync --probe');
      console.log('');
      console.log(`Allowed roles: ${ALLOWED_ROLES.join(', ')}`);
      console.log('Allowed efforts: max, xhigh, high, medium, low');
      console.log(`Allowed workers: ${ALLOWED_WORKERS.join(', ')}`);
      return 0;
    }

    if (sub && !ALLOWED_SUBCOMMANDS.has(sub)) {
      console.error(
        `Error: Unknown models subcommand '${sub}'.\n` +
        `Allowed subcommands: status, chain, add, remove, pin, unpin, cooldown, clear-cooldown, sync, probe.\n` +
        `Example: node bin/mise.mjs models status`
      );
      return 1;
    }

    if (sub === 'chain') {
      const role = parsed.values.role;
      if (!role || !ALLOWED_ROLES.includes(role)) {
        console.error(
          `Error: Invalid role '${role || ''}'.\n` +
          `Allowed roles: ${ALLOWED_ROLES.join(', ')}.\n` +
          `Example: node bin/mise.mjs models chain --role depth --models claude-opus-5-5,gemini-4-neon,gemini-4-hydrogen`
        );
        return 1;
      }
      const modelsStr = parsed.values.models;
      const replaceStr = parsed.values.replace;
      if (!modelsStr && !replaceStr) {
        console.error(
          `Error: Missing required flag --models or --replace.\n` +
          `Provide a comma-separated list of model base slugs or an old=new replacement pair.\n` +
          `Example: node bin/mise.mjs models chain --role depth --replace gemini-4-neon=gemini-4-carbon`
        );
        return 1;
      }
      const currentCfg = loadExtendedModelConfig(stateDir);
      let pool = [...(currentCfg.rolePools[role] || DEFAULT_ROLE_POOLS[role] || [])];

      let logLine = '';
      if (replaceStr) {
        if (!replaceStr.includes('=')) {
          console.error(
            `Error: Invalid --replace format '${replaceStr}'. Expected format: oldModel=newModel.\n` +
            `Example: node bin/mise.mjs models chain --role depth --replace gemini-4-neon=gemini-4-carbon`
          );
          return 1;
        }
        const [oldM, newM] = replaceStr.split('=');
        if (pool.includes(oldM)) {
          pool = pool.map((m) => (m === oldM ? newM : m));
        } else {
          pool.push(newM);
        }
        logLine = `Replaced '${oldM}' with '${newM}' in role pool '${role}'. New chain: [${pool.join(', ')}]`;
      } else if (modelsStr) {
        pool = modelsStr.split(',').map((s) => s.trim()).filter(Boolean);
        logLine = `Set role pool '${role}' chain: [${pool.join(', ')}]`;
      }

      if (!isDryRun) {
        const guard = guardModelsPolicyMutation({
          repoRoot,
          stateDir,
          decisionId: parsed.values.decision || null,
          role,
          proposedPool: pool,
        });
        if (!guard.allowed) {
          console.error(guard.error);
          return 1;
        }
        if (logLine) console.log(logLine);
        saveModelConfig(stateDir, { rolePools: { ...currentCfg.rolePools, [role]: pool } });
      } else {
        if (logLine) console.log(logLine);
        console.log('[DRY RUN] Skipped saving models configuration.');
      }
      return 0;
    }

    if (sub === 'add') {
      const modelSlug = parsed.values.model;
      if (!modelSlug) {
        console.error(
          `Error: Missing required flag --model.\n` +
          `Specify the model base slug to add.\n` +
          `Example: node bin/mise.mjs models add --model gemini-5-pro --efforts max,xhigh,high,medium,low --role depth`
        );
        return 1;
      }
      const effortsStr = parsed.values.efforts;
      const allowUnlisted = Boolean(parsed.flags['allow-unlisted']);
      const isListed = Boolean(MODEL_BASE_EFFORTS[modelSlug] || DEFAULT_MODEL_FAMILIES[modelSlug]);
      if (!isListed && !effortsStr && !allowUnlisted) {
        console.error(
          `Error: Unlisted model '${modelSlug}' requires --efforts or --allow-unlisted.\n` +
          `Provide supported efforts or allow unlisted.\n` +
          `Example: node bin/mise.mjs models add --model gemini-5-pro --efforts max,xhigh,high,medium,low --role depth`
        );
        return 1;
      }

      let parsedEfforts = null;
      if (effortsStr) {
        parsedEfforts = effortsStr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        for (const eff of parsedEfforts) {
          if (!EFFORT_LADDER.includes(eff)) {
            console.error(
              `Error: Invalid effort '${eff}'.\n` +
              `Allowed efforts: max, xhigh, high, medium, low.\n` +
              `Example: node bin/mise.mjs models add --model ${modelSlug} --efforts max,xhigh,high,medium,low --role depth`
            );
            return 1;
          }
        }
      }

      const role = parsed.values.role;
      if (role && !ALLOWED_ROLES.includes(role)) {
        console.error(
          `Error: Invalid role '${role}'.\n` +
          `Allowed roles: ${ALLOWED_ROLES.join(', ')}.\n` +
          `Example: node bin/mise.mjs models chain --role depth --models claude-opus-5-5,gemini-4-neon,gemini-4-hydrogen`
        );
        return 1;
      }

      const currentCfg = loadExtendedModelConfig(stateDir);
      const catalogUpdate = { ...(currentCfg.catalog || {}) };
      if (parsedEfforts) {
        catalogUpdate[modelSlug] = { efforts: parsedEfforts };
      }

      const rolePoolsUpdate = { ...(currentCfg.rolePools || {}) };
      if (role) {
        let pool = [...(rolePoolsUpdate[role] || DEFAULT_ROLE_POOLS[role] || [])];
        const position = parsed.values.position === 'end' ? 'end' : 'start';
        if (!pool.includes(modelSlug)) {
          if (position === 'start') {
            pool.unshift(modelSlug);
          } else {
            pool.push(modelSlug);
          }
        }
        rolePoolsUpdate[role] = pool;
      }

      if (!isDryRun) {
        if (role) {
          const guard = guardModelsPolicyMutation({
            repoRoot,
            stateDir,
            decisionId: parsed.values.decision || null,
            role,
            proposedPool: rolePoolsUpdate[role],
          });
          if (!guard.allowed) {
            console.error(guard.error);
            return 1;
          }
        }
        saveModelConfig(stateDir, { catalog: catalogUpdate, rolePools: rolePoolsUpdate });
        console.log(`Added model '${modelSlug}' to configuration.`);
      } else {
        console.log(`[DRY RUN] Would add model '${modelSlug}' to configuration.`);
      }
      return 0;
    }

    if (sub === 'remove') {
      const role = parsed.values.role;
      const modelSlug = parsed.values.model;
      if (!role || !ALLOWED_ROLES.includes(role)) {
        console.error(
          `Error: Invalid role '${role || ''}'.\n` +
          `Allowed roles: ${ALLOWED_ROLES.join(', ')}.\n` +
          `Example: node bin/mise.mjs models remove --role depth --model gemini-4-neon`
        );
        return 1;
      }
      if (!modelSlug) {
        console.error(
          `Error: Missing required flag --model.\n` +
          `Specify the model base slug to remove from role '${role}'.\n` +
          `Example: node bin/mise.mjs models remove --role depth --model gemini-4-neon`
        );
        return 1;
      }
      const currentCfg = loadExtendedModelConfig(stateDir);
      const pool = (currentCfg.rolePools[role] || DEFAULT_ROLE_POOLS[role] || []).filter(
        (m) => m !== modelSlug
      );

      if (!isDryRun) {
        const guard = guardModelsPolicyMutation({
          repoRoot,
          stateDir,
          decisionId: parsed.values.decision || null,
          role,
          proposedPool: pool,
        });
        if (!guard.allowed) {
          console.error(guard.error);
          return 1;
        }
        saveModelConfig(stateDir, { rolePools: { ...currentCfg.rolePools, [role]: pool } });
        console.log(`Removed model '${modelSlug}' from role pool '${role}'. New chain: [${pool.join(', ')}]`);
      } else {
        console.log(`[DRY RUN] Would remove model '${modelSlug}' from role pool '${role}'.`);
      }
      return 0;
    }

    if (sub === 'pin') {
      const workerId = parsed.values.worker;
      if (!workerId || !ALLOWED_WORKERS.includes(workerId)) {
        console.error(
          `Error: Unknown worker '${workerId || ''}'.\n` +
          `Allowed workers: ${ALLOWED_WORKERS.join(', ')}.\n` +
          `Example: node bin/mise.mjs models pin --worker spec-architect --effort high`
        );
        return 1;
      }
      const effort = parsed.values.effort;
      if (effort && !EFFORT_LADDER.includes(effort.toLowerCase())) {
        console.error(
          `Error: Invalid effort '${effort}'.\n` +
          `Allowed efforts: max, xhigh, high, medium, low.\n` +
          `Example: node bin/mise.mjs models pin --worker flash-implementer --effort high`
        );
        return 1;
      }
      const role = parsed.values.role;
      if (role && !ALLOWED_ROLES.includes(role)) {
        console.error(
          `Error: Invalid role '${role}'.\n` +
          `Allowed roles: ${ALLOWED_ROLES.join(', ')}.\n` +
          `Example: node bin/mise.mjs models pin --worker ${workerId} --role depth`
        );
        return 1;
      }
      const workerUpdate = {};
      if (parsed.values.family) workerUpdate.family = parsed.values.family;
      if (effort) workerUpdate.targetEffort = effort.toLowerCase();
      if (parsed.values.slug) workerUpdate.pinnedSlug = parsed.values.slug;
      if (role) workerUpdate.rolePool = role;

      if (!isDryRun) {
        const guard = guardModelsPolicyMutation({
          repoRoot,
          stateDir,
          decisionId: parsed.values.decision || null,
          workerId,
          workerUpdate,
        });
        if (!guard.allowed) {
          console.error(guard.error);
          return 1;
        }
        saveModelConfig(stateDir, { workers: { [workerId]: workerUpdate } });
        console.log(`Pinned override for worker '${workerId}': ${JSON.stringify(workerUpdate)}`);
      } else {
        console.log(`[DRY RUN] Would pin override for worker '${workerId}': ${JSON.stringify(workerUpdate)}`);
      }
      return 0;
    }

    if (sub === 'unpin') {
      const workerId = parsed.values.worker;
      if (!workerId || !ALLOWED_WORKERS.includes(workerId)) {
        console.error(
          `Error: Unknown worker '${workerId || ''}'.\n` +
          `Allowed workers: ${ALLOWED_WORKERS.join(', ')}.\n` +
          `Example: node bin/mise.mjs models unpin --worker spec-architect`
        );
        return 1;
      }
      const currentCfg = loadModelConfig(stateDir);
      const updatedWorkers = { ...(currentCfg.workers || {}) };
      delete updatedWorkers[workerId];
      if (!isDryRun) {
        const guard = guardModelsPolicyMutation({
          repoRoot,
          stateDir,
          decisionId: parsed.values.decision || null,
          workerId,
          isUnpin: true,
        });
        if (!guard.allowed) {
          console.error(guard.error);
          return 1;
        }
        saveModelConfig(stateDir, { workers: updatedWorkers });
        console.log(`Unpinned overrides for worker '${workerId}'.`);
      } else {
        console.log(`[DRY RUN] Would unpin overrides for worker '${workerId}'.`);
      }
      return 0;
    }

    if (sub === 'cooldown') {
      const modelSlug = parsed.values.model;
      if (!modelSlug) {
        console.error(
          `Error: Missing required flag --model.\n` +
          `Specify the model base slug to place on cooldown.\n` +
          `Example: node bin/mise.mjs models cooldown --model gemini-4-neon --ttl 5h --reason "429 quota exhaustion"`
        );
        return 1;
      }
      if (parsed.values.ttl !== undefined) {
        const parsedTtl = parseCooldownDuration(parsed.values.ttl, { strict: true });
        if (parsedTtl === null) {
          console.error(
            `Error: Invalid cooldown duration '${parsed.values.ttl}'.\n` +
            `Allowed formats: '15m', '5h', '3h20m', '7d', positive integer ms, or future ISO-8601 timestamp.\n` +
            `Example: node bin/mise.mjs models cooldown --model ${modelSlug} --ttl 5h --reason "${parsed.values.reason || '429 quota exhaustion'}"`
          );
          return 1;
        }
      }
      const ttl = parsed.values.ttl || '5h';
      const reason = parsed.values.reason || 'Proactive operator cooldown';
      if (!isDryRun) {
        recordModelCooldown({ stateDir, baseSlug: modelSlug, duration: ttl, reason });
        console.log(`Placed '${modelSlug}' on cooldown for ${ttl}. Reason: ${reason}`);
      } else {
        console.log(`[DRY RUN] Would place '${modelSlug}' on cooldown for ${ttl}. Reason: ${reason}`);
      }
      return 0;
    }

    if (sub === 'clear-cooldown') {
      const target = parsed.flags.all ? 'all' : parsed.values.model;
      if (!target) {
        console.error(
          `Error: Missing target model to clear. Specify --model <baseSlug> or --all.\n` +
          `Example: node bin/mise.mjs models clear-cooldown --model gemini-4-neon`
        );
        return 1;
      }
      if (!isDryRun) {
        clearModelCooldown({ stateDir, baseSlug: target });
        console.log(`Cleared cooldown for '${target}'.`);
      } else {
        console.log(`[DRY RUN] Would clear cooldown for '${target}'.`);
      }
      return 0;
    }

    if (sub === 'probe') {
      const reserveThreshold =
        parsed.values.reserve !== undefined ? parseFloat(parsed.values.reserve) : 0.0;
      const probeResult = probeAgyUsageQuota({
        stateDir,
        reserveThreshold,
        dryRun: isDryRun,
      });

      if (isJson) {
        console.log(JSON.stringify(probeResult, null, 2));
        return probeResult.ok ? 0 : 1;
      }

      if (!probeResult.ok) {
        console.error(
          `Error: Failed to probe live agy /usage quota: ${probeResult.error || 'Unknown error'}`
        );
        return 1;
      }

      console.log('=== Live agy Quota Probing (/usage) ===');
      console.log('');
      console.log(
        '| Group | Bucket ID | Window | Remaining Quota | Reset Time | Mapped Models |'
      );
      console.log('|---|---|---|---|---|---|');
      for (const group of probeResult.groups) {
        for (const bucket of group.buckets) {
          const pct = Math.round(bucket.remaining_fraction * 100);
          const modelsStr = bucket.models.join(', ') || '-';
          console.log(
            `| ${group.name} | ${bucket.id} | ${bucket.window} | ${pct}% | ${bucket.reset_time || '-'} | ${modelsStr} |`
          );
        }
      }
      console.log('');

      if (probeResult.triggeredCooldowns && probeResult.triggeredCooldowns.length > 0) {
        console.log('=== Triggered Model Cooldowns ===');
        for (const tc of probeResult.triggeredCooldowns) {
          console.log(
            `- Placed '${tc.baseSlug}' on cooldown until ${tc.resetTime || 'expiry'}. Reason: ${tc.reason}`
          );
        }
        console.log('');
      }

      if (probeResult.clearedCooldowns && probeResult.clearedCooldowns.length > 0) {
        console.log('=== Cleared Stale Model Cooldowns ===');
        for (const cc of probeResult.clearedCooldowns) {
          console.log(`- Cleared stale cooldown for '${cc.baseSlug}'.`);
        }
        console.log('');
      }

      if (
        (!probeResult.triggeredCooldowns || probeResult.triggeredCooldowns.length === 0) &&
        (!probeResult.clearedCooldowns || probeResult.clearedCooldowns.length === 0)
      ) {
        console.log('All model quotas healthy. No cooldown changes triggered.');
        console.log('');
      }

      return 0;
    }

    if (sub === 'sync') {
      const shouldProbe = Boolean(parsed.flags.probe);
      if (shouldProbe) {
        const reserveThreshold =
          parsed.values.reserve !== undefined ? parseFloat(parsed.values.reserve) : 0.0;
        const probeResult = probeAgyUsageQuota({
          stateDir,
          reserveThreshold,
          dryRun: isDryRun,
        });
        if (probeResult.ok) {
          console.log(
            `Probed live agy quota: ${probeResult.triggeredCooldowns.length} triggered, ${probeResult.clearedCooldowns.length} cleared.`
          );
        } else {
          console.warn(`Warning: Quota probe failed (${probeResult.error}), continuing sync.`);
        }
      }
      const resolved = resolveAllWorkerModels({ stateDir, repoRoot });
      if (!isDryRun) {
        const applied = applyPinnedModelsToAgents({
          repoRoot,
          stateDir,
          dryRun: false,
        });
        const synced = syncAssetsToGlobal({ repoRoot, dryRun: false });
        console.log(
          `Pinned models applied to ${applied.updatedFiles.length} agent files (${applied.unchangedFiles.length} unchanged).`
        );
        console.log(
          `Synced assets to global config (${synced.copiedFiles.length} copied, ${synced.unchangedFiles.length} unchanged).`
        );
      } else {
        console.log('[DRY RUN] Skipped writing agent files and global config sync.');
      }
      return 0;
    }

    // Default status inspection or legacy flag support
    const family = parsed.values.family;
    const slug = parsed.values.slug;
    const workerId = parsed.values.worker;
    const effort = parsed.values.effort;

    if (family && slug && !workerId) {
      saveModelConfig(stateDir, { families: { [family]: slug } });
      console.log(`Saved family override in .state/models.json: ${family} -> ${slug}`);
    }

    if (workerId) {
      const workerUpdate = {};
      if (family) workerUpdate.family = family;
      if (effort) workerUpdate.targetEffort = effort;
      if (slug) workerUpdate.pinnedSlug = slug;
      if (Object.keys(workerUpdate).length > 0) {
        saveModelConfig(stateDir, { workers: { [workerId]: workerUpdate } });
        console.log(`Saved worker override for ${workerId}: ${JSON.stringify(workerUpdate)}`);
      }
    }

    const resolved = resolveAllWorkerModels({ stateDir, repoRoot });

    if (isJson) {
      console.log(JSON.stringify(resolved, null, 2));
      return 0;
    }

    console.log('=== Dedicated Pinned Agents & Malleable Model Resolution ===');
    console.log('');
    console.log('| Worker ID | Role / Stage | Family | Target Effort | Resolved Pinned Slug | Status | Fallback |');
    console.log('|---|---|---|---|---|---|---|');
    for (const [wId, w] of Object.entries(resolved.workers)) {
      const stageOrRole = w.stageId || w.role;
      let statusStr = 'Active';
      const targetIdx = EFFORT_LADDER.indexOf(w.targetEffort);
      const resIdx = EFFORT_LADDER.indexOf(w.resolvedEffort);
      if (w.effortUpgraded) {
        statusStr = `Upgraded (${w.targetEffort}->${w.resolvedEffort})`;
      } else if (targetIdx >= 0 && resIdx >= 0 && resIdx > targetIdx) {
        statusStr = 'Downgraded';
      }
      const fallbackStr = w.activeFallback ? 'YES (Cooldown)' : 'no';
      console.log(
        `| ${wId} | ${stageOrRole} | ${w.family} | ${w.targetEffort} | \`${w.resolvedSlug}\` | ${statusStr} | ${fallbackStr} |`
      );
    }
    console.log('');

    if (resolved.cooldownLedger && Object.keys(resolved.cooldownLedger).length > 0) {
      console.log('=== Active Model Cooldowns ===');
      console.log('');
      console.log('| Model Base Slug | Throttled At | Retry After | Reason |');
      console.log('|---|---|---|---|');
      for (const [modelBase, cd] of Object.entries(resolved.cooldownLedger)) {
        console.log(`| \`${modelBase}\` | ${cd.throttledAt} | ${cd.retryAfter} | ${cd.reason || 'Quota'} |`);
      }
      console.log('');
    }

    if ((family || workerId) && !isDryRun) {
      const applied = applyPinnedModelsToAgents({
        repoRoot,
        stateDir,
        resolvedWorkers: resolved.workers,
        dryRun: false,
      });
      const synced = syncAssetsToGlobal({ repoRoot, dryRun: false });
      console.log(
        `Pinned models applied to ${applied.updatedFiles.length} agent files (${applied.unchangedFiles.length} unchanged).`
      );
      console.log(
        `Synced assets to global config (${synced.copiedFiles.length} copied, ${synced.unchangedFiles.length} unchanged).`
      );
    }

    return 0;
  }

  if (parsed.command === 'publish-proof') {
    const isDryRun = Boolean(parsed.flags['dry-run']);
    let repoSlug = parsed.values.repo;

    if (!repoSlug && parsed.values.domain) {
      const domainCfg = getDomainConfig(parsed.values.domain);
      if (domainCfg && domainCfg.repoOwner && domainCfg.repoName) {
        repoSlug = `${domainCfg.repoOwner}/${domainCfg.repoName}`;
      }
    }

    if (!repoSlug) {
      console.error(
        'Error: Missing target repository. Provide --domain <DOMAIN> or --repo <owner/repo>'
      );
      return 1;
    }

    const ticketId = parsed.values.ticket || parsed.values.id;
    if (!ticketId) {
      console.error('Error: Missing ticket ID. Provide --ticket <TICKET_ID>');
      return 1;
    }

    const imagesDir = parsed.values['images-dir'] || parsed.values.imagesDir;
    if (!imagesDir) {
      console.error('Error: Missing images directory. Provide --images-dir <PATH>');
      return 1;
    }

    const prNumber = parsed.values.pr ? parseInt(parsed.values.pr, 10) : null;
    const issueNumber = parsed.values['issue-number']
      ? parseInt(parsed.values['issue-number'], 10)
      : parsed.values.issue
      ? parseInt(parsed.values.issue, 10)
      : null;
    const summary = parsed.values.summary || '';
    const branch = parsed.values['target-branch'] || 'verification-assets';
    const allowMobileOnly = Boolean(parsed.flags['mobile-only']);

    console.log(`Publishing verification proof for ${ticketId} to ${repoSlug} (${branch})...`);
    if (isDryRun) {
      console.log('[DRY RUN] Simulating proof upload and comment generation.');
    }

    try {
      const result = publishVerificationProof({
        repoSlug,
        ticketId,
        imagesDir,
        prNumber,
        issueNumber,
        summary,
        branch,
        dryRun: isDryRun,
        stateDir,
        allowMobileOnly,
      });

      console.log(`Successfully processed ${result.uploadedCount} proof screenshots.`);
      if (result.imageUrls.length > 0) {
        console.log('Image URLs:');
        for (const url of result.imageUrls) {
          console.log(` - ${url}`);
        }
      }
      if (result.prCommented) {
        const verb = result.prCommentUpdated ? 'Updated' : 'Posted';
        console.log(`${verb} verification proof comment on PR #${prNumber}.`);
      }
      if (result.issueCommented) {
        const verb = result.issueCommentUpdated ? 'Updated' : 'Posted';
        console.log(`${verb} verification proof comment on Issue #${issueNumber}.`);
      }
      if (result.proofPublished) {
        console.log(`Stamped proofPublished into .state/pipeline/${ticketId}/manifest.json.`);
      }
      return 0;
    } catch (err) {
      console.error(`Error publishing verification proof: ${err.message}`);
      return 1;
    }
  }

  if (parsed.command === 'maintain') {
    const project = parsed.values.project || parsed.values.domain || 'OS';
    const mode = parsed.values.mode || 'audit';
    const target = parsed.values.target || null;
    const isJson = Boolean(parsed.flags.json);
    const dryRun = Boolean(parsed.flags['dry-run']);

    let projectDir;
    let domainId = null;
    if (project === 'OS' || project === 'personal-os') {
      projectDir = repoRoot;
      domainId = 'OS';
    } else if (DOMAIN_REGISTRY[project]) {
      projectDir = DOMAIN_REGISTRY[project].localPath;
      domainId = project;
    } else if (fs.existsSync(path.resolve(repoRoot, project))) {
      projectDir = path.resolve(repoRoot, project);
    } else if (fs.existsSync(path.resolve(project))) {
      projectDir = path.resolve(project);
    } else {
      projectDir = path.resolve(repoRoot, project);
      domainId = project;
    }

    const scanPath = target ? path.resolve(projectDir, target) : projectDir;

    const auditResult = auditProjectMaintainability(scanPath, {
      domainId,
      scanAllTests: Boolean(parsed.flags.all),
    });
    const slicedRoadmap = sliceMaintainabilityTickets(auditResult, {
      projectName: domainId ? (DOMAIN_REGISTRY[domainId]?.name || domainId) : path.basename(projectDir),
    });

    if (isJson) {
      console.log(JSON.stringify({ auditResult, slicedRoadmap }, null, 2));
      return 0;
    }

    const report = formatMaintainabilityReport(auditResult, slicedRoadmap);
    console.log(report);
    return 0;
  }

  if (parsed.command === 'agents') {
    const sub = parsed.positionals[0] || 'list';
    const isJson = Boolean(parsed.flags.json);
    const isDryRun = Boolean(parsed.flags['dry-run']);

    if (parsed.flags.help || sub === 'help') {
      console.log('Usage: node bin/mise.mjs agents <list|define|check> [options]');
      console.log('');
      console.log('Subcommands:');
      console.log('  list [--json]');
      console.log('    Lists all registered built-in and custom pinned agents.');
      console.log('  define --id <id> --slug <pinnedSlug> --role "<role>" [--skills a,b] [--mcp s1,s2] [--stage <stageId>] [--strict] [--allow-unlisted] [--dry-run] [--json]');
      console.log('    Defines, persists, writes agents/<id>.md, pins .state/models.json, and syncs globally.');
      console.log('  check [--json]');
      console.log('    Audits agents/*.md and registry parity (fails if unpinned or unregistered agent files exist).');
      return 0;
    }

    if (sub === 'list') {
      const list = listPinnedAgents({ repoRoot, stateDir });
      if (isJson) {
        console.log(JSON.stringify(list, null, 2));
      } else {
        console.log('=== Registered Pinned Agents ===');
        console.log('| ID | Source | Tier | Pinned Slug | Strict | Role |');
        console.log('|---|---|---|---|---|---|');
        for (const a of list) {
          console.log(`| ${a.id} | ${a.source} | ${a.modelTier} | \`${a.pinnedSlug}\` | ${a.strictPin ? 'yes' : 'no'} | ${a.role} |`);
        }
      }
      return 0;
    }

    if (sub === 'define') {
      const id = parsed.values.id || parsed.values.worker || parsed.values.agent;
      const slug = parsed.values.slug || parsed.values.model;
      const role = parsed.values.role || parsed.values.why || parsed.values.title;
      const skills = parsed.values.skills
        ? parsed.values.skills.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const mcpServers = parsed.values.mcp
        ? parsed.values.mcp.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const stageId = parsed.values.stage || null;
      const allowUnlisted = Boolean(parsed.flags['allow-unlisted']);
      const strictPin = parsed.flags.strict !== undefined ? Boolean(parsed.flags.strict) : true;

      try {
        const result = definePinnedAgent({
          id,
          slug,
          role,
          skills,
          mcpServers,
          stageId,
          strictPin,
          instructions: parsed.values.instructions || '',
          repoRoot,
          stateDir,
          allowUnlisted,
          dryRun: isDryRun,
        });
        if (isJson) {
          console.log(JSON.stringify(result, null, 2));
        } else if (isDryRun) {
          console.log(`[DRY RUN] Would define pinned agent '${result.agent.id}' -> ${result.agent.pinnedSlug}`);
        } else {
          console.log(`Defined & synced pinned agent '${result.agent.id}' (${result.agent.pinnedSlug}) at ${result.agentPath}.`);
        }
        return 0;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        return 1;
      }
    }

    if (sub === 'check') {
      const report = validateAgentRegistry({ repoRoot, stateDir });
      if (isJson) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(`Agent registry audit: ${report.totalWorkers} workers (${report.builtInCount} built-in, ${report.customCount} custom) -> ${report.valid ? 'VALID' : 'FAILED'}`);
        for (const e of report.errors) console.error(`  [ERROR] ${e}`);
        for (const w of report.warnings) console.warn(`  [WARN] ${w}`);
      }
      return report.valid ? 0 : 1;
    }

    console.error(`Error: Unknown agents subcommand '${sub}'. Allowed: list, define, check.`);
    return 1;
  }

  if (parsed.command === 'dispatch') {
    if (parsed.flags.help || parsed.positionals[0] === 'help') {
      console.log('Usage: node bin/mise.mjs dispatch --worker <id> --intent "<why model & effort fit>" (--prompt "<task>" | --prompt-file <path>) [options]');
      console.log('');
      console.log('Options:');
      console.log('  --worker <id>                  Registered pinned worker ID (e.g. neon-low-implementer, neon-medium-implementer, neon-high-implementer)');
      console.log('  --intent "<rationale>"         REQUIRED rationale explaining why this model and effort suit the task');
      console.log('  --prompt "<task>"              Task prompt passed to agy --agent');
      console.log('  --prompt-file <path>           Read UTF-8 task prompt directly from file (recommended on Windows PowerShell 5.1)');
      console.log('  --slug <pinnedSlug>            Intentional pinned slug selection (e.g. gemini-4-neon-low, gemini-4-neon-medium)');
      console.log('  --model <base> --effort <lvl>  Explicit model + effort override (rejected on strictPin=true workers)');
      console.log('  --resume <jobId|convId>        Resume a previous warm worker session via agy --conversation');
      console.log('  --force-resume                 Override stale-resume guard (> 30m idle with > 100K prior context)');
      console.log('  --cwd <dir>                    Workspace directory passed to --add-dir');
      console.log('  --ticket <AGE-X>               Optional Linear ticket ID');
      console.log('  --domain <OS|EXP|GAME|...>     Target domain (inferred from --cwd, fallback OS)');
      console.log('  --stage <STAGE_X>              Funnel stage identifier');
      console.log('  --decision <id[,id2]>          Verified decision ID(s) to inject as [OPERATOR_DECISION_CONTRACT]');
      console.log('  --override-tripwire "<reason>" Override §0 Recurrence Tripwire with operator-approved reason');
      console.log('  --heartbeat-ms <ms>            Live pulse interval in ms (default 20000)');
      console.log('  --dry-run [--json]             Validate intent & resolved model/effort without spawning agy');
      return 0;
    }
    const workerId = parsed.values.worker;
    const inlinePrompt = parsed.values.prompt;
    const promptFileArg = parsed.values['prompt-file'];
    const hasPromptFileFlag = Boolean(promptFileArg || parsed.flags['prompt-file']);
    const intent = parsed.values.intent || '';
    const slug = parsed.values.slug || null;
    const model = parsed.values.model || null;
    const effort = parsed.values.effort || null;
    const resume = parsed.values.resume || parsed.values.conversation || null;
    const forceResume = Boolean(parsed.flags['force-resume']);
    if (!workerId) {
      console.error('Error: --worker is required for dispatch.');
      return 1;
    }
    if (parsed.positionals.length > 0 && (inlinePrompt || hasPromptFileFlag)) {
      const preview = parsed.positionals
        .slice(0, 5)
        .map((p) => JSON.stringify(p))
        .join(', ');
      const suffix =
        parsed.positionals.length > 5 ? ` (+${parsed.positionals.length - 5} more)` : '';
      console.error(
        `Error: Unexpected extra positional argument(s) passed to dispatch: ${preview}${suffix}. ` +
          'This usually indicates Windows PowerShell 5.1 split unescaped quotes or backticks in --prompt. ' +
          'Write the prompt to a UTF-8 file and pass --prompt-file <path> instead.'
      );
      return 1;
    }
    if (inlinePrompt && hasPromptFileFlag) {
      console.error('Error: Specify either --prompt or --prompt-file for dispatch, not both.');
      return 1;
    }
    let prompt = inlinePrompt;
    if (hasPromptFileFlag) {
      if (!promptFileArg) {
        console.error('Error: --prompt-file requires a file path.');
        return 1;
      }
      const resolvedPromptFile = path.resolve(promptFileArg);
      let rawPrompt;
      try {
        rawPrompt = fs.readFileSync(resolvedPromptFile, 'utf8');
      } catch (err) {
        console.error(`Error: Failed to read --prompt-file '${promptFileArg}': ${err.message}`);
        return 1;
      }
      prompt = rawPrompt.replace(/^\uFEFF/, '');
      if (!prompt.trim()) {
        console.error(`Error: --prompt-file '${promptFileArg}' is empty.`);
        return 1;
      }
    }
    if (!prompt) {
      console.error('Error: --prompt or --prompt-file is required for dispatch.');
      return 1;
    }
    if (!intent.trim()) {
      console.error('Error: --intent "<why this model & effort fit the work>" is required when dispatching with intent.');
      return 1;
    }
    const workspaceDir = parsed.values.cwd || repoRoot;
    const ticketId = parsed.values.ticket || null;
    const domainId =
      parsed.values.domain || inferDomainFromPath(workspaceDir, { stateDir, fallback: 'OS' });
    const stageId = parsed.values.stage || null;
    const decisionIds = parsed.values.decision
      ? parsed.values.decision.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    const claims = parsed.values.claims
      ? (parsed.values.claims.includes(';') ? parsed.values.claims.split(';') : parsed.values.claims.split(',')).map((s) => s.trim()).filter(Boolean)
      : [];
    let timeoutMs = 7200000;
    if (parsed.values.timeout !== undefined || parsed.flags.timeout) {
      const rawTimeout =
        parsed.values.timeout === undefined ? '' : String(parsed.values.timeout).trim();
      if (!/^\d+$/.test(rawTimeout) || Number(rawTimeout) <= 0) {
        console.error(
          `Error: --timeout must be a positive integer in milliseconds (received '${parsed.values.timeout ?? ''}'). Example: --timeout 1800000`
        );
        return 1;
      }
      timeoutMs = Number(rawTimeout);
    }
    let heartbeatIntervalMs = 20000;
    if (parsed.values['heartbeat-ms'] !== undefined || parsed.flags['heartbeat-ms']) {
      const rawHeartbeat =
        parsed.values['heartbeat-ms'] === undefined
          ? ''
          : String(parsed.values['heartbeat-ms']).trim();
      if (!/^\d+$/.test(rawHeartbeat) || Number(rawHeartbeat) <= 0) {
        console.error(
          `Error: --heartbeat-ms must be a positive integer in milliseconds (received '${parsed.values['heartbeat-ms'] ?? ''}'). Example: --heartbeat-ms 20000`
        );
        return 1;
      }
      heartbeatIntervalMs = Number(rawHeartbeat);
    }
    const overrideTripwire = parsed.values['override-tripwire'] || null;
    const dryRun = Boolean(parsed.flags['dry-run']);
    const isJson = Boolean(parsed.flags.json);

    let job;
    try {
      const dispatchOptions = {
        workerId,
        prompt,
        intent,
        requireIntent: true,
        slug,
        model,
        effort,
        resume,
        forceResume,
        overrideTripwire,
        ticketId,
        domainId,
        stageId,
        decisionIds,
        workspaceDir,
        repoRoot,
        stateDir,
        claims,
        timeoutMs,
        heartbeatIntervalMs,
        dryRun,
      };
      job = dryRun
        ? dispatchWorkerJob(dispatchOptions)
        : await dispatchWorkerJobLive(dispatchOptions);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      return 1;
    }

    if (isJson) {
      console.log(JSON.stringify(job, null, 2));
    } else {
      console.log(`Dispatched job ${job.jobId} for worker ${job.workerId} (${job.status}).`);
      if (job.intent) console.log(`  Intent: ${job.intent}`);
      if (job.resumedFrom) console.log(`  Resumed: ${job.resumedFrom} -> conversation ${job.resumedConversationId}`);
      if (job.status === 'COMPLETED') {
        console.log(`  Executed slug: ${job.executedSlug} | Conversation: ${job.conversationId || 'n/a'} | Turns: ${job.numTurns} | Wall time: ${job.wallTimeMs}ms`);
      }
    }
    return 0;
  }

  if (parsed.command === 'job') {
    const isJson = Boolean(parsed.flags.json);
    const isList = Boolean(parsed.flags.list);
    const isStats = Boolean(parsed.flags.stats);
    const jobId = parsed.values.id;

    if (isStats) {
      const stats = computeJobStats({ stateDir });
      if (isJson) {
        console.log(JSON.stringify(stats, null, 2));
      } else {
        console.log(`=== Jobs Summary Stats ===`);
        console.log(`Total Jobs: ${stats.totalJobs}`);
        console.log(`Status: ${JSON.stringify(stats.statusBreakdown)}`);
        console.log(`Verdicts: ${JSON.stringify(stats.verdictBreakdown)}`);
        console.log(`Total Tokens: ${stats.totalTokens}`);
        console.log(`Total Tool Calls: ${stats.totalToolCalls} | Errors: ${stats.totalErrors}`);
        console.log(`Avg Wall Time: ${stats.avgWallTimeMs}ms | Fallbacks: ${stats.fallbackCount}`);
      }
      return 0;
    }

    if (isList || (!jobId && !isStats)) {
      const workerId = parsed.values.worker || null;
      const ticketId = parsed.values.ticket || null;
      const limit = parsed.values.limit ? parseInt(parsed.values.limit, 10) : 50;
      const jobs = listJobs({ stateDir, workerId, ticketId, limit });
      if (isJson) {
        console.log(JSON.stringify(jobs, null, 2));
      } else {
        console.log(`Found ${jobs.length} recorded jobs:`);
        for (const j of jobs) {
          console.log(`  [${j.status}] ${j.jobId} (${j.workerId}) - verdict: ${j.verdict || 'none'} - slug: ${j.executedSlug || 'n/a'}`);
        }
      }
      return 0;
    }

    if (jobId) {
      if (parsed.values.verdict) {
        const notes = parsed.values.notes || '';
        const claims = parsed.values.claims
          ? parsed.values.claims.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
        const verifiedByJobId = parsed.values['verified-by-job'] || null;
        const operatorApproved = parsed.values['operator-approved'] || null;
        let updated;
        try {
          updated = recordJobVerdict({
            stateDir,
            jobId,
            verdict: parsed.values.verdict,
            notes,
            claims,
            verifiedByJobId,
            operatorApproved,
          });
        } catch (err) {
          console.error(`Error: ${err.message}`);
          return 1;
        }
        if (isJson) {
          console.log(JSON.stringify(updated, null, 2));
        } else {
          console.log(`Recorded verdict ${parsed.values.verdict} for job ${jobId} (source: ${updated.verdictSource}).`);
        }
        return 0;
      }

      const jobPath = path.join(stateDir, 'jobs', `${jobId}.json`);
      if (!fs.existsSync(jobPath)) {
        console.error(`Error: Job manifest not found for ${jobId}`);
        return 1;
      }
      const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
      if (isJson) {
        console.log(JSON.stringify(job, null, 2));
      } else {
        console.log(`Job Manifest: ${job.jobId} (${job.status})`);
        console.log(`  Worker: ${job.workerId} | Executed: ${job.executedSlug}`);
        console.log(`  Verdict: ${job.verdict || 'PENDING'} | Wall Time: ${job.wallTimeMs}ms`);
      }
      return 0;
    }

    console.error('Error: mise job requires --list, --stats, or --id <jobId>');
    return 1;
  }

  if (parsed.command === 'policy') {
    const sub = parsed.positionals[0] || 'check';
    const isJson = Boolean(parsed.flags.json);
    const isDryRun = Boolean(parsed.flags['dry-run']);

    if (sub === 'check') {
      const report = validatePolicyLock({ repoRoot, stateDir });
      if (isJson) {
        console.log(JSON.stringify(report, null, 2));
      } else if (report.valid) {
        console.log(`Policy lock check: VALID (${POLICY_LOCK_REL_PATH})`);
      } else {
        console.error(
          `Policy lock check: DRIFT DETECTED (${report.diffs.length} diff${report.diffs.length === 1 ? '' : 's'})`
        );
        for (const d of report.diffs) {
          console.error(`  - ${d.path}: ${JSON.stringify(d.lockedValue)} -> ${JSON.stringify(d.currentValue)}`);
        }
      }
      return report.valid ? 0 : 1;
    }

    if (sub === 'approve') {
      const decisionId = parsed.values.decision || null;
      const bootstrapLock = Boolean(parsed.flags['bootstrap-lock']);
      const reason = parsed.values.reason || '';
      if (isDryRun) {
        const check = validatePolicyLock({ repoRoot, stateDir });
        if (isJson) {
          console.log(JSON.stringify({ dryRun: true, diffs: check.diffs, decisionId, bootstrapLock, reason }, null, 2));
        } else {
          console.log(`[DRY RUN] Would approve policy lock (${check.diffs.length} diffs).`);
          for (const d of check.diffs) {
            console.log(`  - ${d.path}: ${JSON.stringify(d.lockedValue)} -> ${JSON.stringify(d.currentValue)}`);
          }
        }
        return 0;
      }

      try {
        const existingLock = readPolicyLock({ repoRoot });
        if (bootstrapLock && existingLock !== null) {
          throw new Error(
            `Cannot use --bootstrap-lock when ${POLICY_LOCK_REL_PATH} already exists; supply a verified --decision <id>.`
          );
        }
        const result = approvePolicyLock({ repoRoot, stateDir, decisionId, reason });
        if (isJson) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(
            `Approved policy lock at ${result.lockPath} (${result.diffs.length} diff${result.diffs.length === 1 ? '' : 's'} updated).`
          );
          if (result.approvedByDecisionId) {
            console.log(`  Decision ID: ${result.approvedByDecisionId}`);
          }
          for (const d of result.diffs) {
            console.log(`  - ${d.path}: ${JSON.stringify(d.lockedValue)} -> ${JSON.stringify(d.currentValue)}`);
          }
        }
        return 0;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        return 1;
      }
    }

    console.error(`Error: Unknown policy subcommand '${sub}'. Allowed: check, approve.`);
    return 1;
  }

  if (parsed.command === 'decisions') {
    const isJson = Boolean(parsed.flags.json);
    const isLatest = Boolean(parsed.flags.latest);
    const idArg = parsed.values.id || null;
    const ticketId = parsed.values.ticket || null;
    const domainId = parsed.values.domain || null;
    const limit = parsed.values.limit ? parseInt(parsed.values.limit, 10) : 50;

    if (idArg) {
      const verified = verifyDecisionRecord({ stateDir, decisionId: idArg });
      if (!verified.valid) {
        if (isJson) {
          console.log(JSON.stringify(verified, null, 2));
        } else {
          console.error(`Error: ${verified.error}`);
        }
        return 1;
      }
      if (isJson) {
        console.log(JSON.stringify(verified.record, null, 2));
      } else {
        console.log(`Decision ${verified.decisionId} (VERIFIED sha256=${verified.actualSha256})`);
        console.log(formatOperatorDecisionContract(verified.record));
      }
      return 0;
    }

    if (isLatest) {
      const latestList = listDecisionRecords({ stateDir, ticketId, domainId, limit: 1 });
      if (latestList.length === 0) {
        if (isJson) {
          console.log(JSON.stringify(null));
        } else {
          console.error('No recorded decisions found.');
        }
        return 1;
      }
      const verified = verifyDecisionRecord({ stateDir, decisionId: latestList[0].decisionId });
      if (!verified.valid) {
        if (isJson) {
          console.log(JSON.stringify(verified, null, 2));
        } else {
          console.error(`Error: ${verified.error}`);
        }
        return 1;
      }
      if (isJson) {
        console.log(JSON.stringify(verified.record, null, 2));
      } else {
        console.log(`Latest decision: ${verified.decisionId} (VERIFIED)`);
        console.log(formatOperatorDecisionContract(verified.record));
      }
      return 0;
    }

    const decisions = listDecisionRecords({ stateDir, ticketId, domainId, limit });
    if (isJson) {
      console.log(JSON.stringify(decisions, null, 2));
    } else {
      console.log(`Found ${decisions.length} recorded decision(s):`);
      for (const d of decisions) {
        console.log(`  [${d.recordedAt}] ${d.decisionId} (domain=${d.domainId || 'n/a'}, ticket=${d.ticketId || 'n/a'}) - ${d.summary}`);
      }
    }
    return 0;
  }

  if (parsed.command === 'radar') {
    const target = (parsed.positionals[0] || '').toLowerCase();
    if (parsed.flags.help || !target || target === 'help') {
      console.log('Usage: node bin/mise.mjs radar blood [--json] [--offline] [--bloodshot-dir <dir>] [--dry-run]');
      console.log('  Checks local Blood + Bloodshot versions against GitHub releases and persists .state/blood-radar.json.');
      return 0;
    }

    if (target === 'blood') {
      const isJson = Boolean(parsed.flags.json);
      const isOffline = Boolean(parsed.flags.offline);
      const isDryRun = Boolean(parsed.flags['dry-run']);
      const snapshot = collectBloodRadar({
        stateDir,
        bloodshotDir: parsed.values['bloodshot-dir'] || undefined,
        offline: isOffline,
        writeSnapshot: !isDryRun,
      });

      if (isJson) {
        console.log(JSON.stringify(snapshot, null, 2));
      } else {
        console.log(formatBloodRadarReport(snapshot));
      }
      return 0;
    }

    console.error(`Error: Unknown radar target '${target}'. Allowed: blood.`);
    return 1;
  }

  if (parsed.command === 'playtest') {
    const sub = (parsed.positionals[0] || '').toLowerCase();
    const isJson = Boolean(parsed.flags.json);

    if (parsed.flags.help || !sub || sub === 'help') {
      console.log('Usage: node bin/mise.mjs playtest <add|list|update|import> [options]');
      console.log(
        `  add    --domain <ID> --reporter <name> --category <${PLAYTEST_CATEGORIES.join('|')}> --severity <${PLAYTEST_SEVERITIES.join('|')}> --room "<room>" --note "<text>" [--clip "<path>"] [--timestamp "<sec>"] [--build "<ref>"] [--json]`
      );
      console.log('  list   [--domain <ID>] [--status <OPEN|IN_PROGRESS|FIXED|VERIFIED_BY_CRITIC|WONT_FIX>] [--severity <P1|P2|P3>] [--limit 50] [--json]');
      console.log(
        `  update --id <pt-id> --status <${PLAYTEST_STATUSES.join('|')}> [--verified-by-job <jobId>] [--notes "<text>"] [--json]`
      );
      console.log('  import --file <jsonPath> [--json]');
      return 0;
    }

    if (sub === 'add') {
      try {
        const result = addPlaytestItem({
          stateDir,
          domainId: parsed.values.domain || 'GAME',
          reporter: parsed.values.reporter || 'operator',
          category: parsed.values.category,
          severity: parsed.values.severity || 'P2',
          room: parsed.values.room || '',
          note: parsed.values.note,
          videoClipPath: parsed.values.clip || null,
          timestampSec: parsed.values.timestamp ?? null,
          buildRef: parsed.values.build || null,
        });
        if (isJson) {
          console.log(JSON.stringify(result, null, 2));
        } else if (result.corroborated) {
          console.log(
            `Corroborated playtest item ${result.item.id} [${result.item.domainId}|${result.item.severity}|${result.item.category}] (reports=${result.item.corroborationCount}): ${result.item.note}`
          );
        } else {
          console.log(
            `Added playtest item ${result.item.id} [${result.item.domainId}|${result.item.severity}|${result.item.category}]: ${result.item.note}`
          );
        }
        return 0;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        return 1;
      }
    }

    if (sub === 'list') {
      const limit = parsed.values.limit ? parseInt(parsed.values.limit, 10) : 50;
      const items = listPlaytestItems({
        stateDir,
        domainId: parsed.values.domain || null,
        status: parsed.values.status || null,
        severity: parsed.values.severity || null,
        limit,
      });
      if (isJson) {
        console.log(JSON.stringify(items, null, 2));
      } else if (items.length === 0) {
        console.log('No playtest feedback items match the current filters.');
      } else {
        console.log(`Found ${items.length} playtest item(s):`);
        for (const item of items) {
          const roomSuffix = item.room ? ` (${item.room})` : '';
          const repSuffix = (item.corroborationCount || 1) > 1 ? ` [x${item.corroborationCount}]` : '';
          console.log(
            `  ${item.id} [${item.domainId}|${item.severity}|${item.category}|${item.status}]${roomSuffix}${repSuffix}: ${item.note}`
          );
        }
      }
      return 0;
    }

    if (sub === 'update') {
      try {
        const updated = updatePlaytestItem({
          stateDir,
          id: parsed.values.id,
          status: parsed.values.status,
          notes: parsed.values.notes || '',
          verifiedByJobId: parsed.values['verified-by-job'] || null,
        });
        if (isJson) {
          console.log(JSON.stringify(updated, null, 2));
        } else {
          const verSuffix = updated.verifiedByJobId ? ` (verifiedByJobId=${updated.verifiedByJobId})` : '';
          console.log(`Updated playtest item ${updated.id} -> ${updated.status}${verSuffix}`);
        }
        return 0;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        return 1;
      }
    }

    if (sub === 'import') {
      try {
        const summary = importPlaytestBundle({
          stateDir,
          filePath: parsed.values.file,
        });
        if (isJson) {
          console.log(JSON.stringify(summary, null, 2));
        } else {
          console.log(
            `Imported playtest bundle: ${summary.imported} imported, ${summary.corroborated} corroborated, ${summary.skipped} skipped.`
          );
        }
        return 0;
      } catch (err) {
        console.error(`Error: ${err.message}`);
        return 1;
      }
    }

    console.error(`Error: Unknown playtest subcommand '${sub}'. Allowed: add, list, update, import.`);
    return 1;
  }

  const isStatus = Boolean(parsed.flags.status) || parsed.command === 'status';
  const isDryRun = Boolean(parsed.flags['dry-run']);

  const snapshot = buildStationSnapshot({
    repoRoot,
    stateDir,
    dryRun: isDryRun,
  });

  if (isStatus || isDryRun) {
    const briefing = renderBriefingMarkdown(snapshot);
    console.log(briefing);
    return 0;
  }

  console.log('Station snapshot written to .state/station.json.');
  const child = launchSousSession({
    repoRoot,
    snapshot,
    extraGoal: parsed.values.goal || '',
  });
  if (child && typeof child.on === 'function') {
    return await new Promise((resolve) => {
      child.on('error', (err) => {
        console.error(`Failed to launch sous session: ${err.message}`);
        resolve(1);
      });
      child.on('exit', (code) => {
        resolve(code ?? 0);
      });
    });
  }
  return 0;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runCli().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(`Fatal error in mise: ${err.message}`);
      process.exitCode = 1;
    }
  );
}
