import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  DOMAIN_REGISTRY,
  WORKER_REGISTRY,
  PROPOSAL_KINDS,
  SIGNAL_KINDS,
  LINEAR_BASELINE_ISSUES,
  getDomainConfig,
  syncAssetsToGlobal,
  collectGitStatus,
  collectGitHubStatus,
  collectLinearStatus,
  updateLinearCache,
  validateProposalTarget,
  writeWorkerReport,
  ingestWorkerReports,
  stripPromptEnvelopes,
  classifyUserSignal,
  collectSessionRetrospect,
  promoteProposal,
  autoPromotePendingProposals,
  reduceStationSnapshot,
  renderBriefingMarkdown,
  buildSousPrompt,
  buildStationSnapshot,
  GOLDEN_REPLAY_WORLDS,
  buildReplayWorldPool,
  evaluatePolicyReplay,
  comparePoliciesOnReplay,
} from '../src/index.mjs';
import { parseArgs } from '../bin/mise.mjs';

describe('Domain and Worker Registry Invariants', () => {
  it('contains expected domain keys, worker definitions, proposal kinds, and signal kinds', () => {
    const keys = Object.keys(DOMAIN_REGISTRY);
    assert.deepEqual(keys, ['EXP', 'GAME', 'JOB', 'BIZ']);
    assert.equal(getDomainConfig('EXP').linearProjectId, 'P-AGE-1');
    assert.equal(getDomainConfig('UNKNOWN'), null);

    assert.deepEqual(Object.keys(WORKER_REGISTRY), [
      'sous',
      'pro-coder',
      'flash-scanner',
      'self-healer',
      'retrospect',
    ]);
    assert.equal(WORKER_REGISTRY.retrospect.modelTier, 'flash');
    assert.deepEqual(PROPOSAL_KINDS, ['rule', 'skill', 'agent', 'code']);
    assert.deepEqual(SIGNAL_KINDS, ['CORRECTION', 'PREFERENCE', 'FRICTION', 'RECOMMENDATION']);
  });

  it('is frozen against mutation', () => {
    assert.throws(() => {
      DOMAIN_REGISTRY.NEW_DOMAIN = {};
    }, TypeError);
    assert.throws(() => {
      WORKER_REGISTRY.retrospect.modelTier = 'pro';
    }, TypeError);
  });

  it('contains baseline Linear issues AGE-5 through AGE-10', () => {
    assert.equal(LINEAR_BASELINE_ISSUES.length >= 6, true);
    const ids = LINEAR_BASELINE_ISSUES.map((i) => i.id);
    for (const expectedId of ['AGE-5', 'AGE-6', 'AGE-7', 'AGE-8', 'AGE-9', 'AGE-10']) {
      assert.equal(ids.includes(expectedId), true);
    }
    const age5 = LINEAR_BASELINE_ISSUES.find((i) => i.id === 'AGE-5');
    assert.equal(age5.domainId, 'OS');
    assert.equal(age5.projectId, null);
    assert.equal(DOMAIN_REGISTRY.EXP.requiredSkills.includes('outcome-review'), true);
  });

  it('ships valid custom agent definitions and outcome-review skill in repository', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    for (const agentId of Object.keys(WORKER_REGISTRY)) {
      const agentPath = path.join(repoRoot, 'agents', `${agentId}.md`);
      assert.equal(fs.existsSync(agentPath), true, `Missing agent file: ${agentId}.md`);
      const content = fs.readFileSync(agentPath, 'utf8');
      assert.equal(content.includes(`name: ${agentId}`), true);
      assert.equal(content.includes(`model: ${WORKER_REGISTRY[agentId].modelTier}`), true);
      assert.equal(content.includes('subagent: true'), true);
      assert.equal(content.includes('inheritCustomizations: true'), true);
      assert.equal(content.includes('inheritMcp: true'), true);
      assert.equal(content.includes('tools:'), true);
      assert.equal(content.includes('- call_mcp_tool'), false);
      assert.equal(content.includes('- list_resources'), false);
      assert.equal(content.includes('- read_resource'), false);
      assert.equal(content.includes('# Agent System Instructions'), true);
    }

    const sousContent = fs.readFileSync(path.join(repoRoot, 'agents', 'sous.md'), 'utf8');
    assert.equal(sousContent.includes('mainAgent: true'), true);
    assert.equal(sousContent.includes('- run_command'), true);
    assert.equal(sousContent.includes('- write_file'), true);
    assert.equal(sousContent.includes('- edit_file'), true);
    assert.equal(sousContent.includes('- invoke_subagent'), true);

    for (const skillName of ['mise-station', 'linear-github-flow', 'self-healing-loop', 'outcome-review']) {
      const skillPath = path.join(repoRoot, 'skills', skillName, 'SKILL.md');
      assert.equal(fs.existsSync(skillPath), true, `Missing skill: ${skillName}`);
      const skillContent = fs.readFileSync(skillPath, 'utf8');
      assert.equal(
        skillContent.includes('disable-model-invocation: true'),
        false,
        `Skill ${skillName} must not disable model invocation`
      );
    }
    assert.equal(
      fs.existsSync(path.join(repoRoot, 'skills', 'outcome-review', 'references', 'lenses.md')),
      true
    );
  });
});

