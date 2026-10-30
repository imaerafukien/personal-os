import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  DOMAIN_REGISTRY,
  LINEAR_BASELINE_ISSUES,
  syncAssetsToGlobal,
  collectGitStatus,
  collectGitHubStatus,
  collectLinearStatus,
  updateLinearCache,
  writeWorkerReport,
  ingestWorkerReports,
  promoteProposal,
  reduceStationSnapshot,
  renderBriefingMarkdown,
  buildStationSnapshot,
  buildSousPrompt,
} from '../src/index.mjs';
import { parseArgs } from '../bin/mise.mjs';

describe('Domain Registry Invariants', () => {
  it('contains expected domain keys and Linear project IDs', () => {
    assert.deepEqual(Object.keys(DOMAIN_REGISTRY).sort(), ['BIZ', 'EXP', 'GAME', 'JOB']);
    assert.equal(DOMAIN_REGISTRY.EXP.linearProjectId, 'P-AGE-1');
    assert.equal(DOMAIN_REGISTRY.GAME.linearProjectId, 'P-AGE-2');
    assert.equal(DOMAIN_REGISTRY.JOB.linearProjectId, 'P-AGE-3');
    assert.equal(DOMAIN_REGISTRY.BIZ.linearProjectId, 'P-AGE-4');
  });

  it('is frozen against mutation', () => {
    assert.equal(Object.isFrozen(DOMAIN_REGISTRY), true);
    assert.equal(Object.isFrozen(DOMAIN_REGISTRY.EXP), true);
    assert.throws(() => {
      DOMAIN_REGISTRY.EXP.name = 'Mutated';
    });
  });

  it('contains baseline Linear issues AGE-5 through AGE-10', () => {
    assert.equal(LINEAR_BASELINE_ISSUES.length >= 6, true);
    const ids = LINEAR_BASELINE_ISSUES.map((i) => i.id);
    assert.equal(ids.includes('AGE-5'), true);
    assert.equal(ids.includes('AGE-6'), true);
    assert.equal(ids.includes('AGE-7'), true);
    assert.equal(ids.includes('AGE-8'), true);
    assert.equal(ids.includes('AGE-9'), true);
    assert.equal(ids.includes('AGE-10'), true);
  });
});

describe('CLI Argument Parser', () => {
  it('parses subcommand even when preceded by flags', () => {
    const parsed = parseArgs(['--repo-root', 'C:/tmp', '--dry-run', 'sync']);
    assert.equal(parsed.command, 'sync');
    assert.equal(parsed.values['repo-root'], 'C:/tmp');
    assert.equal(parsed.flags['dry-run'], true);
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
    const firstSync = syncAssetsToGlobal({
      repoRoot: tempRepoRoot,
      globalConfigDir: tempGlobalConfig,
    });

    assert.equal(firstSync.changed, true);
    assert.equal(firstSync.copiedFiles.length, 3);
    assert.equal(firstSync.unchangedFiles.length, 0);

    const secondSync = syncAssetsToGlobal({
      repoRoot: tempRepoRoot,
      globalConfigDir: tempGlobalConfig,
    });

    assert.equal(secondSync.changed, false);
    assert.equal(secondSync.copiedFiles.length, 0);
    assert.equal(secondSync.unchangedFiles.length, 3);
  });
});

