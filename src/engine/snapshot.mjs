export function reduceStationSnapshot({
  timestamp = new Date().toISOString(),
  domains = [],
  gitStatuses = [],
  githubStatuses = [],
  linearIssues = { issues: [], byDomain: {} },
  reportData = { reports: [], pendingProposals: [] },
  retrospectData = {
    sessionsScanned: 0,
    humanSessionsCount: 0,
    errorCount: 0,
    signals: [],
    signalsByKind: {},
  },
  autoPromoted = [],
  syncResult = { changed: false, copiedFiles: [], unchangedFiles: [] },
}) {
  const gitMap = new Map(gitStatuses.map((s) => [s.domainId, s]));
  const ghMap = new Map(githubStatuses.map((s) => [s.domainId, s]));

  const domainSummaries = domains.map((domain) => {
    const git = gitMap.get(domain.id) || {
      domainId: domain.id,
      exists: false,
      branch: null,
      isClean: false,
      uncommittedCount: 0,
      error: 'Not evaluated',
    };
    const github = ghMap.get(domain.id) || {
      domainId: domain.id,
      openPullRequests: [],
      openIssues: [],
      error: 'Not evaluated',
    };
    const issues = (linearIssues.byDomain && linearIssues.byDomain[domain.id]) || [];

    return {
      domainId: domain.id,
      name: domain.name,
      linearProjectId: domain.linearProjectId,
      defaultModelTier: domain.defaultModelTier,
      repoSlug: `${domain.repoOwner}/${domain.repoName}`,
      localPath: domain.localPath,
      git,
      github,
      linear: {
        total: issues.length,
        issues,
      },
    };
  });

  const osIssues = (linearIssues.byDomain && linearIssues.byDomain.OS) || [];

  return {
    timestamp,
    domains: domainSummaries,
    osIssues,
    totalLinearIssues: linearIssues.totalIssues || (linearIssues.issues ? linearIssues.issues.length : 0),
    pendingProposals: reportData.pendingProposals || [],
    autoPromoted,
    recentReportsCount: (reportData.reports || []).length,
    retrospect: {
      sessionsScanned: retrospectData.sessionsScanned || 0,
      humanSessionsCount: retrospectData.humanSessionsCount || 0,
      errorCount: retrospectData.errorCount || 0,
      unacknowledgedErrorsCount: retrospectData.unacknowledgedErrorsCount ?? 0,
      unacknowledgedSignalsCount: retrospectData.unacknowledgedSignalsCount ?? 0,
      recentErrors: (retrospectData.recentErrors || []).slice(0, 5),
      signals: (retrospectData.signals || []).slice(0, 10),
    },
    sync: {
      changed: syncResult.changed,
      copiedCount: syncResult.copiedFiles.length,
      unchangedCount: syncResult.unchangedFiles.length,
    },
    readyForSous: true,
  };
}

function formatGitStatusLabel(git, github) {
  if (!git.exists) {
    if (github && github.repoExists === false) return 'Repo not created';
    return 'Not cloned';
  }
  if (git.error) return 'Git error';
  if (git.isClean) return 'Clean';
  return `${git.uncommittedCount} uncommitted`;
}

function formatGitHubPrLabel(github) {
  if (github.repoExists === false) return 'Repo not created';
  if (github.error) return 'Offline / uncreated';
  const count = Array.isArray(github.openPullRequests) ? github.openPullRequests.length : 0;
  return String(count);
}

