import { spawn } from 'node:child_process';

export function buildSousPrompt(snapshot, extraGoal = '') {
  const domainCount = snapshot && Array.isArray(snapshot.domains) ? snapshot.domains.length : 4;
  const issueCount = snapshot && typeof snapshot.totalLinearIssues === 'number' ? snapshot.totalLinearIssues : 0;
  const proposalCount =
    snapshot && Array.isArray(snapshot.pendingProposals) ? snapshot.pendingProposals.length : 0;

  const sections = [
    `Station ready (${domainCount} domains, ${issueCount} Linear issues, ${proposalCount} pending proposals).`,
    'Read .state/briefing.md and .state/station.json first, then present the executive station summary.',
  ];

  if (extraGoal && extraGoal.trim().length > 0) {
    sections.push(`Operator directive: ${extraGoal.trim()}`);
  }

  return sections.join(' ');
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
  extraGoal = '',
  spawnFn = defaultSpawnFn,
}) {
  const prompt = buildSousPrompt(snapshot, extraGoal);
  const args = ['--agent', 'sous', '--add-dir', repoRoot, '-i', prompt];
  return spawnFn('agy', args, { cwd: repoRoot });
}