describe('CLI Argument Parser', () => {
  it('parses subcommand even when preceded by flags', () => {
    const parsed = parseArgs(['--repo-root', 'C:/tmp', '--dry-run', 'sync']);
    assert.equal(parsed.command, 'sync');
    assert.equal(parsed.values['repo-root'], 'C:/tmp');
    assert.equal(parsed.flags['dry-run'], true);
  });

  it('preserves option values that match subcommand names or start with dashes (e.g. YAML frontmatter)', () => {
    const parsed = parseArgs([
      'report',
      '--worker',
      'retrospect',
      '--domain',
      'EXP',
      '--kind',
      'agent',
      '--title',
      'Add worker',
      '--target',
      'agents/new-worker.md',
      '--content',
      '---\nname: new-worker\n---\n# Instructions',
      '--why',
      '- bullet reason',
    ]);
    assert.equal(parsed.command, 'report');
    assert.equal(parsed.values.worker, 'retrospect');
    assert.equal(parsed.values.content, '---\nname: new-worker\n---\n# Instructions');
    assert.equal(parsed.values.why, '- bullet reason');
  });
});

describe('Asset Syncer Idempotency', () => {
  let tempRepoRoot;
  let tempGlobalConfig;

  beforeEach(() => {
    tempRepoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'test-repo-'));
    tempGlobalConfig = fs.mkdtempSync(path.join(os.tmpdir(), 'test-global-'));

    fs.mkdirSync(path.join(tempRepoRoot, 'agents'), { recursive: true });
    fs.mkdirSync(path.join(tempRepoRoot, 'rules'), { recursive: true });
    fs.mkdirSync(path.join(tempRepoRoot, 'skills', 'test-skill'), { recursive: true });

    fs.writeFileSync(path.join(tempRepoRoot, 'agents', 'sous.md'), '# Sous Agent');
    fs.writeFileSync(path.join(tempRepoRoot, 'rules', 'test-rule.md'), '# Test Rule');
    fs.writeFileSync(path.join(tempRepoRoot, 'skills', 'test-skill', 'SKILL.md'), '# Test Skill');
  });

  afterEach(() => {
    fs.rmSync(tempRepoRoot, { recursive: true, force: true });
    fs.rmSync(tempGlobalConfig, { recursive: true, force: true });
  });

  it('copies on initial run, reports unchanged on second run', () => {
    const firstRun = syncAssetsToGlobal({
      repoRoot: tempRepoRoot,
      globalConfigDir: tempGlobalConfig,
      dryRun: false,
    });

    assert.equal(firstRun.changed, true);
    assert.equal(firstRun.copiedFiles.length, 3);
    assert.equal(firstRun.unchangedFiles.length, 0);

    const secondRun = syncAssetsToGlobal({
      repoRoot: tempRepoRoot,
      globalConfigDir: tempGlobalConfig,
      dryRun: false,
    });

    assert.equal(secondRun.changed, false);
    assert.equal(secondRun.copiedFiles.length, 0);
    assert.equal(secondRun.unchangedFiles.length, 3);
  });
});