describe('Collectors Boundaries and Fallbacks', () => {
  it('collectGitStatus gracefully handles nonexistent directory', () => {
    const status = collectGitStatus({ id: 'EXP', localPath: 'C:/nonexistent-path-for-test' });
    assert.equal(status.exists, false);
    assert.equal(status.branch, null);
    assert.equal(status.isClean, false);
    assert.equal(typeof status.error, 'string');
  });

  it('collectGitHubStatus gracefully handles missing or failing gh command', () => {
    const failingExec = () => {
      throw new Error('gh: command not found');
    };
    const status = collectGitHubStatus(
      { id: 'EXP', repoOwner: 'imaerafukien', repoName: 'expense-tracker' },
      failingExec
    );
    assert.equal(status.domainId, 'EXP');
    assert.equal(status.openPullRequests.length, 0);
    assert.equal(status.openIssues.length, 0);
    assert.match(status.error, /command not found/);
  });

  it('collectLinearStatus merges baseline issues with cache updates', () => {
    const tempState = fs.mkdtempSync(path.join(os.tmpdir(), 'linear-state-'));
    try {
      const initial = collectLinearStatus({ stateDir: tempState });
      assert.equal(initial.issues.length >= 6, true);

      updateLinearCache(tempState, [
        {
          id: 'AGE-6',
          title: '[EXP] Updated title in cache',
          status: 'Done',
          domainId: 'EXP',
        },
        {
          id: 'AGE-99',
          title: '[EXP] New dynamic issue',
          status: 'Todo',
          domainId: 'EXP',
        },
      ]);

      const updated = collectLinearStatus({ stateDir: tempState });
      const age6 = updated.issues.find((i) => i.id === 'AGE-6');
      assert.equal(age6.title, '[EXP] Updated title in cache');
      assert.equal(age6.status, 'Done');
      const age99 = updated.issues.find((i) => i.id === 'AGE-99');
      assert.equal(age99.title, '[EXP] New dynamic issue');
    } finally {
      fs.rmSync(tempState, { recursive: true, force: true });
    }
  });
});

describe('Report Collector Isolation and Promoter Workflow', () => {
  let tempRepoRoot;
  let tempStateDir;

  beforeEach(() => {
    tempRepoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'test-repo-'));
    tempStateDir = path.join(tempRepoRoot, '.state');
  });

  afterEach(() => {
    fs.rmSync(tempRepoRoot, { recursive: true, force: true });
  });

  it('isolates reports in disjoint worker directories and ingests them', () => {
    writeWorkerReport({
      stateDir: tempStateDir,
      workerId: 'worker-alpha',
      domainId: 'EXP',
      summary: 'Alpha observed rounding error',
      proposals: [
        {
          id: 'prop-alpha-1',
          kind: 'rule',
          title: 'Guard cent rounding',
          target: 'rules/currency.md',
          content: '# Currency Rule',
          why: 'Prevent cent drift',
        },
      ],
    });

    writeWorkerReport({
      stateDir: tempStateDir,
      workerId: 'worker-beta',
      domainId: 'GAME',
      summary: 'Beta proposed physics skill',
      proposals: [
        {
          id: 'prop-beta-1',
          kind: 'skill',
          title: '2D Physics Collision',
          target: 'skills/physics-2d/SKILL.md',
          content: '# Physics Skill',
          why: 'Collision specs',
        },
      ],
    });

    assert.equal(fs.existsSync(path.join(tempStateDir, 'reports', 'worker-alpha')), true);
    assert.equal(fs.existsSync(path.join(tempStateDir, 'reports', 'worker-beta')), true);

    const { reports, pendingProposals } = ingestWorkerReports(tempStateDir);
    assert.equal(reports.length, 2);
    assert.equal(pendingProposals.length, 2);
  });

  it('preserves sibling pending proposals when promoting one proposal from a multi-proposal report', () => {
    writeWorkerReport({
      stateDir: tempStateDir,
      workerId: 'worker-multi',
      domainId: 'EXP',
      summary: 'Two proposals in one report',
      proposals: [
        {
          id: 'prop-multi-1',
          kind: 'rule',
          title: 'Rule One',
          target: 'rules/rule-one.md',
          content: '# Rule One',
          why: 'First rule',
        },
        {
          id: 'prop-multi-2',
          kind: 'skill',
          title: 'Skill Two',
          target: 'skills/skill-two/SKILL.md',
          content: '# Skill Two',
          why: 'Second skill',
        },
      ],
    });

    const firstPromote = promoteProposal({
      repoRoot: tempRepoRoot,
      stateDir: tempStateDir,
      proposalId: 'prop-multi-1',
    });

    assert.equal(firstPromote.promoted, true);
    assert.equal(firstPromote.allResolved, false);
    assert.equal(firstPromote.archivedTo, null);

    const afterFirst = ingestWorkerReports(tempStateDir);
    assert.equal(afterFirst.pendingProposals.length, 1);
    assert.equal(afterFirst.pendingProposals[0].id, 'prop-multi-2');

    const secondPromote = promoteProposal({
      repoRoot: tempRepoRoot,
      stateDir: tempStateDir,
      proposalId: 'prop-multi-2',
    });

    assert.equal(secondPromote.promoted, true);
    assert.equal(secondPromote.allResolved, true);
    assert.equal(fs.existsSync(secondPromote.archivedTo), true);

    const afterSecond = ingestWorkerReports(tempStateDir);
    assert.equal(afterSecond.pendingProposals.length, 0);
  });

  it('rejects unsafe workerId and target paths outside rules/ or skills/', () => {
    assert.throws(() => {
      writeWorkerReport({
        stateDir: tempStateDir,
        workerId: '../escape',
        domainId: 'EXP',
        summary: 'Bad worker id',
        proposals: [],
      });
    }, /safe alphanumeric identifier/);

    assert.throws(() => {
      writeWorkerReport({
        stateDir: tempStateDir,
        workerId: 'worker-safe',
        domainId: 'EXP',
        summary: 'Attempt to overwrite package.json',
        proposals: [
          {
            id: 'prop-bad-target',
            kind: 'rule',
            title: 'Overwrite package.json',
            target: 'package.json',
            content: '{}',
            why: 'Test target guard',
          },
        ],
      });
    }, /Rule proposal target must match/);
  });
});

