import { spawn } from 'node:child_process';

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
