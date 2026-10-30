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
} from '../src/index.mjs';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOLEAN_FLAGS = new Set(['dry-run', 'status', 'json', 'help', 'all', 'branch']);
const SUBCOMMANDS = new Set(['sync', 'report', 'promote', 'retrospect', 'status', 'dream']);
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

    if (!workerId || !domainId || !kind || !title || !target || !content) {
      console.error(
        'Usage: mise report --worker <id> --domain <domain> --kind <rule|skill|agent|code> --title <t> --target <path> --content <c> [--why <w>]'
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