describe('Collectors Boundaries and Fallbacks', () => {
  it('collectGitStatus gracefully handles nonexistent directory', () => {
    const fakeDomain = {
      id: 'GAME',
      localPath: path.join(os.tmpdir(), 'nonexistent-folder-12345'),
    };
    const res = collectGitStatus(fakeDomain);
    assert.equal(res.domainId, 'GAME');
    assert.equal(res.exists, false);
    assert.equal(res.branch, null);
    assert.equal(res.error, 'Directory not found');
  });

  it('collectGitHubStatus gracefully handles missing or failing gh command', () => {
    const fakeDomain = {
      id: 'EXP',
      repoOwner: 'imaerafukien',
      repoName: 'expense-tracker',
    };
    const failingExec = () => {
      throw new Error('gh not authenticated');
    };
    const res = collectGitHubStatus(fakeDomain, failingExec);
    assert.equal(res.domainId, 'EXP');
    assert.deepEqual(res.openPullRequests, []);
    assert.deepEqual(res.openIssues, []);
    assert.equal(res.error.includes('gh not authenticated'), true);
  });

  it('collectLinearStatus merges baseline issues with cache updates', () => {
    const tempState = fs.mkdtempSync(path.join(os.tmpdir(), 'test-linear-'));
    try {
      updateLinearCache(tempState, [
        {
          id: 'AGE-6',
          title: '[EXP] Updated Title',
          priority: 1,
          priorityName: 'Urgent',
          status: 'Done',
          statusType: 'completed',
          domainId: 'EXP',
        },
      ]);

      const status = collectLinearStatus({ stateDir: tempState });
      const age6 = status.issues.find((i) => i.id === 'AGE-6');
      assert.equal(age6.status, 'Done');
      assert.equal(age6.title, '[EXP] Updated Title');
      const age5 = status.issues.find((i) => i.id === 'AGE-5');
      assert.equal(Boolean(age5), true);
    } finally {
      fs.rmSync(tempState, { recursive: true, force: true });
    }
  });
});

describe('Session Retrospect Collector', () => {
  let tempBrainDir;

  beforeEach(() => {
    tempBrainDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-brain-'));
  });

  afterEach(() => {
    fs.rmSync(tempBrainDir, { recursive: true, force: true });
  });

  it('extracts human turns, strips XML envelopes, classifies 4 signal kinds, and counts step errors', () => {
    const sessionDir = path.join(tempBrainDir, 'session-abc-123', '.system_generated', 'logs');
    fs.mkdirSync(sessionDir, { recursive: true });

    const lines = [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-10-31T04:00:00Z',
        content:
          '<USER_REQUEST>\nThanks. To clarify. I don\'t want to be a maintainer. I\'m expecting sous to be the maintainer and implement changes. For example, I want to add more agents like a retrospect agent. Kinda hard to do that manually.\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\ntime\n</ADDITIONAL_METADATA>',
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'ERROR',
        content: 'tool failed: file does not exist',
      }),
      JSON.stringify({
        step_index: 2,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-10-31T04:01:00Z',
        content: '<USER_REQUEST>\noops, please continue\n</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 3,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-10-31T04:02:00Z',
        content:
          '<USER_REQUEST>\nStation ready (4 domains, 6 Linear issues, 0 pending proposals). Read .state/briefing.md and .state/station.json first, then present the executive station summary.\n</USER_REQUEST>',
      }),
      JSON.stringify({
        step_index: 4,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: '2026-10-31T04:03:00Z',
        content: '<USER_REQUEST>\nwrong, fix it\n</USER_REQUEST>',
      }),
    ];

    fs.writeFileSync(path.join(sessionDir, 'transcript.jsonl'), lines.join('\n'), 'utf8');

    const tempStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-retro-state-'));
    try {
      const res = collectSessionRetrospect({
        brainDir: tempBrainDir,
        stateDir: tempStateDir,
        persistAck: true,
      });
      assert.equal(res.sessionsScanned, 1);
      assert.equal(res.humanSessionsCount, 1);
      assert.equal(res.errorCount, 1);
      assert.equal(res.unacknowledgedErrorsCount, 1);
      assert.equal(res.unacknowledgedSignalsCount, 2);
      assert.equal(res.recentErrors.length, 1);
      assert.equal(res.recentErrors[0].error.includes('file does not exist'), true);
      assert.equal(res.signals.length, 2);
      assert.equal(res.signals[0].excerpt.includes('<USER_REQUEST>'), false);
      assert.deepEqual(res.signals[0].kinds, [
        'CORRECTION',
        'PREFERENCE',
        'FRICTION',
        'RECOMMENDATION',
      ]);
      assert.deepEqual(res.signals[1].kinds, ['CORRECTION']);

      const secondRes = collectSessionRetrospect({
        brainDir: tempBrainDir,
        stateDir: tempStateDir,
        persistAck: true,
      });
      assert.equal(secondRes.unacknowledgedErrorsCount, 0);
      assert.equal(secondRes.unacknowledgedSignalsCount, 0);
      assert.equal(secondRes.signals[0].acknowledged, true);
    } finally {
      fs.rmSync(tempStateDir, { recursive: true, force: true });
    }
  });
});