export function renderBriefingMarkdown(snapshot) {
  const lines = [];

  lines.push('# Personal OS Station Briefing');
  lines.push('');
  lines.push(`Generated at ${snapshot.timestamp}.`);
  lines.push('');

  lines.push('```mermaid');
  lines.push('graph TD');
  lines.push('  Mise["mise (Station Prep)"] --> Retro["retrospect (Session Miner)"]');
  lines.push('  Mise --> AutoPromote["Proactive Auto-Maintainer"]');
  lines.push('  Retro --> Snapshot[".state/station.json"]');
  lines.push('  AutoPromote --> Snapshot');
  lines.push('  Snapshot --> Sous["sous (Chief of Staff & Maintainer)"]');
  for (const d of snapshot.domains) {
    const cleanLabel = formatGitStatusLabel(d.git, d.github);
    lines.push(`  Sous --> ${d.domainId}["${d.domainId}: ${d.name} (${cleanLabel})"]`);
  }
  lines.push('```');
  lines.push('');

  lines.push('## Domain Overview');
  lines.push('');
  lines.push('| Domain | Project | Model | Branch | Git Status | Open PRs | Linear Items |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const d of snapshot.domains) {
    const gitLabel = formatGitStatusLabel(d.git, d.github);
    const prLabel = formatGitHubPrLabel(d.github);
    const branch = d.git.branch || 'n/a';
    lines.push(
      `| ${d.domainId} | ${d.linearProjectId} | ${d.defaultModelTier} | \`${branch}\` | ${gitLabel} | ${prLabel} | ${d.linear.total} |`
    );
  }
  lines.push('');

  lines.push('## Linear Focus Queue');
  lines.push('');
  if (snapshot.osIssues.length > 0) {
    lines.push('### System / OS');
    for (const issue of snapshot.osIssues) {
      lines.push(`- **${issue.id}** [${issue.priorityName}]: ${issue.title} (\`${issue.status}\`)`);
    }
    lines.push('');
  }

  for (const d of snapshot.domains) {
    if (d.linear.issues.length === 0) continue;
    lines.push(`### ${d.domainId}: ${d.name}`);
    for (const issue of d.linear.issues) {
      lines.push(`- **${issue.id}** [${issue.priorityName}]: ${issue.title} (\`${issue.status}\`)`);
    }
    lines.push('');
  }

  lines.push('## Proactive Retrospective Signals');
  lines.push('');
  const retro = snapshot.retrospect || {
    sessionsScanned: 0,
    humanSessionsCount: 0,
    errorCount: 0,
    unacknowledgedErrorsCount: 0,
    unacknowledgedSignalsCount: 0,
    signals: [],
  };
  lines.push(
    `- Sessions scanned: ${retro.sessionsScanned}, Human sessions: ${retro.humanSessionsCount}, Step errors detected: ${retro.errorCount} (${retro.unacknowledgedErrorsCount ?? 0} new)`
  );
  if (Array.isArray(retro.signals) && retro.signals.length > 0) {
    lines.push('');
    for (const sig of retro.signals.slice(0, 6)) {
      const ackLabel = sig.acknowledged ? 'ACK' : 'NEW';
      lines.push(
        `- **[${sig.kinds.join(', ')} · ${ackLabel}]** (session \`${sig.conversationId.slice(0, 8)}\`): ${sig.excerpt}`
      );
    }
  }
  if (Array.isArray(retro.recentErrors) && retro.recentErrors.length > 0) {
    lines.push('');
    lines.push('### Recent Step Errors');
    for (const err of retro.recentErrors.slice(0, 5)) {
      const ackLabel = err.acknowledged ? 'ACK' : 'NEW';
      lines.push(`- [${ackLabel}] (session \`${err.conversationId.slice(0, 8)}\` step ${err.stepIndex}): ${err.error}`);
    }
  }
  lines.push('');

  lines.push('## Proactive Maintainer Actions');
  lines.push('');
  const autoPromoted = snapshot.autoPromoted || [];
  if (autoPromoted.length > 0) {
    lines.push('Upgrades auto-applied during station preparation:');
    for (const item of autoPromoted) {
      lines.push(`- **${item.kind}** \`${item.target}\`: ${item.title} (\`${item.proposalId}\`)`);
    }
    lines.push('');
  }

  if (snapshot.pendingProposals.length === 0) {
    lines.push('No unapplied proposals remaining. Workspace rules, skills, agents, and code are aligned.');
  } else {
    lines.push('| Proposal ID | Worker | Domain | Kind | Title | Target File |');
    lines.push('|---|---|---|---|---|---|');
    for (const p of snapshot.pendingProposals) {
      lines.push(`| \`${p.id}\` | ${p.workerId} | ${p.domainId} | ${p.kind} | ${p.title} | \`${p.target}\` |`);
    }
  }
  lines.push('');

  lines.push('## Station Assets Sync');
  lines.push('');
  lines.push(
    `- Files updated: ${snapshot.sync.copiedCount}, Unchanged: ${snapshot.sync.unchangedCount}, State changed: ${snapshot.sync.changed}`
  );
  lines.push('');

  return lines.join('\n');
}
