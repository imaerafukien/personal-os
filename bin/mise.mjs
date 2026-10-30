#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  syncAssetsToGlobal,
  buildStationSnapshot,
  renderBriefingMarkdown,
  writeWorkerReport,
  promoteProposal,
  launchSousSession,
} from '../src/index.mjs';

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BOOLEAN_FLAGS = new Set(['dry-run', 'status', 'json', 'help']);
const SUBCOMMANDS = new Set(['sync', 'report', 'promote', 'status']);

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
      if (
        !BOOLEAN_FLAGS.has(key) &&
        i + 1 < args.length &&
        !args[i + 1].startsWith('-') &&
        !SUBCOMMANDS.has(args[i + 1])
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
      if (!parsed.command) {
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
    console.log(`Synced ${result.copiedFiles.length} files to global config (${result.unchangedFiles.length} unchanged).`);
    for (const file of result.copiedFiles) {
      console.log(`  + ${file}`);
    }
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
      console.error('Usage: mise report --worker <id> --domain <domain> --kind <rule|skill> --title <t> --target <path> --content <c> [--why <w>]');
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
    const proposalId = parsed.values.id;
    const ticketId = parsed.values.ticket || 'age-5';
    const dryRun = Boolean(parsed.flags['dry-run']);
    const createBranchAndPr = Boolean(parsed.flags.branch);
    if (!proposalId) {
      console.error('Usage: mise promote --id <proposal-id> [--ticket <age-num>] [--branch] [--dry-run]');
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
    } else {
      console.log(
        `Promoted ${proposalId} to ${result.targetPath}. Archived: ${result.archivedTo || 'pending sibling proposals remain'}.`
      );
    }
    return 0;
  }

  const isStatus = Boolean(parsed.flags.status);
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
  launchSousSession({
    repoRoot,
    snapshot,
    extraGoal: parsed.values.goal || '',
  });
  return 0;
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  runCli()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`mise error: ${err.message}`);
      process.exit(1);
    });
}