describe('Report Collector Isolation, 4-Kind Validation, Rollback, and Auto-Promotion', () => {
  let tempDir;
  let stateDir;
  let globalDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-promoter-'));
    stateDir = path.join(tempDir, '.state');
    globalDir = fs.mkdtempSync(path.join(os.tmpdir(), 'test-global-promote-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    fs.rmSync(globalDir, { recursive: true, force: true });
  });

  it('validates all 4 proposal kinds and rejects unsafe workerId or path traversal', () => {
    assert.equal(validateProposalTarget('rule', 'rules/new-rule.md'), 'rules/new-rule.md');
    assert.equal(validateProposalTarget('skill', 'skills/my-skill/SKILL.md'), 'skills/my-skill/SKILL.md');
    assert.equal(validateProposalTarget('agent', 'agents/retrospect.md'), 'agents/retrospect.md');
    assert.equal(validateProposalTarget('code', 'src/collectors/new.mjs'), 'src/collectors/new.mjs');
    assert.equal(validateProposalTarget('code', 'test/mise.test.mjs'), 'test/mise.test.mjs');

    assert.throws(() => validateProposalTarget('rule', '../evil.md'), /escapes repository boundary/);
    assert.throws(() => validateProposalTarget('agent', 'rules/wrong-dir.md'), /must match agents/);
    assert.throws(() => validateProposalTarget('code', 'package.json'), /must match src/);
    assert.throws(
      () =>
        writeWorkerReport({
          stateDir,
          workerId: '../bad',
          domainId: 'EXP',
          summary: 'Bad worker',
          proposals: [],
        }),
      /safe alphanumeric/
    );
  });

  it('preserves sibling pending proposals when promoting one proposal from a multi-proposal report', () => {
    const written = writeWorkerReport({
      stateDir,
      workerId: 'self-healer',
      domainId: 'EXP',
      summary: 'Two rules in one report',
      proposals: [
        {
          id: 'prop-first',
          kind: 'rule',
          title: 'First rule',
          target: 'rules/first.md',
          content: '# First Rule',
        },
        {
          id: 'prop-second',
          kind: 'rule',
          title: 'Second rule',
          target: 'rules/second.md',
          content: '# Second Rule',
        },
      ],
    });

    const firstRes = promoteProposal({
      repoRoot: tempDir,
      stateDir,
      proposalId: 'prop-first',
      dryRun: false,
    });
    assert.equal(firstRes.promoted, true);
    assert.equal(firstRes.allResolved, false);
    assert.equal(firstRes.archivedTo, null);

    const afterFirst = ingestWorkerReports(stateDir);
    assert.equal(afterFirst.pendingProposals.length, 1);
    assert.equal(afterFirst.pendingProposals[0].id, 'prop-second');

    const secondRes = promoteProposal({
      repoRoot: tempDir,
      stateDir,
      proposalId: 'prop-second',
      dryRun: false,
    });
    assert.equal(secondRes.promoted, true);
    assert.equal(secondRes.allResolved, true);
    assert.equal(fs.existsSync(secondRes.archivedTo), true);
    assert.equal(
      fs.existsSync(path.join(stateDir, 'reports', 'self-healer', `${written.reportId}.json`)),
      false
    );
  });

  it('rolls back target file and marks FAILED_VERIFICATION when code proposal fails verification gate', () => {
    const existingCodePath = path.join(tempDir, 'src', 'existing.mjs');
    fs.mkdirSync(path.dirname(existingCodePath), { recursive: true });
    fs.writeFileSync(existingCodePath, 'export const ok = true;\n', 'utf8');

    writeWorkerReport({
      stateDir,
      workerId: 'self-healer',
      domainId: 'EXP',
      summary: 'Broken code fix',
      proposals: [
        {
          id: 'prop-bad-code',
          kind: 'code',
          title: 'Broken patch',
          target: 'src/existing.mjs',
          content: 'SYNTAX ERROR !!!',
        },
      ],
    });

    const res = promoteProposal({
      repoRoot: tempDir,
      stateDir,
      proposalId: 'prop-bad-code',
      verifyFn: () => {
        throw new Error('Test suite failed');
      },
    });

    assert.equal(res.promoted, false);
    assert.equal(res.rolledBack, true);
    assert.equal(fs.readFileSync(existingCodePath, 'utf8'), 'export const ok = true;\n');

    const afterFail = ingestWorkerReports(stateDir);
    assert.equal(afterFail.pendingProposals.length, 0);
  });

  it('auto-promotes pending rule, skill, and agent proposals and syncs them to globalConfigDir', () => {
    writeWorkerReport({
      stateDir,
      workerId: 'retrospect',
      domainId: 'BIZ',
      summary: 'Proactive agent and rule upgrade',
      proposals: [
        {
          id: 'prop-auto-agent',
          kind: 'agent',
          title: 'Add retrospect worker',
          target: 'agents/retrospect.md',
          content: '# Retrospect Worker',
        },
        {
          id: 'prop-auto-rule',
          kind: 'rule',
          title: 'Proactive rule',
          target: 'rules/proactive.md',
          content: '# Proactive Rule',
        },
      ],
    });

    const autoRes = autoPromotePendingProposals({
      repoRoot: tempDir,
      stateDir,
      globalConfigDir: globalDir,
      dryRun: false,
    });

    assert.equal(autoRes.promoted.length, 2);
    assert.equal(fs.existsSync(path.join(tempDir, 'agents', 'retrospect.md')), true);
    assert.equal(fs.existsSync(path.join(globalDir, 'agents', 'retrospect.md')), true);
    assert.equal(fs.existsSync(path.join(globalDir, 'rules', 'proactive.md')), true);
  });
});