describe('Pure Engine Snapshot and Dry-Run Invariants', () => {
  it('reduces snapshot, surfaces collector errors, and keeps buildSousPrompt compact', () => {
    const snapshot = reduceStationSnapshot({
      timestamp: '2026-10-31T00:00:00.000Z',
      domains: [
        {
          id: 'EXP',
          name: 'Expense Tracker',
          linearProjectId: 'P-AGE-1',
          defaultModelTier: 'pro',
          repoOwner: 'imaerafukien',
          repoName: 'expense-tracker',
          localPath: '/test/exp',
        },
      ],
      gitStatuses: [
        {
          domainId: 'EXP',
          exists: true,
          branch: 'main',
          isClean: true,
          uncommittedCount: 0,
          error: null,
        },
      ],
      githubStatuses: [
        {
          domainId: 'EXP',
          openPullRequests: [],
          openIssues: [],
          error: 'gh offline',
        },
      ],
      linearIssues: {
        totalIssues: 1,
        issues: [
          {
            id: 'AGE-6',
            title: 'Review and ship PR #11',
            priorityName: 'High',
            status: 'In Progress',
            domainId: 'EXP',
          },
        ],
        byDomain: {
          EXP: [
            {
              id: 'AGE-6',
              title: 'Review and ship PR #11',
              priorityName: 'High',
              status: 'In Progress',
              domainId: 'EXP',
            },
          ],
        },
      },
      reportData: {
        reports: [],
        pendingProposals: [],
      },
      syncResult: {
        changed: false,
        copiedFiles: [],
        unchangedFiles: ['agents/sous.md'],
      },
    });

    const briefing = renderBriefingMarkdown(snapshot);
    assert.match(briefing, /Offline \/ uncreated/);
    assert.match(briefing, /AGE-6/);

    const prompt = buildSousPrompt(snapshot, 'Focus on EXP');
    assert.equal(prompt.length < 300, true);
    assert.match(prompt, /Read \.state\/briefing\.md/);
  });

  it('does not write state files when dryRun is true', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dryrun-test-'));
    const tempState = path.join(tempDir, '.state');
    const tempGlobal = path.join(tempDir, 'global');
    try {
      buildStationSnapshot({
        repoRoot: tempDir,
        stateDir: tempState,
        globalConfigDir: tempGlobal,
        dryRun: true,
        execFn: () => '',
      });
      assert.equal(fs.existsSync(path.join(tempState, 'station.json')), false);
      assert.equal(fs.existsSync(path.join(tempState, 'briefing.md')), false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
