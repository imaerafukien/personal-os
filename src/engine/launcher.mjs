import { spawn } from 'node:child_process';
import path from 'node:path';
import { resolveAllWorkerModels } from './model-resolver.mjs';

export function buildSousPrompt(snapshot, extraGoal = '') {
  const domainCount = snapshot && Array.isArray(snapshot.domains) ? snapshot.domains.length : 4;
  const issueCount = snapshot && typeof snapshot.totalLinearIssues === 'number' ? snapshot.totalLinearIssues : 0;
  const proposalCount =
    snapshot && Array.isArray(snapshot.pendingProposals) ? snapshot.pendingProposals.length : 0;
  const topDispatch =
    snapshot && Array.isArray(snapshot.autoDispatchQueue) && snapshot.autoDispatchQueue.length > 0
      ? snapshot.autoDispatchQueue[0]
      : null;

  const sections = [
    `Station ready (${domainCount} domains, ${issueCount} Linear issues, ${proposalCount} pending proposals).`,
  ];

  if (topDispatch) {
    const target =
      topDispatch.linkedLinearId ||
      topDispatch.ticketId ||
      topDispatch.branch ||
      topDispatch.title;
    sections.push(
      `Top L3 dispatch: [${topDispatch.domainId}] ${topDispatch.action} (${target}).`
    );
  }

  sections.push(
    'Read .state/briefing.md and .state/station.json first, then present executive station summary and dispatch ready L3 work.'
  );

  if (extraGoal && extraGoal.trim().length > 0) {
    sections.push(`Operator directive: ${extraGoal.trim()}`);
  }

  return sections.join(' ');
}

/**
 * Builds the array of CLI arguments to spawn agy for sous with resolved model and effort.
 *
 * @param {object} params
 * @param {string} [params.repoRoot=process.cwd()]
 * @param {object} [params.snapshot={}]
 * @param {string} [params.stateDir]
 * @param {string} [params.extraGoal='']
 * @returns {string[]} CLI arguments array
 */
export function buildSousLaunchArgs({
  repoRoot = process.cwd(),
  snapshot = {},
  stateDir,
  extraGoal = '',
} = {}) {
  const resolvedStateDir = stateDir || path.join(repoRoot, '.state');
  let modelBase = 'gemini-4-argon';
  let effort = 'high';

  try {
    const resolved = resolveAllWorkerModels({ stateDir: resolvedStateDir, repoRoot });
    if (resolved?.workers?.sous) {
      modelBase = resolved.workers.sous.resolvedBaseSlug || modelBase;
      effort = resolved.workers.sous.resolvedEffort || effort;
    }
  } catch {}

  const prompt = buildSousPrompt(snapshot, extraGoal);
  return [
    '--agent',
    'sous',
    '--model',
    modelBase,
    '--effort',
    effort,
    '--add-dir',
    repoRoot,
    '-i',
    prompt,
  ];
}

function defaultSpawnFn(command, args, options = {}) {
  return spawn(command, args, {
    stdio: 'inherit',
    windowsHide: false,
    ...options,
  });
}

export function launchSousSession({
  repoRoot = process.cwd(),
  snapshot,
  stateDir,
  extraGoal = '',
  spawnFn = defaultSpawnFn,
} = {}) {
  const args = buildSousLaunchArgs({
    repoRoot,
    snapshot,
    stateDir,
    extraGoal,
  });
  return spawnFn('agy', args, { cwd: repoRoot });
}