describe('Pure Engine Snapshot and Dry-Run Invariants', () => {
  it('reduces snapshot, surfaces collector errors and retrospective signals, and keeps buildSousPrompt compact', () => {
    const domains = [DOMAIN_REGISTRY.EXP];
    const gitStatuses = [
      {
        domainId: 'EXP',
        exists: true,
        branch: 'main',
        isClean: false,
        uncommittedCount: 0,
        error: 'fatal: git corrupt',
      },
    ];
    const githubStatuses = [
      {
        domainId: 'EXP',
        openPullRequests: [],
        openIssues: [],
        error: 'network unreachable',
      },
    ];
    const linearIssues = {
      issues: [{ id: 'AGE-6', title: 'Test Issue', priorityName: 'High', status: 'In Progress' }],
      byDomain: {
        EXP: [{ id: 'AGE-6', title: 'Test Issue', priorityName: 'High', status: 'In Progress' }],
        OS: [{ id: 'AGE-5', title: 'OS Issue', priorityName: 'Urgent', status: 'In Progress' }],
      },
      totalIssues: 2,
    };
    const retrospectData = {
      sessionsScanned: 4,
      humanSessionsCount: 2,
      errorCount: 1,
      signals: [
        {
          conversationId: '082a2a90-f790-4f21-8c4f-bb97e745dea5',
          kinds: ['PREFERENCE', 'RECOMMENDATION'],
          excerpt: 'I want sous to be the maintainer and add a retrospect agent.',
        },
      ],
    };

    const snapshot = reduceStationSnapshot({
      timestamp: '2026-10-31T00:00:00.000Z',
      domains,
      gitStatuses,
      githubStatuses,
      linearIssues,
      retrospectData,
      autoPromoted: [
        {
          proposalId: 'prop-1',
          kind: 'agent',
          target: 'agents/retrospect.md',
          title: 'Add retrospect worker',
        },
      ],
      syncResult: { changed: true, copiedFiles: ['a.md'], unchangedFiles: ['b.md'] },
    });

    const markdown = renderBriefingMarkdown(snapshot);
    assert.equal(markdown.includes('# Personal OS Station Briefing'), true);
    assert.equal(markdown.includes('Git error'), true);
    assert.equal(markdown.includes('Offline / uncreated'), true);
    assert.equal(markdown.includes('## Proactive Retrospective Signals'), true);
    assert.equal(markdown.includes('Add retrospect worker'), true);

    const uncreatedSnapshot = reduceStationSnapshot({
      timestamp: '2026-10-31T00:00:00.000Z',
      domains: [DOMAIN_REGISTRY.GAME],
      gitStatuses: [{ domainId: 'GAME', exists: false, branch: null, isClean: false, uncommittedCount: 0, error: 'Directory not found' }],
      githubStatuses: [{ domainId: 'GAME', repoExists: false, openPullRequests: [], openIssues: [], error: 'Could not resolve to a Repository' }],
      linearIssues: { issues: [], byDomain: {}, totalIssues: 0 },
    });
    const uncreatedMd = renderBriefingMarkdown(uncreatedSnapshot);
    assert.equal(uncreatedMd.includes('Repo not created'), true);

    const prompt = buildSousPrompt(snapshot, 'C:/repo/.state/briefing.md');
    assert.equal(prompt.includes('C:/repo/.state/briefing.md'), true);
    assert.equal(prompt.length < 300, true);
  });

  it('does not write state files when dryRun is true', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'test-dryrun-'));
    const tempGlobal = fs.mkdtempSync(path.join(os.tmpdir(), 'test-dryrun-global-'));
    const tempBrain = fs.mkdtempSync(path.join(os.tmpdir(), 'test-dryrun-brain-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      buildStationSnapshot({
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir: tempGlobal,
        brainDir: tempBrain,
        dryRun: true,
        execFn: () => '',
      });
      assert.equal(fs.existsSync(path.join(stateDir, 'station.json')), false);
      assert.equal(fs.existsSync(path.join(stateDir, 'briefing.md')), false);
      assert.equal(fs.existsSync(path.join(stateDir, 'retrospect.json')), false);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempGlobal, { recursive: true, force: true });
      fs.rmSync(tempBrain, { recursive: true, force: true });
    }
  });
});

