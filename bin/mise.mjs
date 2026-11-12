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
  getPipelineManifest,
  advancePipelineStage,
  recordExecutiveDecision,
  listPipelineManifests,
  graduateLesson,
  resolveAllWorkerModels,
  saveModelConfig,
  loadModelConfig,
  applyPinnedModelsToAgents,
  publishVerificationProof,
} from '../src/index.mjs';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOLEAN_FLAGS = new Set(['dry-run', 'status', 'json', 'help', 'all', 'branch', 'tradeoffs']);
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
  'publish-proof',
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
]);

export function parseArgs(args) {
  const parsed = {
    command: null,
    flags: {},
    values: {},
  };

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const isExplicitValueFlag = VALUE_FLAGS.has(key);
      if (
        !BOOLEAN_FLAGS.has(key) &&
        i + 1 < args.length &&
        (isExplicitValueFlag || (!args[i + 1].startsWith('-') && !SUBCOMMANDS.has(args[i + 1])))
      ) {
        parsed.values[key] = args[i + 1];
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
      if (!parsed.command && SUBCOMMANDS.has(arg)) {
        parsed.command = arg;
      } else if (!parsed.command) {
        parsed.command = arg;
      }
      i += 1;
    }
  }

  return parsed;
}

export async function runCli(args = process.argv.slice(2)) {
  const parsed = parseArgs(args);
  const repoRoot = parsed.values['repo-root']
    ? path.resolve(parsed.values['repo-root'])
    : DEFAULT_REPO_ROOT;
  const stateDir = path.join(repoRoot, '.state');

  if (parsed.command === 'sync') {
    const dryRun = Boolean(parsed.flags['dry-run']);
    const result = syncAssetsToGlobal({ repoRoot, dryRun });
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
        'Usage: mise onboard --domain <EXP|GAME|JOB|BIZ> [--path <dir>] [--repo <slug>] [--verify <cmd>] [--model <flash|pro|carbon>] [--autonomy <L1|L2|L3|L4>] [--standards <f1,f2>] [--dry-run]'
      );
      return 1;
    }

    const baseConfig = getDomainConfig(domainId) || { id: domainId, name: domainId };
    const override = {};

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

    if (parsed.values.stage) {
      const updated = advancePipelineStage({
        stateDir,
        ticketId,
        domainId: parsed.values.domain || null,
        stageId: parsed.values.stage,
        status: parsed.values.status || 'COMPLETED',
        summary: parsed.values.summary || '',
        agentId: parsed.values.agent || null,
        hasTradeoffs: Boolean(parsed.flags.tradeoffs),
        bouncedReason: parsed.values['bounced-reason'] || null,
      });
      console.log(
        `Pipeline stage advanced for ticket ${ticketId}. Current stage: ${updated.currentStage} (Awaiting executive decision: ${updated.awaitingExecutiveDecision})`
      );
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

    console.log('=== Dedicated Pinned Agents & Malleable Model Resolution ===');
    console.log('');
    console.log('| Worker ID | Role / Stage | Family | Target Effort | Resolved Pinned Slug | Downgraded |');
    console.log('|---|---|---|---|---|---|');
    for (const [wId, w] of Object.entries(resolved.workers)) {
      const stageOrRole = w.stageId || w.role;
      const downgradedStr = w.downgraded ? 'YES (Fallback)' : 'no';
      console.log(
        `| ${wId} | ${stageOrRole} | ${w.family} | ${w.targetEffort} | \`${w.resolvedSlug}\` | ${downgradedStr} |`
      );
    }
    console.log('');

    if (!isDryRun) {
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
    } else {
      console.log('[DRY RUN] Skipped writing agent files and global config sync.');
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
      return 0;
    } catch (err) {
      console.error(`Error publishing verification proof: ${err.message}`);
      return 1;
    }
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
