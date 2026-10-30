export function reduceStationSnapshot({
  timestamp = new Date().toISOString(),
  domains = [],
  gitStatuses = [],
  githubStatuses = [],
  linearIssues = { issues: [], byDomain: {} },
  reportData = { reports: [], pendingProposals: [] },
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
    recentReportsCount: (reportData.reports || []).length,
    sync: {
      changed: syncResult.changed,
      copiedCount: syncResult.copiedFiles.length,
      unchangedCount: syncResult.unchangedFiles.length,
    },
    readyForSous: true,
  };
}

function formatGitStatusLabel(git) {
  if (!git.exists) return 'Not cloned';
  if (git.error) return 'Git error';
  if (git.isClean) return 'Clean';
  return `${git.uncommittedCount} uncommitted`;
}

function formatGitHubPrLabel(github) {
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
  lines.push('  Mise["mise (Station Prep)"] --> Snapshot[".state/station.json"]');
  lines.push('  Snapshot --> Sous["sous (Chief of Staff)"]');
  for (const d of snapshot.domains) {
    const cleanLabel = formatGitStatusLabel(d.git);
    lines.push(`  Sous --> ${d.domainId}["${d.domainId}: ${d.name} (${cleanLabel})"]`);
  }
  lines.push('```');
  lines.push('');

  lines.push('## Domain Overview');
  lines.push('');
  lines.push('| Domain | Project | Model | Branch | Git Status | Open PRs | Linear Items |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const d of snapshot.domains) {
    const gitLabel = formatGitStatusLabel(d.git);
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

  lines.push('## Worker Self-Healing Proposals');
  lines.push('');
  if (snapshot.pendingProposals.length === 0) {
    lines.push('No pending proposals. Domain rules and skills are aligned.');
  } else {
    lines.push('| Proposal ID | Worker | Domain | Kind | Title | Target File |');
    lines.push('|---|---|---|---|---|---|');
    for (const p of snapshot.pendingProposals) {
      lines.push(`| \`${p.id}\` | ${p.workerId} | ${p.domainId} | ${p.kind} | ${p.title} | \`${p.target}\` |`);
    }
    lines.push('');
    lines.push('To promote a proposal into git-tracked rules or skills, run:');
    lines.push('```bash');
    lines.push('mise promote --id <proposal-id>');
    lines.push('```');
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