describe('Dream-RSI Replay Simulator and Monotonic Gate', () => {
  it('evaluatePolicyReplay() on the deployed policy achieves score === 1 (recall 1, noise rejection 1)', () => {
    const replay = evaluatePolicyReplay();
    assert.equal(replay.score >= 1.0, true);
    assert.equal(replay.signalRecall, 1);
    assert.equal(replay.noiseRejection, 1);
    assert.equal(replay.worldsCount >= 3, true);
    assert.equal(replay.goldenWorldsCount >= 3, true);
  });

  it('comparePoliciesOnReplay() rejects degraded candidate policies with passed === false', () => {
    const degradedRecall = comparePoliciesOnReplay({
      candidatePolicy: {
        classifyFn: (text) => classifyUserSignal(text).filter((k) => k !== 'CORRECTION'),
      },
    });
    assert.equal(degradedRecall.passed, false);
    assert.equal(degradedRecall.candidateScore < degradedRecall.baselineScore, true);
    assert.equal(degradedRecall.delta < 0, true);

    const degradedNoise = comparePoliciesOnReplay({
      candidatePolicy: {
        ignoreFn: (text) => {
          if (/^Station ready/i.test(text)) return false;
          return false;
        },
      },
    });
    assert.equal(degradedNoise.passed, false);
    assert.equal(degradedNoise.candidateScore < degradedNoise.baselineScore, true);
    assert.equal(degradedNoise.delta < 0, true);
  });

  it('buildReplayWorldPool() incorporates both golden worlds and custom brainDir session transcripts', () => {
    const tempBrain = fs.mkdtempSync(path.join(os.tmpdir(), 'dream-brain-'));
    try {
      const sessDir = path.join(tempBrain, 'sess-123', '.system_generated', 'logs');
      fs.mkdirSync(sessDir, { recursive: true });
      const transcriptLines = [
        JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', content: 'to clarify, fix this tool error now' }),
        JSON.stringify({ step_index: 1, status: 'ERROR', error: 'simulated crash' }),
      ];
      fs.writeFileSync(path.join(sessDir, 'transcript.jsonl'), transcriptLines.join('\n'), 'utf8');

      const pool = buildReplayWorldPool({ brainDir: tempBrain, includeGolden: true });
      const golden = pool.filter((w) => w.source === 'golden');
      const history = pool.filter((w) => w.source === 'history');
      assert.equal(golden.length >= 3, true);
      assert.equal(history.length, 1);
      assert.equal(history[0].worldId, 'sess-123');
      assert.equal(history[0].errorStepsCount, 1);
      assert.equal(history[0].turns.length, 2);

      const replay = evaluatePolicyReplay({ worlds: pool });
      assert.equal(replay.historicalSignalsExtracted >= 1, true);
    } finally {
      fs.rmSync(tempBrain, { recursive: true, force: true });
    }
  });

  it('parseArgs([\"dream\", \"--dry-run\"]) parses the dream subcommand', () => {
    const parsed = parseArgs(['dream', '--dry-run']);
    assert.equal(parsed.command, 'dream');
    assert.equal(parsed.flags['dry-run'], true);
  });

  it('promoteProposal enforces replayCheckFn and rolls back when candidate score is degraded', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'dream-promote-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      const reportDir = path.join(stateDir, 'reports', 'pro-coder');
      fs.mkdirSync(reportDir, { recursive: true });
      const targetFile = path.join(tempRepo, 'src', 'policy.mjs');
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.writeFileSync(targetFile, '// original policy\n', 'utf8');

      const reportPath = path.join(reportDir, 'report-1.json');
      fs.writeFileSync(
        reportPath,
        JSON.stringify({
          reportId: 'rep-1',
          workerId: 'pro-coder',
          domainId: 'OS',
          proposals: [
            {
              id: 'prop-degrade',
              kind: 'code',
              title: 'Degrade signal classification',
              target: 'src/policy.mjs',
              content: '// broken policy\n',
              state: 'PENDING',
            },
          ],
        }),
        'utf8'
      );

      const res = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-degrade',
        verifyTests: false,
        replayCheckFn: () => ({
          passed: false,
          baselineScore: 1.0,
          candidateScore: 0.8,
        }),
      });

      assert.equal(res.promoted, false);
      assert.equal(res.rolledBack, true);
      assert.equal(fs.readFileSync(targetFile, 'utf8'), '// original policy\n');
      const updatedReport = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      assert.equal(updatedReport.proposals[0].state, 'FAILED_VERIFICATION');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});
