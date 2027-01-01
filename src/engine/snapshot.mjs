import { PIPELINE_STAGES, WORKER_REGISTRY } from '../domain/registry.mjs';

const CATEGORY_ORDER = {
  OUTCOME_REVIEW_PR: 1,
  GATE_1_EXECUTIVE_ALIGNMENT: 2,
  GATE_2_TRADEOFF_SELECTION: 2,
  L4_PRODUCTION_RELEASE_GATE: 2,
  STAGE_1_CONTEXT: 3,
  STAGE_2_SPEC: 3,
  STAGE_3_IMPLEMENTATION: 3,
  STAGE_4_REVIEW: 3,
  STAGE_5_VERIFICATION: 3,
  STAGE_6_RELEASE: 3,
  GAME_STUDIO_LOOP: 4,
  DISCOVERY_FAST_LOOP: 4,
  BOOTSTRAP_DOMAIN_WORKSPACE: 5,
};

const normPriority = (p) => (p === 0 || p === null || p === undefined ? 999 : p);

export function buildAutoDispatchQueue({
  domains = [],
  gitStatuses = [],
  githubStatuses = [],
  linearIssues = { issues: [] },
  projectProfiles = {},
  pipelineManifests = {},
}) {
  const profileMap = new Map();
  if (Array.isArray(projectProfiles)) {
    for (const p of projectProfiles) {
      if (p && p.domainId) profileMap.set(p.domainId, p);
    }
  } else if (projectProfiles instanceof Map) {
    for (const [k, v] of projectProfiles.entries()) {
      profileMap.set(k, v);
    }
  } else if (projectProfiles && typeof projectProfiles === 'object') {
    for (const [key, val] of Object.entries(projectProfiles)) {
      if (val) profileMap.set(val.domainId || key, val);
    }
  }

  const domainMap = new Map();
  for (const d of domains) {
    domainMap.set(d.id, d);
  }

  const ghMap = new Map(githubStatuses.map((s) => [s.domainId, s]));
  const allLinearIssues = Array.isArray(linearIssues?.issues) ? linearIssues.issues : [];

  const queue = [];
  const coveredLinearIds = new Set();
  const coveredGhIssueNumbers = new Set();

  const matchGhNumbers = (text) => {
    if (!text || typeof text !== 'string') return;
    const matches = text.matchAll(/#(\d+)/g);
    for (const match of matches) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num)) coveredGhIssueNumbers.add(num);
    }
  };

  // 1. Open GitHub PRs (Multi-Axis Code & Outcome Review)
  for (const domain of domains) {
    const gh = ghMap.get(domain.id);
    const profile = profileMap.get(domain.id) || domain;
    const openPRs = gh && Array.isArray(gh.openPullRequests) ? gh.openPullRequests : [];
    const domainIssues = allLinearIssues.filter((i) => i.domainId === domain.id);

    const standardsFiles =
      profile.discoveredStandardsFiles && profile.discoveredStandardsFiles.length > 0
        ? profile.discoveredStandardsFiles
        : (profile.standardsFiles || domain.standardsFiles || []);
    const verifyCommand = profile.verifyCommand || domain.verifyCommand || 'npm test';

    const lessonFile = profile.hasLessonMemory
      ? profile.lessonFile
      : profile.lessonFile || domain.lessonFile || null;
    const externalDocs = profile.externalDocs || domain.externalDocs || [];
    const verificationSkill = profile.verificationSkill || domain.verificationSkill || null;

    for (const pr of openPRs) {
      matchGhNumbers(pr.title);
      matchGhNumbers(pr.headRefName);

      let matchedIssue = domainIssues.find(
        (i) =>
          i.gitBranchName &&
          pr.headRefName &&
          (i.gitBranchName === pr.headRefName ||
            i.gitBranchName.includes(pr.headRefName) ||
            pr.headRefName.includes(i.gitBranchName))
      );

      if (!matchedIssue) {
        const prPattern = new RegExp(`(PR\\s*#?\\s*${pr.number}\\b|#${pr.number}\\b)`, 'i');
        matchedIssue = domainIssues.find((i) =>
          prPattern.test(`${i.title} ${i.description || ''}`)
        );
      }

      if (!matchedIssue) {
        matchedIssue = domainIssues.find(
          (i) =>
            (i.status === 'In Progress' || i.statusType === 'started') &&
            !coveredLinearIds.has(i.id)
        );
      }

      let linkedLinearId = null;
      if (matchedIssue) {
        linkedLinearId = matchedIssue.id;
        coveredLinearIds.add(matchedIssue.id);
        matchGhNumbers(matchedIssue.title);
        matchGhNumbers(matchedIssue.description);
      }

      queue.push({
        action: 'OUTCOME_REVIEW_PR',
        stageId: 'STAGE_4_REVIEW',
        autonomyLevel: 'L3',
        worker: 'outcome-reviewer',
        pinnedSlug: PIPELINE_STAGES.STAGE_4_REVIEW.pinnedSlug || 'gemini-4-neon-high',
        modelTier: profile.defaultModelTier || domain.defaultModelTier || 'pro',
        thinkingEffort: 'high',
        preferredModelSeries: 'neon-or-opus',
        domainId: domain.id,
        title: pr.title,
        url: pr.url,
        prNumber: pr.number,
        branch: pr.headRefName,
        verifyCommand,
        standardsFiles,
        linkedLinearId,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    }
  }

  // 2. Active Linear Issues (In Progress or Todo) staged along the Research Funnel
  for (const issue of allLinearIssues) {
    if (coveredLinearIds.has(issue.id)) continue;
    const isStarted = issue.status === 'In Progress' || issue.statusType === 'started';
    const isUnstarted = issue.status === 'Todo' || issue.statusType === 'unstarted';
    if (!isStarted && !isUnstarted) continue;

    matchGhNumbers(issue.title);
    matchGhNumbers(issue.description);

    const domain = domainMap.get(issue.domainId);
    const profile =
      profileMap.get(issue.domainId) ||
      (domain ? { ...domain, onboarded: false } : { onboarded: false });
    const isOnboarded = Boolean(profile.onboarded);

    const standardsFiles =
      profile.discoveredStandardsFiles && profile.discoveredStandardsFiles.length > 0
        ? profile.discoveredStandardsFiles
        : (profile.standardsFiles || domain?.standardsFiles || []);
    const verifyCommand = profile.verifyCommand || domain?.verifyCommand || 'npm test';
    const lessonFile = profile.hasLessonMemory
      ? profile.lessonFile
      : profile.lessonFile || domain?.lessonFile || null;
    const externalDocs = profile.externalDocs || domain?.externalDocs || [];
    const verificationSkill = profile.verificationSkill || domain?.verificationSkill || null;

    const manifest =
      (pipelineManifests && (pipelineManifests[issue.id] || pipelineManifests[issue.ticketId])) ||
      null;

    if (profile.workflowLane === 'GAME_STUDIO') {
      queue.push({
        action: 'GAME_STUDIO_LOOP',
        stageId: null,
        workflowLane: 'GAME_STUDIO',
        autonomyLevel: 'L3',
        worker: 'sous',
        pinnedSlug: 'gemini-4-neon-medium',
        modelTier: 'pro',
        thinkingEffort: 'medium',
        preferredModelSeries: 'neon',
        domainId: issue.domainId || 'GAME',
        ticketId: issue.id,
        priority: issue.priority,
        priorityName: issue.priorityName,
        title: issue.title,
        branch: null,
        verifyCommand,
        standardsFiles,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    } else if (profile.workflowLane === 'DISCOVERY') {
      queue.push({
        action: 'DISCOVERY_FAST_LOOP',
        stageId: null,
        workflowLane: 'DISCOVERY',
        autonomyLevel: 'L2',
        worker: 'sous',
        pinnedSlug: 'gemini-4-neon-low',
        modelTier: 'pro',
        thinkingEffort: 'low',
        preferredModelSeries: 'neon',
        domainId: issue.domainId || 'OS',
        ticketId: issue.id,
        priority: issue.priority,
        priorityName: issue.priorityName,
        title: issue.title,
        branch: null,
        verifyCommand,
        standardsFiles,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    } else if (!isOnboarded) {
      queue.push({
        action: 'BOOTSTRAP_DOMAIN_WORKSPACE',
        stageId: null,
        autonomyLevel: 'L3',
        worker: 'neon-high-implementer',
        pinnedSlug: WORKER_REGISTRY['neon-high-implementer']?.pinnedSlug || 'gemini-4-neon-high',
        modelTier: profile.defaultModelTier || domain?.defaultModelTier || 'pro',
        thinkingEffort: 'high',
        preferredModelSeries: 'neon',
        domainId: issue.domainId || 'OS',
        ticketId: issue.id,
        priority: issue.priority,
        priorityName: issue.priorityName,
        title: issue.title,
        branch: issue.gitBranchName || null,
        verifyCommand,
        standardsFiles,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    } else {
      let action;
      let stageId;
      let autonomyLevel = 'L3';
      let worker = 'neon-high-implementer';
      let pinnedSlug = WORKER_REGISTRY['neon-high-implementer']?.pinnedSlug || 'gemini-4-neon-high';
      let modelTier = profile.defaultModelTier || domain?.defaultModelTier || 'pro';
      let thinkingEffort = 'high';
      let preferredModelSeries = 'neon-or-opus';

      if (manifest?.awaitingExecutiveDecision) {
        action = manifest.executiveGate || 'GATE_1_EXECUTIVE_ALIGNMENT';
        stageId = manifest.currentStage || 'STAGE_1_CONTEXT';
        autonomyLevel = 'L4';
        worker = 'sous';
        pinnedSlug = WORKER_REGISTRY.sous?.pinnedSlug || 'gemini-4-neon-high';
        modelTier = 'pro';
        thinkingEffort = 'high';
        preferredModelSeries = 'neon-or-opus';
      } else {
        stageId = manifest?.currentStage || 'STAGE_1_CONTEXT';
        action = stageId;
        const stageDef = PIPELINE_STAGES[stageId];
        if (stageDef) {
          worker = stageDef.worker || worker;
          pinnedSlug = stageDef.pinnedSlug || pinnedSlug;
          modelTier = stageDef.modelTier || modelTier;
          thinkingEffort = stageDef.thinkingEffort || thinkingEffort;
          preferredModelSeries = stageDef.preferredModelSeries || preferredModelSeries;
          if (stageId === 'STAGE_6_RELEASE') {
            autonomyLevel = 'L4';
          }
        }
      }

      queue.push({
        action,
        stageId,
        autonomyLevel,
        worker,
        pinnedSlug,
        modelTier,
        thinkingEffort,
        preferredModelSeries,
        domainId: issue.domainId || 'OS',
        ticketId: issue.id,
        priority: issue.priority,
        priorityName: issue.priorityName,
        title: issue.title,
        branch: issue.gitBranchName || null,
        verifyCommand,
        standardsFiles,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    }
  }

  // 3. Unlinked Open GitHub Issues in Onboarded Domains
  for (const domain of domains) {
    const profile = profileMap.get(domain.id) || domain;
    if (!profile.onboarded) continue;

    const gh = ghMap.get(domain.id);
    const openIssues = gh && Array.isArray(gh.openIssues) ? gh.openIssues : [];
    const standardsFiles =
      profile.discoveredStandardsFiles && profile.discoveredStandardsFiles.length > 0
        ? profile.discoveredStandardsFiles
        : (profile.standardsFiles || domain.standardsFiles || []);
    const verifyCommand = profile.verifyCommand || domain.verifyCommand || 'npm test';
    const lessonFile = profile.hasLessonMemory
      ? profile.lessonFile
      : profile.lessonFile || domain.lessonFile || null;
    const externalDocs = profile.externalDocs || domain.externalDocs || [];
    const verificationSkill = profile.verificationSkill || domain.verificationSkill || null;

    for (const ghIssue of openIssues) {
      if (coveredGhIssueNumbers.has(ghIssue.number)) continue;
      const ghKey = `GH-${ghIssue.number}`;
      const manifest =
        (pipelineManifests &&
          (pipelineManifests[ghKey] || pipelineManifests[String(ghIssue.number)])) ||
        null;

      let action;
      let stageId;
      let autonomyLevel = 'L3';
      let worker = 'neon-high-implementer';
      let pinnedSlug = WORKER_REGISTRY['neon-high-implementer']?.pinnedSlug || 'gemini-4-neon-high';
      let modelTier = profile.defaultModelTier || domain.defaultModelTier || 'pro';
      let thinkingEffort = 'high';
      let preferredModelSeries = 'neon-or-opus';

      if (manifest?.awaitingExecutiveDecision) {
        action = manifest.executiveGate || 'GATE_1_EXECUTIVE_ALIGNMENT';
        stageId = manifest.currentStage || 'STAGE_1_CONTEXT';
        autonomyLevel = 'L4';
        worker = 'sous';
        pinnedSlug = WORKER_REGISTRY.sous?.pinnedSlug || 'gemini-4-neon-high';
      } else if (manifest?.currentStage) {
        stageId = manifest.currentStage;
        action = stageId;
        const stageDef = PIPELINE_STAGES[stageId];
        if (stageDef) {
          worker = stageDef.worker || worker;
          pinnedSlug = stageDef.pinnedSlug || pinnedSlug;
          modelTier = stageDef.modelTier || modelTier;
          thinkingEffort = stageDef.thinkingEffort || thinkingEffort;
          preferredModelSeries = stageDef.preferredModelSeries || preferredModelSeries;
          if (stageId === 'STAGE_6_RELEASE') autonomyLevel = 'L4';
        }
      } else {
        stageId = 'STAGE_1_CONTEXT';
        action = 'STAGE_1_CONTEXT';
        const stageDef = PIPELINE_STAGES.STAGE_1_CONTEXT;
        if (stageDef) {
          worker = stageDef.worker || worker;
          pinnedSlug = stageDef.pinnedSlug || pinnedSlug;
          modelTier = stageDef.modelTier || modelTier;
          thinkingEffort = stageDef.thinkingEffort || thinkingEffort;
          preferredModelSeries = stageDef.preferredModelSeries || preferredModelSeries;
        }
      }

      queue.push({
        action,
        stageId,
        autonomyLevel,
        worker,
        pinnedSlug,
        modelTier,
        thinkingEffort,
        preferredModelSeries,
        domainId: domain.id,
        githubIssueNumber: ghIssue.number,
        title: ghIssue.title,
        url: ghIssue.url,
        verifyCommand,
        standardsFiles,
        lessonFile,
        externalDocs,
        verificationSkill,
      });
    }
  }

  // Deterministic sorting
  queue.sort((a, b) => {
    const catA = CATEGORY_ORDER[a.action] || 99;
    const catB = CATEGORY_ORDER[b.action] || 99;
    if (catA !== catB) return catA - catB;

    if (catA === 1) {
      if (a.domainId !== b.domainId) return a.domainId.localeCompare(b.domainId);
      return (a.prNumber || 0) - (b.prNumber || 0);
    }

    if (catA === 2 || catA === 3 || catA === 5) {
      // Linear items before unlinked GitHub issues
      if (a.ticketId && !b.ticketId) return -1;
      if (!a.ticketId && b.ticketId) return 1;

      if (a.ticketId && b.ticketId) {
        const pDiff = normPriority(a.priority) - normPriority(b.priority);
        if (pDiff !== 0) return pDiff;
        return (a.ticketId || '').localeCompare(b.ticketId || '');
      }

      if (a.githubIssueNumber && b.githubIssueNumber) {
        if (a.domainId !== b.domainId) return a.domainId.localeCompare(b.domainId);
        return (a.githubIssueNumber || 0) - (b.githubIssueNumber || 0);
      }
    }

    return 0;
  });

  return queue;
}

/**
 * @purpose Reduces collected domain git/GitHub/Linear/project/retrospect/pipeline/playtest signals into the canonical station snapshot object.
 */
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
  projectProfiles = [],
  pipelineManifests = {},
  modelConfig = {},
  playtestQueue = { openCount: 0, items: [] },
}) {
  const gitMap = new Map(gitStatuses.map((s) => [s.domainId, s]));
  const ghMap = new Map(githubStatuses.map((s) => [s.domainId, s]));

  const profMap = Array.isArray(projectProfiles)
    ? new Map(projectProfiles.map((p) => [p.domainId, p]))
    : (projectProfiles instanceof Map
        ? projectProfiles
        : new Map(Object.entries(projectProfiles || {})));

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

    const projectProfile = profMap.get(domain.id) || {
      domainId: domain.id,
      name: domain.name,
      localPath: domain.localPath,
      repoSlug: `${domain.repoOwner}/${domain.repoName}`,
      onboarded: git.exists,
      standardsFiles: domain.standardsFiles || [],
      discoveredStandardsFiles: [],
      verifyCommand: domain.verifyCommand || 'npm test',
      defaultModelTier: domain.defaultModelTier || 'pro',
    };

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
      projectProfile,
    };
  });

  const osIssues = (linearIssues.byDomain && linearIssues.byDomain.OS) || [];

  const autoDispatchQueue = buildAutoDispatchQueue({
    domains,
    gitStatuses,
    githubStatuses,
    linearIssues,
    projectProfiles: profMap,
    pipelineManifests,
  });

  const activeCooldowns = {};
  const ledger = (modelConfig && modelConfig.cooldownLedger) || {};
  const now = Date.now();
  for (const [slug, entry] of Object.entries(ledger)) {
    if (entry && entry.retryAfter) {
      const retryTime = new Date(entry.retryAfter).getTime();
      if (!Number.isNaN(retryTime) && retryTime > now) {
        activeCooldowns[slug] = {
          ...entry,
          remainingMs: retryTime - now,
        };
      }
    }
  }

  const normalizedPlaytestItems = Array.isArray(playtestQueue?.items)
    ? playtestQueue.items
    : [];
  const normalizedPlaytestQueue = {
    openCount:
      typeof playtestQueue?.openCount === 'number'
        ? playtestQueue.openCount
        : normalizedPlaytestItems.length,
    items: normalizedPlaytestItems,
  };

  return {
    timestamp,
    domains: domainSummaries,
    osIssues,
    totalLinearIssues: linearIssues.totalIssues || (linearIssues.issues ? linearIssues.issues.length : 0),
    autoDispatchQueue,
    playtestQueue: normalizedPlaytestQueue,
    pipelineManifests,
    modelCooldowns: activeCooldowns,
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

/**
 * @purpose Sanitizes cell text for single-line Markdown table rendering by collapsing whitespace and escaping pipe delimiters.
 */
function sanitizeMarkdownTableCell(value) {
  return String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

/**
 * @purpose Renders the station snapshot (domains, dispatch queue, playtest feedback queue, Linear queue, retrospect, proposals) into Markdown for .state/briefing.md.
 */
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

  if (snapshot.modelCooldowns && Object.keys(snapshot.modelCooldowns).length > 0) {
    lines.push('### Active Model Cooldowns');
    lines.push('');
    lines.push('| Model | Throttled At | Resets In | Reason |');
    lines.push('|---|---|---|---|');
    for (const [slug, cd] of Object.entries(snapshot.modelCooldowns)) {
      const minutesLeft = Math.ceil(cd.remainingMs / 60000);
      lines.push(`| \`${slug}\` | ${cd.throttledAt} | ~${minutesLeft}m | ${cd.reason || 'Quota exhaustion'} |`);
    }
    lines.push('');
  }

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

  lines.push('## Autonomous Dispatch Queue (Outer Loop · Research Funnel)');
  lines.push('');
  const queue = snapshot.autoDispatchQueue || [];
  if (queue.length === 0) {
    lines.push('No pending items in dispatch queue. All domains and repositories are clear.');
  } else {
    lines.push(
      '| Domain | Stage / Action | Item / Target | Model & Effort | Gate / Verification | Standards & Docs | Lesson Memory |'
    );
    lines.push('|---|---|---|---|---|---|---|');
    for (const item of queue) {
      let targetDesc = '';
      if (item.action === 'OUTCOME_REVIEW_PR') {
        const link = item.linkedLinearId ? ` (${item.linkedLinearId})` : '';
        targetDesc = `PR #${item.prNumber}: ${item.title}${link}`;
      } else if (item.githubIssueNumber) {
        targetDesc = `GitHub #${item.githubIssueNumber}: ${item.title}`;
      } else {
        targetDesc = `**${item.ticketId}** [${item.priorityName || 'Normal'}]: ${item.title}`;
      }
      const standardsList = (item.standardsFiles || []).map((s) => `\`${s}\``);
      const docsList = (item.externalDocs || []).map((d) => `[docs](${d})`);
      const standardsDesc = [...standardsList, ...docsList].join(', ') || 'none';
      const lessonDesc = item.lessonFile ? `\`${item.lessonFile}\`` : 'none';
      const effortDesc = item.thinkingEffort ? ` / \`${item.thinkingEffort}\`` : '';
      const modelOrSlug = item.pinnedSlug || item.modelTier;
      const modelEffortDesc = `${item.worker} (\`${modelOrSlug}\`${effortDesc})`;
      const gateDesc =
        item.action === 'GAME_STUDIO_LOOP'
          ? '`game-studio-loop` (lightweight checkpoint on main; mandatory independent critic + workspace verify)'
          : item.action === 'DISCOVERY_FAST_LOOP'
            ? '`discovery-fast-loop` (verify only, no review)'
            : item.autonomyLevel === 'L4'
              ? `\`${item.action}\` (Executive Gate)`
              : '`project-standards-tests-and-outcome-review`';
      lines.push(
        `| ${item.domainId} | \`${item.action}\` | ${targetDesc} | ${modelEffortDesc} | ${gateDesc} | ${standardsDesc} | ${lessonDesc} |`
      );
    }
  }
  lines.push('');

  const playtestQueue = snapshot.playtestQueue || { openCount: 0, items: [] };
  if (playtestQueue.openCount > 0 && Array.isArray(playtestQueue.items) && playtestQueue.items.length > 0) {
    lines.push('## Playtest Feedback Queue');
    lines.push('');
    lines.push(
      '| ID | Domain | Severity | Category | Status | Room | Reporter | Reports | Note |'
    );
    lines.push('|---|---|---|---|---|---|---|---|---|');
    for (const item of playtestQueue.items) {
      const roomCell = sanitizeMarkdownTableCell(item.room) || 'n/a';
      const reporterCell = sanitizeMarkdownTableCell(item.reporter) || 'operator';
      const reportsCount = Number(item.corroborationCount) || 1;
      const noteCell = sanitizeMarkdownTableCell(item.note);
      lines.push(
        `| \`${item.id}\` | ${item.domainId} | ${item.severity} | ${item.category} | \`${item.status}\` | ${roomCell} | ${reporterCell} | ${reportsCount} | ${noteCell} |`
      );
    }
    lines.push('');
  }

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
    subagentSessionsCount: 0,
    errorCount: 0,
    subagentErrorCount: 0,
    unacknowledgedErrorsCount: 0,
    unacknowledgedSignalsCount: 0,
    signals: [],
    unresolvedMistakes: [],
  };
  lines.push(
    `- Sessions scanned: ${retro.sessionsScanned} (${retro.humanSessionsCount} human, ${retro.subagentSessionsCount ?? 0} subagent), Step errors detected: ${retro.errorCount} (${retro.subagentErrorCount ?? 0} subagent, ${retro.unacknowledgedErrorsCount ?? 0} new)`
  );
  if (Array.isArray(retro.unresolvedMistakes) && retro.unresolvedMistakes.length > 0) {
    lines.push('');
    lines.push('### Unresolved Mistakes & Cures Needed');
    for (const m of retro.unresolvedMistakes.slice(0, 5)) {
      lines.push(`- **\`${m.mistakeId}\`** [${m.type}]: ${m.summary}`);
    }
  }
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
