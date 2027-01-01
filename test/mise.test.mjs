import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';

import { EventEmitter } from 'node:events';
import {
  DOMAIN_REGISTRY,
  WORKER_REGISTRY,
  PROPOSAL_KINDS,
  WORKFLOW_LANES,
  SIGNAL_KINDS,
  LINEAR_BASELINE_ISSUES,
  getDomainConfig,
  syncAssetsToGlobal,
  validateSkillFrontmatter,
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
  resolveMarkdownPromotionContent,
  resolveLessonPromotionContent,
  reduceStationSnapshot,
  renderBriefingMarkdown,
  buildSousPrompt,
  buildStationSnapshot,
  GOLDEN_REPLAY_WORLDS,
  buildReplayWorldPool,
  evaluatePolicyReplay,
  comparePoliciesOnReplay,
  AUTONOMY_LADDER,
  MODEL_TIER_REGISTRY,
  canAutoExecute,
  collectProjectProfile,
  saveProjectOverride,
  loadProjectOverrides,
  buildAutoDispatchQueue,
  OS_AUTONOMY_POLICY,
  resolveMistakes,
  PIPELINE_STAGES,
  getPipelineManifest,
  advancePipelineStage,
  recordExecutiveDecision,
  listPipelineManifests,
  checkProofPublishingGate,
  evaluatePostMortemTrigger,
  graduateLesson,
  EFFORT_LADDER,
  DEFAULT_MODEL_FAMILIES,
  DEFAULT_COOLDOWN_TTL_MS,
  DEFAULT_ROLE_POOLS,
  MODEL_BASE_EFFORTS,
  MAINTAINABILITY_RULES,
  WORKER_POOL,
  ROLE_MODEL_POOLS,
  countFileLinesAndDocstrings,
  isTestFile,
  scanArchSunsetBranches,
  lintLegacyMigrationTestFile,
  auditProjectMaintainability,
  sliceMaintainabilityTickets,
  formatMaintainabilityReport,
  parseCooldownDuration,
  isModelInCooldown,
  cleanExpiredCooldowns,
  recordModelCooldown,
  clearModelCooldown,
  extractQuotaFailureTelemetry,
  resolveModelWithFallback,
  normalizeModelConfig,
  loadExtendedModelConfig,
  buildSousLaunchArgs,
  parseAgyModelsOutput,
  detectAvailableModels,
  resolveBestEffortSlug,
  loadModelConfig,
  saveModelConfig,
  resolveAllWorkerModels,
  applyPinnedModelsToAgents,
  parseAgyUsageOutput,
  probeAgyUsageQuota,
  mapQuotaBucketToModels,
  collectProofImages,
  formatProofMarkdown,
  publishVerificationProof,
  recordProofPublishedManifest,
  validateProofImages,
  postOrUpdateComment,
  toHumanTitle,
  mineConversationTranscript,
  dispatchWorkerJob,
  dispatchWorkerJobLive,
  buildAgyDispatchArgs,
  buildDomainInvariantsContract,
  checkRecurrenceTripwire,
  discoverRecentTranscript,
  recordJobVerdict,
  listJobs,
  computeJobStats,
  resolveWorkspaceProfile,
  normalizeWorkflowLane,
  definePinnedAgent,
  renderAgentMarkdown,
  listPinnedAgents,
  validateAgentRegistry,
  collectAgentMarkdownErrors,
  getMergedWorkerRegistry,
  resolveDispatchPlan,
  parsePinnedSlug,
  PINNED_AGENT_POLICY,
  inferDomainFromPath,
  POLICY_LOCK_REL_PATH,
  buildPolicySnapshot,
  readPolicyLock,
  validatePolicyLock,
  approvePolicyLock,
  captureAskQuestionDecision,
  verifyDecisionRecord,
  formatOperatorDecisionContract,
  listDecisionRecords,
  matchQuestionAnswer,
  PLAYTEST_CATEGORIES,
  PLAYTEST_SEVERITIES,
  PLAYTEST_STATUSES,
  loadPlaytestQueue,
  addPlaytestItem,
  listPlaytestItems,
  updatePlaytestItem,
  importPlaytestBundle,
  formatOpenPlaytestContract,
} from '../src/index.mjs';
import { parseArgs, runCli } from '../bin/mise.mjs';
import {
  BLOOD_RADAR_REPOS,
  BLOOD_X_WATCHLIST,
  BLOOD_WINDOWS_WATCH_ITEMS,
  normalizeSemver,
  compareSemver,
  parseBloodVersionOutput,
  collectBloodRadar,
  formatBloodRadarReport,
} from '../lib/radar.mjs';

describe('Domain and Worker Registry Invariants', () => {
  it('contains expected domain keys, worker definitions, proposal kinds, and signal kinds', () => {
    const keys = Object.keys(DOMAIN_REGISTRY);
    assert.deepEqual(keys, ['EXP', 'GAME', 'JOB', 'BIZ']);
    assert.equal(getDomainConfig('EXP').linearProjectId, 'P-AGE-1');
    assert.equal(getDomainConfig('UNKNOWN'), null);

    assert.deepEqual(Object.keys(WORKER_REGISTRY), [
      'sous',
      'context-enricher',
      'spec-architect',
      'flash-implementer',
      'outcome-reviewer',
      'app-verifier',
      'neon-high-implementer',
      'neon-medium-implementer',
      'neon-high-researcher',
      'flash-scanner',
      'self-healer',
      'retrospect',
      'maintainer',
      'neon-low-implementer',
      'neon-low-researcher',
      'gameplay-critic',
    ]);
    assert.equal(WORKER_REGISTRY['pro-coder'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-high-implementer'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-high-researcher'], undefined);
    assert.equal(WORKER_REGISTRY['neon-high-implementer'].pinnedSlug, 'gemini-4-neon-high');
    assert.equal(WORKER_REGISTRY['neon-high-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].pinnedSlug, 'gemini-4-neon-medium');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].targetEffort, 'medium');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].stageId, 'STAGE_3_IMPLEMENTATION');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].pinnedSlug, 'gemini-4-neon-high');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].targetEffort, 'high');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].stageId, 'STAGE_1_CONTEXT');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].stageId, 'STAGE_3_IMPLEMENTATION');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].stageId, 'STAGE_1_CONTEXT');
    assert.equal(WORKER_REGISTRY.retrospect.modelTier, 'pro');
    assert.equal(WORKER_REGISTRY.retrospect.targetEffort, 'low');
    assert.equal(WORKER_REGISTRY.retrospect.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['context-enricher'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['context-enricher'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['app-verifier'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['app-verifier'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['flash-scanner'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['flash-scanner'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['self-healer'].targetEffort, 'high');
    assert.equal(WORKER_REGISTRY['self-healer'].pinnedSlug, 'gemini-4-neon-high');
    assert.equal(WORKER_REGISTRY['flash-implementer'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['flash-implementer'].pinnedSlug, 'gemini-4-neon-low');
    assert.deepEqual(PROPOSAL_KINDS, ['rule', 'skill', 'agent', 'code', 'lesson']);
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
      assert.equal(content.includes(`# pinnedSlug: ${WORKER_REGISTRY[agentId].pinnedSlug}`), true);
      assert.equal(content.includes('subagent: true'), true);
      if (agentId === 'sous') {
        assert.equal(content.includes('inheritCustomizations: true'), true);
        assert.equal(content.includes('inheritMcp: false'), true);
        assert.equal(content.includes('- name: linear_linear'), true);
      } else if (agentId === 'app-verifier') {
        assert.equal(content.includes('inheritCustomizations: false'), true);
        assert.equal(content.includes('inheritMcp: false'), true);
        assert.equal(content.includes('- name: chrome-devtools-mcp'), true);
        assert.equal(content.includes('- name: firebase-mcp-server'), true);
      } else {
        assert.equal(content.includes('inheritCustomizations: false'), true);
        assert.equal(content.includes('inheritMcp: false'), true);
        assert.equal(content.includes('mcpServers: []'), true);
      }
      assert.equal(content.includes('tools:'), true);
      assert.equal(content.includes('- call_mcp_tool'), false);
      assert.equal(content.includes('- list_resources'), false);
      assert.equal(content.includes('- read_resource'), false);
      assert.equal(content.includes('# Agent System Instructions'), true);
    }

    const sousContent = fs.readFileSync(path.join(repoRoot, 'agents', 'sous.md'), 'utf8');
    assert.equal(sousContent.includes('mainAgent: true'), true);
    assert.equal(sousContent.includes('- run_command'), true);
    assert.equal(sousContent.includes('- ask_question'), true);
    assert.equal(sousContent.includes('- invoke_subagent'), true);
    assert.equal(sousContent.includes('- browser_subagent'), false);
    assert.equal(sousContent.includes('- write_file'), false);
    assert.equal(sousContent.includes('- edit_file'), false);
    assert.equal(sousContent.includes('- notebook_edit'), false);
    assert.equal(sousContent.includes('- manage_subagents'), false);
    assert.equal(sousContent.includes('- define_subagent'), false);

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

  it('parses subcommands and positionals alongside boolean and value flags', () => {
    const parsed = parseArgs(['models', 'status', '--json']);
    assert.equal(parsed.command, 'models');
    assert.deepEqual(parsed.positionals, ['status']);
    assert.equal(parsed.flags.json, true);
  });

  it('treats --status as value flag for pipeline without breaking boolean --status station flag', async () => {
    const pipelineBounce = parseArgs([
      'pipeline',
      '--ticket', 'AGE-10',
      '--stage', 'STAGE_4_REVIEW',
      '--status', 'BOUNCED_TO_IMPLEMENTER',
    ]);
    assert.equal(pipelineBounce.command, 'pipeline');
    assert.equal(pipelineBounce.values.ticket, 'AGE-10');
    assert.equal(pipelineBounce.values.stage, 'STAGE_4_REVIEW');
    assert.equal(pipelineBounce.values.status, 'BOUNCED_TO_IMPLEMENTER');
    assert.equal(pipelineBounce.flags.status, undefined);

    const pipelineCompleted = parseArgs([
      '--status', 'COMPLETED',
      '--ticket', 'AGE-10',
      '--stage', 'STAGE_3_IMPLEMENTATION',
      'pipeline',
    ]);
    assert.equal(pipelineCompleted.command, 'pipeline');
    assert.equal(pipelineCompleted.values.status, 'COMPLETED');
    assert.equal(pipelineCompleted.flags.status, undefined);

    const stationOnly = parseArgs(['--status']);
    assert.equal(stationOnly.command, null);
    assert.equal(stationOnly.flags.status, true);
    assert.equal(stationOnly.values.status, undefined);

    const stationJson = parseArgs(['--status', '--json']);
    assert.equal(stationJson.command, null);
    assert.equal(stationJson.flags.status, true);
    assert.equal(stationJson.flags.json, true);
    assert.equal(stationJson.values.status, undefined);

    // End-to-end CLI pipeline bounce test
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-pipeline-status-'));
    const ticketId = 'AGE-CLI-BOUNCE';
    const ticketDir = path.join(tempRepo, '.state', 'pipeline', ticketId);
    try {
      fs.mkdirSync(ticketDir, { recursive: true });
      fs.writeFileSync(
        path.join(ticketDir, 'manifest.json'),
        JSON.stringify({
          ticketId,
          domainId: 'OS',
          currentStage: 'STAGE_4_REVIEW',
          awaitingExecutiveDecision: false,
          stages: {
            STAGE_1_CONTEXT: { status: 'COMPLETED' },
            STAGE_2_SPEC: { status: 'COMPLETED' },
            STAGE_3_IMPLEMENTATION: { status: 'COMPLETED', agentId: 'flash-implementer' },
          },
          history: [],
        }),
        'utf8'
      );

      const exitCode = await runCli([
        'pipeline',
        '--ticket', ticketId,
        '--stage', 'STAGE_4_REVIEW',
        '--status', 'BOUNCED_TO_IMPLEMENTER',
        '--bounced-reason', 'Missing unit test coverage',
        '--reviewer', 'outcome-reviewer',
        '--repo-root', tempRepo,
      ]);
      assert.equal(exitCode, 0);

      const manifest = JSON.parse(fs.readFileSync(path.join(ticketDir, 'manifest.json'), 'utf8'));
      assert.equal(manifest.currentStage, 'STAGE_3_IMPLEMENTATION');
      assert.equal(manifest.stages.STAGE_4_REVIEW.status, 'BOUNCED_TO_IMPLEMENTER');
      assert.equal(manifest.stages.STAGE_4_REVIEW.bouncedReason, 'Missing unit test coverage');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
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
    fs.writeFileSync(
      path.join(tempRepoRoot, 'skills', 'test-skill', 'SKILL.md'),
      '---\nname: test-skill\ndescription: "Test skill for asset syncer idempotency"\n---\n\n# Test Skill\n'
    );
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

  it('rejects missing or malformed SKILL.md frontmatter without syncing broken skills to globalConfigDir', () => {
    fs.writeFileSync(
      path.join(tempRepoRoot, 'skills', 'test-skill', 'SKILL.md'),
      'Fragment without YAML frontmatter'
    );

    assert.throws(
      () =>
        syncAssetsToGlobal({
          repoRoot: tempRepoRoot,
          globalConfigDir: tempGlobalConfig,
          dryRun: false,
        }),
      /Invalid skill frontmatter/
    );

    assert.equal(fs.existsSync(path.join(tempGlobalConfig, 'skills', 'test-skill', 'SKILL.md')), false);
    assert.equal(fs.existsSync(path.join(tempGlobalConfig, 'rules', 'test-rule.md')), false);
  });

  it('validates SKILL.md YAML frontmatter strictly and passes all checked-in personal-os skills', () => {
    const validQuoted = '---\nname: sample-skill\ndescription: "Valid quoted description: with colon"\n---\n\n# Sample\n';
    const parsedValid = validateSkillFrontmatter(validQuoted, 'skills/sample-skill/SKILL.md');
    assert.equal(parsedValid.valid, true);
    assert.equal(parsedValid.name, 'sample-skill');
    assert.equal(parsedValid.description, 'Valid quoted description: with colon');

    const validBomCrlf = '\uFEFF---\r\nname: bom-skill\r\ndescription: Handles BOM and CRLF\r\n---\r\n\r\n# Body\r\n';
    const parsedBom = validateSkillFrontmatter(validBomCrlf, 'skills/bom-skill/SKILL.md');
    assert.equal(parsedBom.valid, true);
    assert.equal(parsedBom.name, 'bom-skill');

    const malformedCases = [
      '',
      'No frontmatter at all',
      '---\nname: unclosed\ndescription: "missing delimiter"\n',
      '---\n---\n# Empty frontmatter',
      '---\ndescription: "missing name"\n---\n',
      '---\nname: missing-description\n---\n',
      '---\nname: bad-quote\ndescription: "unclosed quote\n---\n',
      '---\nname: bad-yaml\nnot a valid yaml line\ndescription: "ok"\n---\n',
      '---\nname: unquoted-colon\ndescription: Step 1: broken unquoted colon\n---\n',
    ];
    for (const bad of malformedCases) {
      assert.throws(() => validateSkillFrontmatter(bad, 'SKILL.md'), /Invalid skill frontmatter/);
    }

    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const skillsDir = path.join(repoRoot, 'skills');
    const skillEntries = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory());
    assert.equal(skillEntries.length >= 13, true);

    for (const entry of skillEntries) {
      const skillFile = path.join(skillsDir, entry.name, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;
      const content = fs.readFileSync(skillFile, 'utf8');
      const result = validateSkillFrontmatter(content, `skills/${entry.name}/SKILL.md`);
      assert.equal(result.valid, true);
      assert.equal(result.name, entry.name);
      assert.equal(result.description.length > 0, true);
    }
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

  it('autoPromotePendingProposals({ includeCode: true }) skips explicit autoApply: false across rule/skill/agent/lesson while promoting true or omitted', () => {
    const reportsDir = path.join(stateDir, 'reports', 'self-healer');
    fs.mkdirSync(reportsDir, { recursive: true });
    fs.writeFileSync(
      path.join(reportsDir, 'report-auto-apply-filter.json'),
      JSON.stringify({
        reportId: 'rep-auto-apply-filter',
        workerId: 'self-healer',
        domainId: 'OS',
        summary: 'Verify autoApply filtering',
        proposals: [
          {
            id: 'prop-rule-false',
            kind: 'rule',
            title: 'Skipped rule',
            target: 'rules/skipped-rule.md',
            content: '# Skipped Rule',
            autoApply: false,
            state: 'PENDING',
          },
          {
            id: 'prop-skill-false',
            kind: 'skill',
            title: 'Skipped skill',
            target: 'skills/skipped-skill/SKILL.md',
            content: '---\nname: skipped-skill\ndescription: Skipped\n---\n\n# Skipped Skill\n',
            autoApply: false,
            state: 'PENDING',
          },
          {
            id: 'prop-agent-false',
            kind: 'agent',
            title: 'Skipped agent',
            target: 'agents/skipped-agent.md',
            content: '# Skipped Agent',
            autoApply: false,
            state: 'PENDING',
          },
          {
            id: 'prop-lesson-false',
            kind: 'lesson',
            title: 'Skipped lesson',
            target: 'lessons/SKIPPED.md',
            content: '# Skipped Lesson',
            autoApply: false,
            state: 'PENDING',
          },
          {
            id: 'prop-rule-true',
            kind: 'rule',
            title: 'Applied rule',
            target: 'rules/applied-rule.md',
            content: '# Applied Rule',
            autoApply: true,
            state: 'PENDING',
          },
          {
            id: 'prop-lesson-omitted',
            kind: 'lesson',
            title: 'Applied lesson omitted autoApply',
            target: 'lessons/APPLIED.md',
            content: '# Applied Lesson',
            state: 'PENDING',
          },
        ],
      }),
      'utf8'
    );

    const autoRes = autoPromotePendingProposals({
      repoRoot: tempDir,
      stateDir,
      globalConfigDir: globalDir,
      dryRun: false,
      includeCode: true,
    });

    assert.equal(autoRes.promoted.length, 2);
    assert.deepEqual(
      autoRes.promoted.map((p) => p.proposalId).sort(),
      ['prop-lesson-omitted', 'prop-rule-true']
    );
    assert.equal(fs.existsSync(path.join(tempDir, 'rules', 'applied-rule.md')), true);
    assert.equal(fs.existsSync(path.join(tempDir, 'lessons', 'APPLIED.md')), true);
    assert.equal(fs.existsSync(path.join(tempDir, 'rules', 'skipped-rule.md')), false);
    assert.equal(fs.existsSync(path.join(tempDir, 'skills', 'skipped-skill', 'SKILL.md')), false);
    assert.equal(fs.existsSync(path.join(tempDir, 'agents', 'skipped-agent.md')), false);
    assert.equal(fs.existsSync(path.join(tempDir, 'lessons', 'SKIPPED.md')), false);

    const after = ingestWorkerReports(stateDir);
    assert.deepEqual(
      after.pendingProposals.map((p) => p.id).sort(),
      ['prop-agent-false', 'prop-lesson-false', 'prop-rule-false', 'prop-skill-false']
    );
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

describe('Outer-Loop Autonomy Ladder and Model-Tier Scaling Invariants', () => {
  it('exports frozen AUTONOMY_LADDER with L1-L4 levels and exact gate definitions', () => {
    assert.deepEqual(Object.keys(AUTONOMY_LADDER), ['L1', 'L2', 'L3', 'L4']);
    assert.deepEqual(AUTONOMY_LADDER.L1, {
      level: 'L1',
      name: 'Auto-Observe & Triage',
      autoExecute: true,
      blastRadius: 'read-only',
      verificationGate: 'none',
    });
    assert.deepEqual(AUTONOMY_LADDER.L2, {
      level: 'L2',
      name: 'Auto-Heal & Sync OS',
      autoExecute: true,
      blastRadius: 'personal-os-config-and-code',
      verificationGate: 'unit-tests-and-dream-replay',
    });
    assert.deepEqual(AUTONOMY_LADDER.L3, {
      level: 'L3',
      name: 'Auto-Branch, Code, Verify & PR',
      autoExecute: true,
      blastRadius: 'isolated-topic-branch',
      verificationGate: 'project-standards-tests-and-outcome-review',
    });
    assert.deepEqual(AUTONOMY_LADDER.L4, {
      level: 'L4',
      name: 'Executive Human Gate',
      autoExecute: false,
      blastRadius: 'production-merge-or-external',
      verificationGate: 'human-approval',
    });

    assert.equal(Object.isFrozen(AUTONOMY_LADDER), true);
    assert.equal(Object.isFrozen(AUTONOMY_LADDER.L1), true);
    assert.equal(Object.isFrozen(AUTONOMY_LADDER.L4), true);
  });

  it('exports frozen MODEL_TIER_REGISTRY including flash, pro, and carbon', () => {
    assert.deepEqual(Object.keys(MODEL_TIER_REGISTRY), ['flash', 'pro', 'carbon']);
    assert.deepEqual(MODEL_TIER_REGISTRY.flash, {
      tier: 'flash',
      description: 'High-speed triage, scanning, and runtime failure audits',
      autonomousMaxLevel: 'L2',
    });
    assert.deepEqual(MODEL_TIER_REGISTRY.pro, {
      tier: 'pro',
      description: 'Deep engineering, architecture, and outcome reviews',
      autonomousMaxLevel: 'L3',
    });
    assert.deepEqual(MODEL_TIER_REGISTRY.carbon, {
      tier: 'carbon',
      description: 'Next-gen frontier reasoning for full-autonomy multi-repo orchestration',
      autonomousMaxLevel: 'L3',
    });

    assert.equal(Object.isFrozen(MODEL_TIER_REGISTRY), true);
    assert.equal(Object.isFrozen(MODEL_TIER_REGISTRY.carbon), true);
  });

  it('canAutoExecute returns true only when action level is within maxAutoLevel and autoExecute is true', () => {
    assert.equal(canAutoExecute('L1'), true);
    assert.equal(canAutoExecute('L2'), true);
    assert.equal(canAutoExecute('L3'), true);
    assert.equal(canAutoExecute('L4'), false); // L4 autoExecute is false
    assert.equal(canAutoExecute('L3', 'L2'), false); // L3 > L2
    assert.equal(canAutoExecute('L2', 'L2'), true);
    assert.equal(canAutoExecute('L1', 'L1'), true);
    assert.equal(canAutoExecute('L2', 'L1'), false);
    assert.equal(canAutoExecute('UNKNOWN'), false);
  });

  it('enriches each domain in DOMAIN_REGISTRY with maxAutoLevel, standardsFiles, and verifyCommand', () => {
    for (const domain of Object.values(DOMAIN_REGISTRY)) {
      assert.equal(domain.maxAutoLevel, 'L3');
      assert.equal(Array.isArray(domain.standardsFiles), true);
      assert.equal(Object.isFrozen(domain.standardsFiles), true);
      assert.equal(typeof domain.verifyCommand, 'string');
    }

    assert.deepEqual(DOMAIN_REGISTRY.EXP.standardsFiles, [
      'CONTRIBUTING.md',
      'SPECS.md',
      'README.md',
      'firestore.rules',
    ]);
    assert.equal(DOMAIN_REGISTRY.EXP.verifyCommand, 'npm run check-all && npm run build');

    assert.deepEqual(DOMAIN_REGISTRY.GAME.standardsFiles, ['README.md']);
    assert.equal(DOMAIN_REGISTRY.GAME.lessonFile, 'lessons/GAME.md');
    assert.equal(DOMAIN_REGISTRY.GAME.localPath, 'D:/dev/yrelica');
    assert.equal(DOMAIN_REGISTRY.GAME.repoOwner, 'imaerafukien');
    assert.equal(DOMAIN_REGISTRY.GAME.repoName, 'yrelica-godot');
    assert.equal(DOMAIN_REGISTRY.GAME.workflowLane, 'GAME_STUDIO');
    assert.equal(DOMAIN_REGISTRY.GAME.verifyCommand, 'node tools/run_evalset.mjs --suite all');
    assert.deepEqual(DOMAIN_REGISTRY.GAME.externalDocs, [
      'https://docs.godotengine.org/en/stable/',
      'https://docs.blender.org/manual/en/latest/',
      'https://github.com/NVlabs/GEM-X',
    ]);

    assert.deepEqual(DOMAIN_REGISTRY.JOB.standardsFiles, ['RUBRIC.md', 'README.md']);
    assert.equal(DOMAIN_REGISTRY.JOB.verifyCommand, 'npm test');

    assert.deepEqual(DOMAIN_REGISTRY.BIZ.standardsFiles, ['VALIDATION.md', 'README.md']);
    assert.equal(DOMAIN_REGISTRY.BIZ.verifyCommand, 'npm test');
  });
});

describe('Project Collector and Standards Discovery', () => {
  it('persists and loads project overrides to .state/projects.json', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'proj-overrides-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      assert.deepEqual(loadProjectOverrides(stateDir), {});

      const saved = saveProjectOverride(stateDir, 'GAME', {
        localPath: 'C:/games/my-game',
        verifyCommand: 'cargo test',
        defaultModelTier: 'carbon',
      });

      assert.equal(saved.localPath, 'C:/games/my-game');
      assert.equal(saved.verifyCommand, 'cargo test');
      assert.equal(saved.defaultModelTier, 'carbon');

      const loaded = loadProjectOverrides(stateDir);
      assert.equal(loaded.GAME.verifyCommand, 'cargo test');
      assert.equal(loaded.GAME.defaultModelTier, 'carbon');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('collectProjectProfile discovers present standards files and verifies commands for existing repos', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-repo-'));
    try {
      fs.writeFileSync(path.join(tempRepo, 'CONTRIBUTING.md'), '# Contributing');
      fs.writeFileSync(path.join(tempRepo, 'README.md'), '# Readme');
      fs.writeFileSync(
        path.join(tempRepo, 'package.json'),
        JSON.stringify({
          scripts: {
            lint: 'eslint .',
            typecheck: 'tsc --noEmit',
            'check-all': 'npm run lint && npm run typecheck',
            build: 'vite build',
          },
        })
      );

      const profile = collectProjectProfile({
        id: 'TEST_DOM',
        name: 'Test Domain',
        localPath: tempRepo,
        standardsFiles: ['CONTRIBUTING.md', 'SPECS.md', 'README.md', 'firestore.rules'],
        verifyCommand: 'npm run check-all && npm run build',
        defaultModelTier: 'pro',
      });

      assert.equal(profile.onboarded, true);
      assert.deepEqual(profile.discoveredStandardsFiles, ['CONTRIBUTING.md', 'README.md']);
      assert.equal(profile.verifyCommand, 'npm run check-all && npm run build');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('collectProjectProfile returns onboarded: false when directory does not exist', () => {
    const profile = collectProjectProfile({
      id: 'MISSING',
      name: 'Missing Domain',
      localPath: 'C:/does/not/exist/domain-path',
      standardsFiles: ['README.md'],
      verifyCommand: 'npm test',
      defaultModelTier: 'pro',
    });

    assert.equal(profile.onboarded, false);
    assert.deepEqual(profile.discoveredStandardsFiles, []);
  });
});

describe('Unified GitHub + Linear Auto-Dispatch Queue', () => {
  it('buildAutoDispatchQueue generates prioritized items: PRs first, active tickets, unlinked GH issues, then bootstrap items', () => {
    const domains = [
      {
        id: 'EXP',
        name: 'Expense Tracker',
        defaultModelTier: 'pro',
        repoOwner: 'imaerafukien',
        repoName: 'expense-tracker',
        standardsFiles: ['CONTRIBUTING.md', 'README.md'],
        verifyCommand: 'npm run check-all && npm run build',
      },
      {
        id: 'GAME',
        name: 'Game Dev',
        defaultModelTier: 'pro',
        repoOwner: 'imaerafukien',
        repoName: 'game-dev',
        standardsFiles: ['GDD.md', 'README.md'],
        verifyCommand: 'npm test',
      },
    ];

    const projectProfiles = {
      EXP: {
        domainId: 'EXP',
        onboarded: true,
        discoveredStandardsFiles: ['CONTRIBUTING.md', 'README.md'],
        verifyCommand: 'npm run check-all && npm run build',
        defaultModelTier: 'pro',
      },
      GAME: {
        domainId: 'GAME',
        onboarded: false,
        discoveredStandardsFiles: [],
        verifyCommand: 'npm test',
        defaultModelTier: 'pro',
      },
    };

    const githubStatuses = [
      {
        domainId: 'EXP',
        openPullRequests: [
          {
            number: 11,
            title: 'feat(mobile): add installable PWA (Closes #10)',
            url: 'https://github.com/imaerafukien/expense-tracker/pull/11',
            headRefName: 'feat/issue-10-mobile-app-voice-flow',
          },
        ],
        openIssues: [
          { number: 10, title: 'FEATURE REQUEST - Mobile App', url: 'https://github.com/.../10' },
          { number: 12, title: 'Investment Requests', url: 'https://github.com/.../12' },
          { number: 13, title: 'Debt & Receivables', url: 'https://github.com/.../13' },
        ],
      },
      {
        domainId: 'GAME',
        openPullRequests: [],
        openIssues: [],
      },
    ];

    const linearIssues = {
      issues: [
        {
          id: 'AGE-6',
          title: '[EXP] Review and ship PR #11: Mobile PWA & 1-tap voice record bar (GitHub #10)',
          priority: 2,
          priorityName: 'High',
          status: 'In Progress',
          domainId: 'EXP',
          gitBranchName: 'marvenpmanzano/age-6-exp-review-and-ship-pr-11',
        },
        {
          id: 'AGE-7',
          title: '[EXP] Implement Investment Requests & ROI analytics (GitHub #12 / SPECS F9)',
          priority: 3,
          priorityName: 'Medium',
          status: 'Todo',
          domainId: 'EXP',
          gitBranchName: 'marvenpmanzano/age-7-exp-implement-investment-requests',
        },
        {
          id: 'AGE-8',
          title: '[GAME] Author vertical slice GDD and core gameplay loop prototype spec',
          priority: 3,
          priorityName: 'Medium',
          status: 'Todo',
          domainId: 'GAME',
          gitBranchName: 'marvenpmanzano/age-8-game-author-vertical-slice-gdd',
        },
      ],
      byDomain: {},
    };

    const queue = buildAutoDispatchQueue({
      domains,
      githubStatuses,
      linearIssues,
      projectProfiles,
    });

    assert.equal(queue.length, 4);

    // 1. Open PR review
    assert.equal(queue[0].action, 'OUTCOME_REVIEW_PR');
    assert.equal(queue[0].domainId, 'EXP');
    assert.equal(queue[0].linkedLinearId, 'AGE-6');
    assert.equal(queue[0].branch, 'feat/issue-10-mobile-app-voice-flow');
    assert.equal(queue[0].worker, 'outcome-reviewer');
    assert.equal(queue[0].pinnedSlug, 'gemini-4-neon-high');

    // 2. Active Linear ticket on onboarded domain defaults to STAGE_1_CONTEXT
    assert.equal(queue[1].action, 'STAGE_1_CONTEXT');
    assert.equal(queue[1].stageId, 'STAGE_1_CONTEXT');
    assert.equal(queue[1].domainId, 'EXP');
    assert.equal(queue[1].ticketId, 'AGE-7');
    assert.equal(queue[1].worker, 'context-enricher');
    assert.equal(queue[1].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(queue[1].thinkingEffort, 'low');
    assert.equal(queue[1].preferredModelSeries, 'neon');

    // 3. Unlinked open GitHub issue (#13) enters STAGE_1_CONTEXT
    assert.equal(queue[2].action, 'STAGE_1_CONTEXT');
    assert.equal(queue[2].stageId, 'STAGE_1_CONTEXT');
    assert.equal(queue[2].domainId, 'EXP');
    assert.equal(queue[2].githubIssueNumber, 13);
    assert.equal(queue[2].worker, 'context-enricher');
    assert.equal(queue[2].pinnedSlug, 'gemini-4-neon-low');

    // 4. Non-onboarded domain ticket triggers bootstrap
    assert.equal(queue[3].action, 'BOOTSTRAP_DOMAIN_WORKSPACE');
    assert.equal(queue[3].domainId, 'GAME');
    assert.equal(queue[3].ticketId, 'AGE-8');
    assert.equal(queue[3].worker, 'neon-high-implementer');
    assert.equal(queue[3].pinnedSlug, 'gemini-4-neon-high');
  });

  it('reduceStationSnapshot includes autoDispatchQueue and projectProfile, and briefing renders table', () => {
    const snapshot = reduceStationSnapshot({
      domains: [DOMAIN_REGISTRY.EXP],
      gitStatuses: [{ domainId: 'EXP', exists: true, isClean: true, branch: 'main' }],
      githubStatuses: [{ domainId: 'EXP', openPullRequests: [], openIssues: [] }],
      linearIssues: { issues: [], byDomain: { EXP: [] } },
      projectProfiles: [
        {
          domainId: 'EXP',
          onboarded: true,
          discoveredStandardsFiles: ['CONTRIBUTING.md', 'README.md'],
          verifyCommand: 'npm run check-all && npm run build',
        },
      ],
    });

    assert.equal(Array.isArray(snapshot.autoDispatchQueue), true);
    assert.equal(snapshot.domains[0].projectProfile.onboarded, true);

    const briefing = renderBriefingMarkdown(snapshot);
    assert.equal(briefing.includes('## Autonomous Dispatch Queue (Outer Loop · Research Funnel)'), true);
  });

  it('buildSousPrompt stays under 500 characters and references the top dispatch queue item', () => {
    const mockSnapshot = {
      domains: [DOMAIN_REGISTRY.EXP, DOMAIN_REGISTRY.GAME],
      totalLinearIssues: 5,
      pendingProposals: [],
      autoDispatchQueue: [
        {
          domainId: 'EXP',
          action: 'OUTCOME_REVIEW_PR',
          branch: 'feat/issue-10-mobile-app-voice-flow',
          linkedLinearId: 'AGE-6',
        },
      ],
    };

    const prompt = buildSousPrompt(mockSnapshot, 'Review PR 11 now');
    assert.equal(prompt.length < 500, true);
    assert.equal(prompt.includes('EXP'), true);
    assert.equal(prompt.includes('OUTCOME_REVIEW_PR'), true);
    assert.equal(prompt.includes('AGE-6'), true);
  });
});

describe('CLI Onboard Subcommand', () => {
  it('parses onboard subcommand and value flags correctly', () => {
    const parsed = parseArgs([
      'onboard',
      '--domain',
      'GAME',
      '--path',
      'C:/games/my-game',
      '--verify',
      'npm test',
      '--model',
      'carbon',
      '--autonomy',
      'L3',
      '--standards',
      'GDD.md,CONTRIBUTING.md',
    ]);

    assert.equal(parsed.command, 'onboard');
    assert.equal(parsed.values.domain, 'GAME');
    assert.equal(parsed.values.path, 'C:/games/my-game');
    assert.equal(parsed.values.verify, 'npm test');
    assert.equal(parsed.values.model, 'carbon');
    assert.equal(parsed.values.autonomy, 'L3');
    assert.equal(parsed.values.standards, 'GDD.md,CONTRIBUTING.md');
  });

  it('parses --resolves flag in mise report command', () => {
    const parsed = parseArgs([
      'report',
      '--worker',
      'pro-coder',
      '--domain',
      'EXP',
      '--kind',
      'lesson',
      '--title',
      'Record lesson',
      '--target',
      'lessons/EXP.md',
      '--content',
      '# Lessons',
      '--resolves',
      'err:12345678:1,sig:87654321:0',
    ]);
    assert.equal(parsed.command, 'report');
    assert.equal(parsed.values.resolves, 'err:12345678:1,sig:87654321:0');
  });
});

describe('Closed-Loop Retrospect and Mistake-Learning Invariants', () => {
  it('exports frozen OS_AUTONOMY_POLICY and distinguishes full-autonomy OS from user-facing domains', () => {
    assert.deepEqual(OS_AUTONOMY_POLICY, {
      domainId: 'OS',
      name: 'Personal OS (mise)',
      userFacing: false,
      maxAutoLevel: 'L4',
      autoImprove: true,
      verificationGate: 'unit-tests-and-dream-replay',
    });
    assert.equal(Object.isFrozen(OS_AUTONOMY_POLICY), true);

    assert.equal(PROPOSAL_KINDS.includes('lesson'), true);

    assert.equal(DOMAIN_REGISTRY.EXP.userFacing, true);
    assert.deepEqual(DOMAIN_REGISTRY.EXP.requiresHumanGateFor, [
      'product-scope-decisions',
      'production-merge',
    ]);
    assert.equal(DOMAIN_REGISTRY.EXP.lessonFile, 'lessons/EXP.md');

    assert.equal(DOMAIN_REGISTRY.GAME.userFacing, true);
    assert.equal(DOMAIN_REGISTRY.GAME.lessonFile, 'lessons/GAME.md');

    assert.equal(DOMAIN_REGISTRY.JOB.userFacing, false);
    assert.equal(DOMAIN_REGISTRY.JOB.lessonFile, 'lessons/JOB.md');

    assert.equal(DOMAIN_REGISTRY.BIZ.userFacing, true);
    assert.equal(DOMAIN_REGISTRY.BIZ.lessonFile, 'lessons/BIZ.md');
  });

  it('mines step errors from both human sessions and background subagent sessions', () => {
    const tempBrain = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-subagent-'));
    try {
      // 1 human session
      const humanDir = path.join(tempBrain, 'human-session-1234');
      const humanLogs = path.join(humanDir, '.system_generated', 'logs');
      fs.mkdirSync(humanLogs, { recursive: true });
      fs.writeFileSync(
        path.join(humanLogs, 'transcript.jsonl'),
        JSON.stringify({
          source: 'USER_EXPLICIT',
          content: '<USER_REQUEST>I prefer tests first</USER_REQUEST>',
          step_index: 0,
        }) +
          '\n' +
          JSON.stringify({
            status: 'ERROR',
            error: 'Command failed: git checkout',
            step_index: 1,
          }) +
          '\n'
      );

      // 1 subagent session (no human turn)
      const subDir = path.join(tempBrain, 'subagent-session-5678');
      const subLogs = path.join(subDir, '.system_generated', 'logs');
      fs.mkdirSync(subLogs, { recursive: true });
      fs.writeFileSync(
        path.join(subLogs, 'transcript.jsonl'),
        JSON.stringify({
          type: 'AGENT_THINKING',
          content: 'Working on ticket',
          step_index: 0,
        }) +
          '\n' +
          JSON.stringify({
            status: 'ERROR',
            error: 'npm test failed with exit code 1',
            step_index: 1,
          }) +
          '\n'
      );

      const retro = collectSessionRetrospect({
        brainDir: tempBrain,
        persistAck: false,
      });

      assert.equal(retro.sessionsScanned, 2);
      assert.equal(retro.humanSessionsCount, 1);
      assert.equal(retro.subagentSessionsCount, 1);
      assert.equal(retro.errorCount, 2);
      assert.equal(retro.subagentErrorCount, 1);

      const roles = retro.recentErrors.map((e) => e.sessionRole);
      assert.equal(roles.includes('human'), true);
      assert.equal(roles.includes('subagent'), true);

      for (const err of retro.recentErrors) {
        assert.equal(err.mistakeId.startsWith('err:'), true);
      }
      for (const sig of retro.signals) {
        assert.equal(sig.mistakeId.startsWith('sig:'), true);
      }
    } finally {
      fs.rmSync(tempBrain, { recursive: true, force: true });
    }
  });

  it('manages unresolved mistakes ledger and links resolution upon proposal promotion', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-ledger-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      const mistakeId = 'err:12345678:1';

      // Record mistake resolution directly
      const resolvedRes = resolveMistakes(stateDir, [mistakeId], 'prop-pro-coder-123');
      assert.equal(Boolean(resolvedRes.resolved[mistakeId]), true);
      assert.equal(resolvedRes.resolved[mistakeId].resolvedBy, 'prop-pro-coder-123');

      // Now create a pending proposal with resolves
      const reportDir = path.join(stateDir, 'reports', 'pro-coder');
      fs.mkdirSync(reportDir, { recursive: true });
      const targetRule = path.join(tempRepo, 'rules', 'new-fix.md');
      fs.mkdirSync(path.dirname(targetRule), { recursive: true });

      const reportPath = path.join(reportDir, 'report-cure.json');
      fs.writeFileSync(
        reportPath,
        JSON.stringify({
          reportId: 'rep-cure',
          workerId: 'pro-coder',
          domainId: 'OS',
          proposals: [
            {
              id: 'prop-cure-1',
              kind: 'rule',
              title: 'Cure hygiene issue',
              target: 'rules/new-fix.md',
              content: '# New Rule\nAlways test before editing.',
              resolves: ['sig:87654321:0'],
              state: 'PENDING',
            },
          ],
        }),
        'utf8'
      );

      const promoResult = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-cure-1',
        verifyTests: false,
      });

      assert.equal(promoResult.promoted, true);
      const ledger = JSON.parse(
        fs.readFileSync(path.join(stateDir, 'mistakes-resolved.json'), 'utf8')
      );
      assert.equal(Boolean(ledger.resolved['sig:87654321:0']), true);
      assert.equal(ledger.resolved['sig:87654321:0'].resolvedBy, 'prop-cure-1');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('validates lesson proposals, auto-promotes lesson kind, and attaches lesson memory to project profile and dispatch queue', () => {
    // 1. Target validation
    assert.equal(validateProposalTarget('lesson', 'lessons/EXP.md'), 'lessons/EXP.md');
    assert.throws(() => validateProposalTarget('lesson', 'rules/EXP.md'), Error);

    // 2. Auto promotion for kind: lesson
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-promote-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      const reportDir = path.join(stateDir, 'reports', 'pro-coder');
      fs.mkdirSync(reportDir, { recursive: true });
      const reportPath = path.join(reportDir, 'report-lesson.json');
      fs.writeFileSync(
        reportPath,
        JSON.stringify({
          reportId: 'rep-les',
          workerId: 'pro-coder',
          domainId: 'EXP',
          proposals: [
            {
              id: 'prop-lesson-exp',
              kind: 'lesson',
              title: 'EXP Invariants Lesson',
              target: 'lessons/EXP.md',
              content: '# EXP Lessons\n1. Leaf-Account Invariant',
              state: 'PENDING',
              autoApply: true,
            },
          ],
        }),
        'utf8'
      );

      const batch = autoPromotePendingProposals({
        repoRoot: tempRepo,
        stateDir,
        dryRun: false,
      });

      assert.equal(batch.promoted.length, 1);
      assert.equal(fs.existsSync(path.join(tempRepo, 'lessons', 'EXP.md')), true);

      // 3. Project profile collects lessonFile
      const profile = collectProjectProfile(
        {
          id: 'EXP',
          name: 'Expense Tracker',
          lessonFile: 'lessons/EXP.md',
          standardsFiles: [],
        },
        { stateDir, repoRoot: tempRepo }
      );
      assert.equal(profile.hasLessonMemory, true);
      assert.equal(profile.lessonFile, 'lessons/EXP.md');

      // 4. Dispatch queue includes lessonFile
      const queue = buildAutoDispatchQueue({
        domains: [{ id: 'EXP', defaultModelTier: 'pro', lessonFile: 'lessons/EXP.md' }],
        projectProfiles: [profile],
        githubStatuses: [
          {
            domainId: 'EXP',
            openPullRequests: [
              { number: 11, title: 'feat: voice', url: 'https://...', headRefName: 'feat-10' },
            ],
            openIssues: [],
          },
        ],
        linearIssues: { issues: [] },
      });

      assert.equal(queue.length, 1);
      assert.equal(queue[0].lessonFile, 'lessons/EXP.md');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('promoteProposal with kind lesson appends to existing lessons/EXP.md without clobbering and stays idempotent', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'lesson-append-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      const lessonPath = path.join(tempRepo, 'lessons', 'EXP.md');
      fs.mkdirSync(path.dirname(lessonPath), { recursive: true });
      const initialContent = [
        '# EXP Domain Technical Lessons & Invariants',
        '',
        '## 1. Leaf-Account Default Invariant',
        '',
        'Only leaf accounts may be marked default.',
        '',
      ].join('\n');
      fs.writeFileSync(lessonPath, initialContent, 'utf8');

      // 1. Appends plain body under ## <title> when lesson is new
      writeWorkerReport({
        stateDir,
        workerId: 'pro-coder',
        domainId: 'EXP',
        summary: 'Add deploy script lesson',
        proposals: [
          {
            id: 'prop-lesson-deploy',
            kind: 'lesson',
            title: 'Staging Deploy Script Invariant',
            target: 'lessons/EXP.md',
            content: 'Always execute .\\deploy.ps1 -Environment staging before hosting.',
          },
        ],
      });

      const appendRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-lesson-deploy',
        verifyTests: false,
      });
      assert.equal(appendRes.promoted, true);

      const afterAppend = fs.readFileSync(lessonPath, 'utf8');
      assert.equal(afterAppend.includes('## 1. Leaf-Account Default Invariant'), true);
      assert.equal(afterAppend.includes('Only leaf accounts may be marked default.'), true);
      assert.equal(
        afterAppend.includes(
          '\n---\n\n## Staging Deploy Script Invariant\n\nAlways execute .\\deploy.ps1 -Environment staging before hosting.\n'
        ),
        true
      );

      // 2. Appends section directly when proposal content already starts with '## '
      writeWorkerReport({
        stateDir,
        workerId: 'pro-coder',
        domainId: 'EXP',
        summary: 'Add grid budget lesson with heading',
        proposals: [
          {
            id: 'prop-lesson-grid',
            kind: 'lesson',
            title: 'Desktop CSS Grid Min-Track Sum',
            target: 'lessons/EXP.md',
            content:
              '## 7. Desktop CSS Grid Min-Track Sum\n\nTrack minimums plus gaps must remain <= 1062px.',
          },
        ],
      });

      const headingRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-lesson-grid',
        verifyTests: false,
      });
      assert.equal(headingRes.promoted, true);

      const afterHeadingAppend = fs.readFileSync(lessonPath, 'utf8');
      assert.equal(afterHeadingAppend.includes('## 1. Leaf-Account Default Invariant'), true);
      assert.equal(afterHeadingAppend.includes('## Staging Deploy Script Invariant'), true);
      assert.equal(
        afterHeadingAppend.includes(
          '## 7. Desktop CSS Grid Min-Track Sum\n\nTrack minimums plus gaps must remain <= 1062px.\n'
        ),
        true
      );
      assert.equal(
        afterHeadingAppend.includes('## Desktop CSS Grid Min-Track Sum\n\n## 7.'),
        false
      );

      // 3. Stays idempotent when matching content or title (case-insensitive) already exists
      writeWorkerReport({
        stateDir,
        workerId: 'self-healer',
        domainId: 'EXP',
        summary: 'Duplicate lesson checks',
        proposals: [
          {
            id: 'prop-lesson-dup-content',
            kind: 'lesson',
            title: 'Unrelated New Title',
            target: 'lessons/EXP.md',
            content: 'Always execute .\\deploy.ps1 -Environment staging before hosting.',
          },
          {
            id: 'prop-lesson-dup-title',
            kind: 'lesson',
            title: 'leaf-account default invariant',
            target: 'lessons/EXP.md',
            content: 'Different phrasing for existing lesson title.',
          },
        ],
      });

      const dupContentRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-lesson-dup-content',
        verifyTests: false,
      });
      assert.equal(dupContentRes.promoted, true);
      assert.equal(fs.readFileSync(lessonPath, 'utf8'), afterHeadingAppend);

      const dupTitleRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-lesson-dup-title',
        verifyTests: false,
      });
      assert.equal(dupTitleRes.promoted, true);
      assert.equal(fs.readFileSync(lessonPath, 'utf8'), afterHeadingAppend);

      // 4. Full superset update starting with '# ' that contains previousContent applies cleanly
      const fullSuperset = `${afterHeadingAppend.trimEnd()}\n\n---\n\n## 8. Superset Addition\n\nAppended via full document.\n`;
      writeWorkerReport({
        stateDir,
        workerId: 'pro-coder',
        domainId: 'EXP',
        summary: 'Full document superset update',
        proposals: [
          {
            id: 'prop-lesson-superset',
            kind: 'lesson',
            title: 'EXP Domain Technical Lessons & Invariants',
            target: 'lessons/EXP.md',
            content: fullSuperset,
          },
        ],
      });

      const supersetRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-lesson-superset',
        verifyTests: false,
      });
      assert.equal(supersetRes.promoted, true);
      assert.equal(fs.readFileSync(lessonPath, 'utf8'), fullSuperset);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('promoteProposal with kind skill and rule appends without clobbering frontmatter and exposes resolveLessonPromotionContent alias', () => {
    assert.equal(resolveLessonPromotionContent, resolveMarkdownPromotionContent);

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-rule-append-'));
    try {
      const stateDir = path.join(tempRepo, '.state');
      const skillPath = path.join(tempRepo, 'skills', 'app-verification', 'SKILL.md');
      const rulePath = path.join(tempRepo, 'rules', 'job-failure-app-verifier.md');
      fs.mkdirSync(path.dirname(skillPath), { recursive: true });
      fs.mkdirSync(path.dirname(rulePath), { recursive: true });

      const initialSkill = [
        '---',
        'name: app-verification',
        'description: "Stage 5 live verification skill"',
        '---',
        '',
        '# Multi-Source App Verification',
        '',
        '## 2. Verification Modalities',
        '',
        'Original browser check guidance.',
        '',
      ].join('\n');
      fs.writeFileSync(skillPath, initialSkill, 'utf8');

      const initialRule = 'Job execution failed for worker app-verifier: Process exited with code 1\nJob: job-001\n';
      fs.writeFileSync(rulePath, initialRule, 'utf8');

      // 1. Fragment skill proposal appends without clobbering YAML frontmatter or original body
      writeWorkerReport({
        stateDir,
        workerId: 'app-verifier',
        domainId: 'OS',
        summary: 'Add Windows mobile emulate guidance',
        proposals: [
          {
            id: 'prop-skill-fragment',
            kind: 'skill',
            title: 'Prefer chrome-devtools-mcp emulate for 390x844 mobile viewport checks on Windows',
            target: 'skills/app-verification/SKILL.md',
            content: "When verifying mobile viewports (390x844) on Windows desktop Chrome via chrome-devtools-mcp, use emulate({ pageId, viewport: '390x844x2,mobile,touch' }).",
          },
          {
            id: 'prop-skill-prose-title',
            kind: 'skill',
            title: 'Original',
            target: 'skills/app-verification/SKILL.md',
            content: 'Prose-matching title should still append when no heading matches Original.',
          },
          {
            id: 'prop-rule-fragment',
            kind: 'rule',
            title: 'Failure remediation for app-verifier',
            target: 'rules/job-failure-app-verifier.md',
            content: 'Job execution failed for worker app-verifier: Process exited with code 1\nJob: job-002',
          },
        ],
      });

      const skillFragRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-skill-fragment',
        verifyTests: false,
      });
      assert.equal(skillFragRes.promoted, true);

      const afterSkillFrag = fs.readFileSync(skillPath, 'utf8');
      assert.equal(validateSkillFrontmatter(afterSkillFrag, skillPath).name, 'app-verification');
      assert.equal(afterSkillFrag.includes('Original browser check guidance.'), true);
      assert.equal(
        afterSkillFrag.includes('## Prefer chrome-devtools-mcp emulate for 390x844 mobile viewport checks on Windows'),
        true
      );
      assert.equal(afterSkillFrag.includes("viewport: '390x844x2,mobile,touch'"), true);

      // 2. Title appearing only in prose (not heading) still appends
      const proseTitleRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-skill-prose-title',
        verifyTests: false,
      });
      assert.equal(proseTitleRes.promoted, true);
      const afterProseTitle = fs.readFileSync(skillPath, 'utf8');
      assert.equal(afterProseTitle.includes('## Original\n\nProse-matching title should still append'), true);

      // 3. Fragment rule proposal appends rather than clobbering prior job record
      const ruleFragRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-rule-fragment',
        verifyTests: false,
      });
      assert.equal(ruleFragRes.promoted, true);
      const afterRuleFrag = fs.readFileSync(rulePath, 'utf8');
      assert.equal(afterRuleFrag.includes('Job: job-001'), true);
      assert.equal(afterRuleFrag.includes('Job: job-002'), true);

      // 4. Proposal embedding previousContent WITHOUT top-of-file frontmatter must NEVER overwrite SKILL.md frontmatter
      const wrappedWithoutTopFrontmatter = `# Unrelated Header\n\n${afterProseTitle}`;
      const resolvedWrapped = resolveMarkdownPromotionContent(
        {
          kind: 'skill',
          title: 'Wrapped Fragment',
          target: 'skills/app-verification/SKILL.md',
          content: wrappedWithoutTopFrontmatter,
        },
        afterProseTitle,
        { targetPath: 'skills/app-verification/SKILL.md' }
      );
      assert.equal(validateSkillFrontmatter(resolvedWrapped).name, 'app-verification');
      assert.equal(resolvedWrapped.startsWith('---\n'), true);

      // 5. Full SKILL.md replacement starting with valid YAML frontmatter succeeds cleanly
      const fullSkillReplacement = [
        '---',
        'name: app-verification',
        'description: "Updated full Stage 5 skill"',
        '---',
        '',
        '# Updated Multi-Source App Verification',
        '',
        'Complete rewrite with valid frontmatter.',
        '',
      ].join('\n');
      writeWorkerReport({
        stateDir,
        workerId: 'app-verifier',
        domainId: 'OS',
        summary: 'Full valid skill replacement',
        proposals: [
          {
            id: 'prop-skill-full-replace',
            kind: 'skill',
            title: 'Full skill rewrite',
            target: 'skills/app-verification/SKILL.md',
            content: fullSkillReplacement,
          },
          {
            id: 'prop-new-broken-skill',
            kind: 'skill',
            title: 'New broken skill without frontmatter',
            target: 'skills/broken-new-skill/SKILL.md',
            content: '# Missing frontmatter entirely',
          },
        ],
      });

      const fullReplaceRes = promoteProposal({
        repoRoot: tempRepo,
        stateDir,
        proposalId: 'prop-skill-full-replace',
        verifyTests: false,
      });
      assert.equal(fullReplaceRes.promoted, true);
      assert.equal(fs.readFileSync(skillPath, 'utf8'), fullSkillReplacement);

      // 6. Creating a brand-new SKILL.md without valid YAML frontmatter fails loudly
      assert.throws(
        () =>
          promoteProposal({
            repoRoot: tempRepo,
            stateDir,
            proposalId: 'prop-new-broken-skill',
            verifyTests: false,
          }),
        /Invalid skill frontmatter/
      );
      assert.equal(fs.existsSync(path.join(tempRepo, 'skills', 'broken-new-skill', 'SKILL.md')), false);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('verifies lessons/EXP.md exists in repository with real domain lessons', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const lessonPath = path.join(repoRoot, 'lessons', 'EXP.md');
    assert.equal(fs.existsSync(lessonPath), true);
    const content = fs.readFileSync(lessonPath, 'utf8');
    assert.equal(content.includes('Leaf-Account Default Invariant'), true);
    assert.equal(content.includes('Mobile WebAudio Gesture Invariant'), true);
    assert.equal(content.includes('Spec Hygiene'), true);
  });
});

describe('6-Stage Research Funnel and Staged Delivery Pipeline', () => {
  it('exports frozen PIPELINE_STAGES with expected 6 stages, order, model tiers, and gates', () => {
    const stageKeys = Object.keys(PIPELINE_STAGES);
    assert.deepEqual(stageKeys, [
      'STAGE_1_CONTEXT',
      'STAGE_2_SPEC',
      'STAGE_3_IMPLEMENTATION',
      'STAGE_4_REVIEW',
      'STAGE_5_VERIFICATION',
      'STAGE_6_RELEASE',
    ]);
    assert.equal(Object.isFrozen(PIPELINE_STAGES), true);

    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.order, 1);
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.preferredModelSeries, 'neon');
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.gateName, 'GATE_1_EXECUTIVE_ALIGNMENT');

    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.order, 2);
    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.preferredModelSeries, 'neon-or-opus');
    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.thinkingEffort, 'high');
    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.pinnedSlug, 'gemini-4-neon-high');
    assert.equal(PIPELINE_STAGES.STAGE_2_SPEC.gateName, 'GATE_2_TRADEOFF_SELECTION');

    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.order, 3);
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.preferredModelSeries, 'neon');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.upwardBounceTo, 'STAGE_2_SPEC');

    assert.equal(PIPELINE_STAGES.STAGE_4_REVIEW.order, 4);
    assert.equal(PIPELINE_STAGES.STAGE_4_REVIEW.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_4_REVIEW.preferredModelSeries, 'neon-or-opus');
    assert.equal(PIPELINE_STAGES.STAGE_4_REVIEW.pinnedSlug, 'gemini-4-neon-high');
    assert.equal(PIPELINE_STAGES.STAGE_4_REVIEW.mustDifferFromStage, 'STAGE_3_IMPLEMENTATION');

    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.order, 5);
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.preferredModelSeries, 'neon');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.mustDifferFromStage, 'STAGE_3_IMPLEMENTATION');

    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.order, 6);
    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.worker, 'neon-high-implementer');
    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.modelTier, 'pro');
    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.preferredModelSeries, 'neon');
    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.pinnedSlug, 'gemini-4-neon-high');
    assert.equal(PIPELINE_STAGES.STAGE_6_RELEASE.gateName, 'L4_PRODUCTION_RELEASE_GATE');
  });

  it('enriches DOMAIN_REGISTRY with externalDocs, verificationSkill, and requiredSkills', () => {
    const exp = DOMAIN_REGISTRY.EXP;
    assert.equal(exp.externalDocs.includes('https://adk.dev'), true);
    assert.equal(exp.externalDocs.includes('https://firebase.google.com/docs'), true);
    assert.equal(exp.verificationSkill, '.cursor/skills/verify-expense-tracker/SKILL.md');
    assert.deepEqual(exp.requiredSkills, [
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'outcome-review',
      'app-verification',
      'progressive-release',
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]);

    for (const domId of ['GAME', 'JOB', 'BIZ']) {
      const d = DOMAIN_REGISTRY[domId];
      assert.equal(Array.isArray(d.externalDocs), true);
      assert.equal(typeof d.verificationSkill, 'string');
      assert.equal(d.requiredSkills.includes('context-enrichment'), true);
    }
  });

  it('manages pipeline manifest lifecycle: default manifest, stage advancement, and executive decision', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-test-'));
    try {
      const stateDir = path.join(tempDir, '.state');

      // 1. Initial default manifest
      const initial = getPipelineManifest(stateDir, 'AGE-7');
      assert.equal(initial.ticketId, 'AGE-7');
      assert.equal(initial.currentStage, 'STAGE_1_CONTEXT');
      assert.equal(initial.awaitingExecutiveDecision, false);
      assert.equal(initial.executiveGate, null);

      // 2. Advance STAGE_1_CONTEXT with artifact
      const afterStage1 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        domainId: 'EXP',
        stageId: 'STAGE_1_CONTEXT',
        summary: 'Completed context enrichment',
        artifactContent: '# 01 Context Enrichment\nDetails here...',
      });

      assert.equal(afterStage1.awaitingExecutiveDecision, true);
      assert.equal(afterStage1.executiveGate, 'GATE_1_EXECUTIVE_ALIGNMENT');
      assert.equal(afterStage1.nextStage, 'STAGE_2_SPEC');
      const artifactPath = path.join(stateDir, 'pipeline', 'AGE-7', '01-context-enrichment.md');
      assert.equal(fs.existsSync(artifactPath), true);
      assert.equal(fs.readFileSync(artifactPath, 'utf8').includes('01 Context Enrichment'), true);

      // 3. Record Executive Decision
      const afterDecision1 = recordExecutiveDecision({
        stateDir,
        ticketId: 'AGE-7',
        decisionSummary: 'Proceed with Approach B (Offline First)',
        translatedTechnicalConstraints: 'Must keep all calculation logic synchronous in IndexedDB',
      });

      assert.equal(afterDecision1.awaitingExecutiveDecision, false);
      assert.equal(afterDecision1.currentStage, 'STAGE_2_SPEC');
      assert.equal(afterDecision1.executiveGate, null);
      const decisionsPath = path.join(stateDir, 'pipeline', 'AGE-7', 'executive-decisions.md');
      assert.equal(fs.existsSync(decisionsPath), true);
      const decContent = fs.readFileSync(decisionsPath, 'utf8');
      assert.equal(decContent.includes('Approach B (Offline First)'), true);
      assert.equal(decContent.includes('IndexedDB'), true);

      // 4. Advance STAGE_2_SPEC without tradeoffs directly to STAGE_3_IMPLEMENTATION
      const afterStage2 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_2_SPEC',
        summary: 'Proposal spec completed without tradeoffs',
        hasTradeoffs: false,
      });

      assert.equal(afterStage2.currentStage, 'STAGE_3_IMPLEMENTATION');
      assert.equal(afterStage2.awaitingExecutiveDecision, false);

      // 5. Check listPipelineManifests
      const manifests = listPipelineManifests(stateDir);
      assert.equal(Boolean(manifests['AGE-7']), true);
      assert.equal(manifests['AGE-7'].currentStage, 'STAGE_3_IMPLEMENTATION');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('advances STAGE_2_SPEC with hasTradeoffs to GATE_2_TRADEOFF_SELECTION', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-tradeoff-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        domainId: 'EXP',
        stageId: 'STAGE_1_CONTEXT',
      });
      recordExecutiveDecision({
        stateDir,
        ticketId: 'AGE-7',
        decisionSummary: 'Approved',
      });

      const afterStage2 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_2_SPEC',
        hasTradeoffs: true,
        summary: 'Tradeoff required between storage model A and B',
      });

      assert.equal(afterStage2.awaitingExecutiveDecision, true);
      assert.equal(afterStage2.executiveGate, 'GATE_2_TRADEOFF_SELECTION');
      assert.equal(afterStage2.nextStage, 'STAGE_3_IMPLEMENTATION');

      // Operator decides tradeoff
      const afterDecision = recordExecutiveDecision({
        stateDir,
        ticketId: 'AGE-7',
        decisionSummary: 'Selected Model A',
      });
      assert.equal(afterDecision.currentStage, 'STAGE_3_IMPLEMENTATION');
      assert.equal(afterDecision.awaitingExecutiveDecision, false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces Upward Bounce rule when STAGE_3_IMPLEMENTATION encounters missing contracts', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-bounce-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_1_CONTEXT',
      });
      recordExecutiveDecision({ stateDir, ticketId: 'AGE-7', decisionSummary: 'OK' });
      advancePipelineStage({ stateDir, ticketId: 'AGE-7', stageId: 'STAGE_2_SPEC' });

      // Upward Bounce from Stage 3 back to Stage 2
      const bounced = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_3_IMPLEMENTATION',
        status: 'BOUNCED_TO_SPEC',
        agentId: 'flash-implementer',
        bouncedReason: 'Missing field in spec: User profile lacks activeTenantId',
      });

      assert.equal(bounced.currentStage, 'STAGE_2_SPEC');
      assert.equal(bounced.awaitingExecutiveDecision, false);
      assert.equal(bounced.stages.STAGE_3_IMPLEMENTATION.status, 'BOUNCED_TO_SPEC');
      assert.equal(
        bounced.stages.STAGE_3_IMPLEMENTATION.bouncedReason.includes('activeTenantId'),
        true
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces Fresh-Eyes Isolation: Reviewer or Verifier agentId cannot match Stage 3 Implementer', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipeline-fresh-eyes-'));
    try {
      const stateDir = path.join(tempDir, '.state');

      // Setup stage 3 with agentId 'agent-impl-001'
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_3_IMPLEMENTATION',
        status: 'COMPLETED',
        agentId: 'agent-impl-001',
      });

      // Stage 4 Review by SAME agent throws error
      assert.throws(() => {
        advancePipelineStage({
          stateDir,
          ticketId: 'AGE-7',
          stageId: 'STAGE_4_REVIEW',
          agentId: 'agent-impl-001',
        });
      }, /Fresh-eyes violation: Reviewer\/Verifier agentId cannot match Stage 3 Implementer agentId/);

      // Stage 5 Verification by SAME agent throws error
      assert.throws(() => {
        advancePipelineStage({
          stateDir,
          ticketId: 'AGE-7',
          stageId: 'STAGE_5_VERIFICATION',
          agentId: 'agent-impl-001',
        });
      }, /Fresh-eyes violation: Reviewer\/Verifier agentId cannot match Stage 3 Implementer agentId/);

      // Stage 4 Review by DIFFERENT agent succeeds
      const reviewed = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_4_REVIEW',
        agentId: 'agent-reviewer-002',
      });
      assert.equal(reviewed.currentStage, 'STAGE_5_VERIFICATION');

      // Stage 5 Verification by DIFFERENT agent succeeds
      const verified = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-7',
        stageId: 'STAGE_5_VERIFICATION',
        agentId: 'agent-verifier-003',
      });
      assert.equal(verified.currentStage, 'STAGE_6_RELEASE');
      assert.equal(verified.awaitingExecutiveDecision, true);
      assert.equal(verified.executiveGate, 'L4_PRODUCTION_RELEASE_GATE');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('ships 5 new version-controlled skills with valid YAML frontmatter and Mermaid diagrams', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const requiredSkills = [
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'app-verification',
      'progressive-release',
    ];

    for (const skillName of requiredSkills) {
      const skillFile = path.join(repoRoot, 'skills', skillName, 'SKILL.md');
      assert.equal(fs.existsSync(skillFile), true, `Missing skill file: ${skillName}`);
      const content = fs.readFileSync(skillFile, 'utf8');
      assert.equal(content.includes(`name: ${skillName}`), true);
      assert.equal(content.includes('description:'), true);
      assert.equal(content.includes('mermaid'), true);
    }
  });

  it('buildAutoDispatchQueue integrates pipeline manifests and reflects executive gates', () => {
    const domains = [DOMAIN_REGISTRY.EXP];
    const projectProfiles = [
      {
        domainId: 'EXP',
        onboarded: true,
        discoveredStandardsFiles: ['CONTRIBUTING.md', 'SPECS.md'],
        verifyCommand: 'npm test',
        defaultModelTier: 'pro',
      },
    ];
    const linearIssues = {
      issues: [
        {
          id: 'AGE-7',
          title: '[EXP] Implement Investment Requests & ROI analytics',
          priority: 3,
          priorityName: 'Medium',
          status: 'Todo',
          domainId: 'EXP',
        },
      ],
      byDomain: {},
    };

    // When manifest is awaiting executive alignment
    const pipelineManifests = {
      'AGE-7': {
        ticketId: 'AGE-7',
        currentStage: 'STAGE_1_CONTEXT',
        awaitingExecutiveDecision: true,
        executiveGate: 'GATE_1_EXECUTIVE_ALIGNMENT',
      },
    };

    const queue = buildAutoDispatchQueue({
      domains,
      linearIssues,
      projectProfiles,
      pipelineManifests,
    });

    assert.equal(queue.length, 1);
    assert.equal(queue[0].action, 'GATE_1_EXECUTIVE_ALIGNMENT');
    assert.equal(queue[0].autonomyLevel, 'L4');
    assert.equal(queue[0].worker, 'sous');
    assert.equal(queue[0].ticketId, 'AGE-7');
  });

  it('CLI parses pipeline command arguments correctly', () => {
    const parsed = parseArgs([
      'pipeline',
      '--ticket',
      'AGE-7',
      '--stage',
      'STAGE_1_CONTEXT',
      '--tradeoffs',
      '--decision',
      'Approved Approach A',
      '--constraints',
      'Sync IndexedDB',
    ]);

    assert.equal(parsed.command, 'pipeline');
    assert.equal(parsed.values.ticket, 'AGE-7');
    assert.equal(parsed.values.stage, 'STAGE_1_CONTEXT');
    assert.equal(parsed.flags.tradeoffs, true);
    assert.equal(parsed.values.decision, 'Approved Approach A');
    assert.equal(parsed.values.constraints, 'Sync IndexedDB');
  });
});

describe('Domain Lesson Graduation Lifecycle and Engine', () => {
  it('parses graduate subcommand and value flags correctly', () => {
    const parsed = parseArgs([
      'graduate',
      '--domain',
      'EXP',
      '--lesson',
      'Investment Financing Classification',
      '--into',
      'src/utils/roiCalculator.ts',
      '--issue',
      'AGE-7 / GitHub #12',
      '--url',
      'https://github.com/imaerafukien/expense-tracker/pull/18',
      '--summary',
      'Graduated into roiCalculator tests and InsightsPage',
      '--dry-run',
    ]);

    assert.equal(parsed.command, 'graduate');
    assert.equal(parsed.values.domain, 'EXP');
    assert.equal(parsed.values.lesson, 'Investment Financing Classification');
    assert.equal(parsed.values.into, 'src/utils/roiCalculator.ts');
    assert.equal(parsed.values.issue, 'AGE-7 / GitHub #12');
    assert.equal(parsed.values.url, 'https://github.com/imaerafukien/expense-tracker/pull/18');
    assert.equal(parsed.values.summary, 'Graduated into roiCalculator tests and InsightsPage');
    assert.equal(parsed.flags['dry-run'], true);
  });

  it('manages graduateLesson lifecycle: dry-run, section removal, archive creation, and profile integration', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-graduate-test-'));
    try {
      const lessonsDir = path.join(tempDir, 'lessons');
      fs.mkdirSync(lessonsDir, { recursive: true });
      const expLessonPath = path.join(lessonsDir, 'TEST.md');

      const initialContent = `# TEST Domain Technical Lessons

Intro text here.

---

## 1. First Invariant

Details of first invariant.

---

## 2. Volatile Formula Invariant

### High Level Context
Short explanation of volatile formula.

### Technical Specifics
- Always guard when holding duration < 30 days.

---

## 3. Third Invariant

Details of third invariant.
`;
      fs.writeFileSync(expLessonPath, initialContent, 'utf8');

      // Dry run
      const dryResult = graduateLesson({
        repoRoot: tempDir,
        domainId: 'TEST',
        lessonTitle: 'Volatile Formula Invariant',
        graduatedInto: 'src/calc.ts & test/calc.test.ts',
        issueRef: 'AGE-99',
        mergeUrl: 'https://github.com/example/pr/1',
        dryRun: true,
      });

      assert.equal(dryResult.dryRun, true);
      assert.equal(dryResult.sectionTitle, '2. Volatile Formula Invariant');
      assert.equal(fs.readFileSync(expLessonPath, 'utf8'), initialContent);
      assert.equal(fs.existsSync(path.join(tempDir, 'lessons', 'graduated', 'TEST.md')), false);

      // Real execution
      const result = graduateLesson({
        repoRoot: tempDir,
        domainId: 'TEST',
        lessonTitle: 'volatile formula',
        graduatedInto: 'src/calc.ts & test/calc.test.ts',
        issueRef: 'AGE-99',
        mergeUrl: 'https://github.com/example/pr/1',
        summary: 'Codified into automated tests and guard badge.',
      });

      assert.equal(result.graduated, true);
      assert.equal(result.sectionTitle, '2. Volatile Formula Invariant');

      // Verify active file has section removed
      const updatedActive = fs.readFileSync(expLessonPath, 'utf8');
      assert.equal(updatedActive.includes('Volatile Formula Invariant'), false);
      assert.equal(updatedActive.includes('1. First Invariant'), true);
      assert.equal(updatedActive.includes('3. Third Invariant'), true);

      // Verify graduated file has audit record
      const graduatedFile = path.join(tempDir, 'lessons', 'graduated', 'TEST.md');
      assert.equal(fs.existsSync(graduatedFile), true);
      const graduatedContent = fs.readFileSync(graduatedFile, 'utf8');
      assert.equal(graduatedContent.includes('## [Graduated] 2. Volatile Formula Invariant'), true);
      assert.equal(
        graduatedContent.includes('**Graduated Into (Permanent Lever)**: src/calc.ts & test/calc.test.ts'),
        true
      );
      assert.equal(graduatedContent.includes('**Issue Reference**: AGE-99'), true);
      assert.equal(
        graduatedContent.includes('**Merge / PR Link**: https://github.com/example/pr/1'),
        true
      );
      assert.equal(graduatedContent.includes('Always guard when holding duration < 30 days.'), true);

      // Verify project profile integration
      const profile = collectProjectProfile(
        { id: 'TEST', name: 'Test Domain' },
        { repoRoot: tempDir, stateDir: path.join(tempDir, '.state') }
      );
      assert.equal(profile.hasGraduatedLessons, true);
      assert.equal(profile.graduatedLessonFile, 'lessons/graduated/TEST.md');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('throws helpful errors when active lesson file or section is not found', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-graduate-err-'));
    try {
      assert.throws(() => {
        graduateLesson({
          repoRoot: tempDir,
          domainId: 'NONEXISTENT',
          lessonTitle: 'Foo',
          graduatedInto: 'bar.ts',
          issueRef: 'AGE-1',
          mergeUrl: 'http://example.com',
        });
      }, /Active lesson file not found/);

      fs.mkdirSync(path.join(tempDir, 'lessons'), { recursive: true });
      fs.writeFileSync(path.join(tempDir, 'lessons', 'EXIST.md'), '# Title\n\n## 1. Foo\nBar\n');

      assert.throws(() => {
        graduateLesson({
          repoRoot: tempDir,
          domainId: 'EXIST',
          lessonTitle: 'Nonexistent Heading',
          graduatedInto: 'bar.ts',
          issueRef: 'AGE-1',
          mergeUrl: 'http://example.com',
        });
      }, /No section matching "Nonexistent Heading" found/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('ships skills/lesson-graduation/SKILL.md with valid YAML frontmatter and Mermaid flowchart', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const skillPath = path.join(repoRoot, 'skills', 'lesson-graduation', 'SKILL.md');
    assert.equal(fs.existsSync(skillPath), true, 'Missing skills/lesson-graduation/SKILL.md');
    const content = fs.readFileSync(skillPath, 'utf8');
    assert.equal(content.includes('name: lesson-graduation'), true);
    assert.equal(content.includes('description:'), true);
    assert.equal(content.includes('mermaid'), true);
  });

  it('verifies lessons/graduated/EXP.md contains graduated Section 4 record', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const graduatedPath = path.join(repoRoot, 'lessons', 'graduated', 'EXP.md');
    assert.equal(fs.existsSync(graduatedPath), true, 'Missing lessons/graduated/EXP.md');
    const content = fs.readFileSync(graduatedPath, 'utf8');
    assert.equal(
      content.includes('## [Graduated] 4. Investment Financing Classification & 30-Day XIRR Guard Invariant'),
      true
    );
    assert.equal(content.includes('**Issue Reference**: AGE-7 / GitHub #12'), true);
    assert.equal(
      content.includes(
        '**Merge / PR Link**: https://github.com/imaerafukien/expense-tracker/pull/18 (commit 202b2df)'
      ),
      true
    );
    assert.equal(content.includes('30-Day XIRR Guard'), true);

    const activeExpPath = path.join(repoRoot, 'lessons', 'EXP.md');
    const activeContent = fs.readFileSync(activeExpPath, 'utf8');
    assert.equal(activeContent.includes('4. Investment Financing Classification'), false);
  });
});

describe('Dedicated Pinned Agents & Malleable Model/Effort Resolver', () => {
  it('parses real agy models stdout with parseAgyModelsOutput', () => {
    const rawAgy = `
Fetching available models...
gemini-4-argon-medium\tGemini 4 Argon (Medium)
gemini-4-argon-high\tGemini 4 Argon (High)
gemini-4-argon-low\tGemini 4 Argon (Low)
gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)
gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)
gemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)
gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)
gemini-3.8-flash-high\tGemini 3.8 Flash (High)
gemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)
gemini-3.8-flash-low\tGemini 3.8 Flash (Low)
claude-opus-5-5-low\tClaude Opus 5.5 (Low)
claude-opus-5-5-medium\tClaude Opus 5.5 (Medium)
claude-opus-5-5-high\tClaude Opus 5.5 (High)
claude-sonnet-5-5-low\tClaude Sonnet 5.5 (Low)
claude-sonnet-5-5-medium\tClaude Sonnet 5.5 (Medium)
claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)
gpt-oss-120b-medium\tGPT-OSS 120B (Medium)
`;
    const parsed = parseAgyModelsOutput(rawAgy);
    assert.equal(parsed.slugs.length, 17);
    assert.equal(parsed.slugs.includes('gemini-3.8-flash-high'), true);
    assert.equal(parsed.slugs.includes('gpt-oss-120b-medium'), true);
    assert.deepEqual(parsed.byBaseSlug['gemini-3.8-flash'], ['high', 'medium', 'low']);
    assert.deepEqual(parsed.byBaseSlug['gemini-4-hydrogen'], ['high', 'xhigh', 'medium', 'low']);
    assert.deepEqual(parsed.byBaseSlug['gemini-4-argon'], ['medium', 'high', 'low']);

    // Fallback detection when execFn fails
    const fallback = detectAvailableModels({
      execFn: () => {
        throw new Error('CLI missing');
      },
    });
    assert.equal(fallback.slugs.length > 0, true);
    assert.equal(fallback.slugs.includes('gemini-4-hydrogen-xhigh'), true);
  });

  it('resolves best effort slug with Effort Ladder Fallback and future model upgrade malleability', () => {
    const liveAvailable = [
      'gemini-3.8-flash-high',
      'gemini-3.8-flash-medium',
      'gemini-3.8-flash-low',
    ];

    // Today: targetEffort 'xhigh' on Flash 3.8 walks down ladder to 'high' with downgraded: true
    const todayRes = resolveBestEffortSlug({
      family: 'flash',
      targetEffort: 'xhigh',
      availableSlugs: liveAvailable,
    });
    assert.deepEqual(todayRes, {
      resolvedSlug: 'gemini-3.8-flash-high',
      resolvedBaseSlug: 'gemini-3.8-flash',
      targetEffort: 'xhigh',
      resolvedEffort: 'high',
      downgraded: true,
    });

    // Tomorrow: gemini-4-flash-xhigh appears in available models
    const futureAvailable = [
      'gemini-4-flash-xhigh',
      'gemini-4-flash-high',
      ...liveAvailable,
    ];
    const futureRes = resolveBestEffortSlug({
      family: 'flash',
      targetEffort: 'xhigh',
      availableSlugs: futureAvailable,
    });
    assert.deepEqual(futureRes, {
      resolvedSlug: 'gemini-4-flash-xhigh',
      resolvedBaseSlug: 'gemini-4-flash',
      targetEffort: 'xhigh',
      resolvedEffort: 'xhigh',
      downgraded: false,
    });

    // Target max walks down to highest available
    const maxRes = resolveBestEffortSlug({
      family: 'flash',
      targetEffort: 'max',
      availableSlugs: liveAvailable,
    });
    assert.equal(maxRes.resolvedSlug, 'gemini-3.8-flash-high');
    assert.equal(maxRes.downgraded, true);

    // Target low matches exact low
    const lowRes = resolveBestEffortSlug({
      family: 'flash',
      targetEffort: 'low',
      availableSlugs: liveAvailable,
    });
    assert.equal(lowRes.resolvedSlug, 'gemini-3.8-flash-low');
    assert.equal(lowRes.downgraded, false);
  });

  it('manages model config persistence and family override malleability', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-models-test-'));
    try {
      const emptyConfig = loadModelConfig(tempDir);
      assert.deepEqual(emptyConfig, { families: {}, workers: {} });

      // Save family override
      saveModelConfig(tempDir, { families: { pro: 'gemini-4-pro' } });
      const loaded = loadModelConfig(tempDir);
      assert.equal(loaded.families.pro, 'gemini-4-pro');

      // Test resolveAllWorkerModels with family override
      const availableSlugs = [
        'gemini-4-pro-low',
        'gemini-4-pro-high',
        'gemini-4-flash-high',
        'gemini-4-flash-medium',
        'gemini-3.8-flash-high',
        'gemini-4-neon-high',
        'gemini-4-neon-medium',
        'gemini-4-neon-low',
      ];
      const allRes = resolveAllWorkerModels({
        stateDir: tempDir,
        availableSlugs,
      });

      assert.equal(
        allRes.workers['flash-implementer'].resolvedBaseSlug,
        'gemini-4-pro'
      );
      assert.equal(
        allRes.workers['flash-implementer'].resolvedSlug,
        'gemini-4-pro-low'
      );
      assert.equal(
        allRes.workers['flash-scanner'].resolvedBaseSlug,
        'gemini-4-pro'
      );
      assert.equal(
        allRes.workers['spec-architect'].resolvedBaseSlug,
        'gemini-4-pro'
      );
      assert.equal(
        allRes.workers['neon-high-implementer'].resolvedBaseSlug,
        'gemini-4-neon'
      );

      // Worker specific override (reset pro family override to gemini-4-neon first)
      saveModelConfig(tempDir, {
        families: { pro: 'gemini-4-neon' },
        workers: {
          'spec-architect': { targetEffort: 'medium', family: 'pro' },
        },
      });
      const workerRes = resolveAllWorkerModels({
        stateDir: tempDir,
        availableSlugs,
      });
      assert.equal(workerRes.workers['spec-architect'].resolvedEffort, 'medium');
      assert.equal(
        workerRes.workers['spec-architect'].resolvedSlug,
        'gemini-4-neon-medium'
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('applies pinned models to agents and verifies global asset synchronization', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-agents-repo-'));
    const tempGlobal = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-agents-global-'));
    try {
      const agentsDir = path.join(tempRepo, 'agents');
      fs.mkdirSync(agentsDir, { recursive: true });

      // Seed 2 mock agents
      fs.writeFileSync(
        path.join(agentsDir, 'sous.md'),
        '---\nname: sous\nmodel: old-model-high\nsubagent: true\n---\n# Instructions'
      );
      fs.writeFileSync(
        path.join(agentsDir, 'flash-implementer.md'),
        '---\nname: flash-implementer\nmodel: gemini-3.8-flash-high\nsubagent: true\n---\n# Instructions'
      );

      const resolvedWorkers = {
        sous: { resolvedSlug: 'gemini-4-argon-high' },
        'flash-implementer': { resolvedSlug: 'gemini-4-flash-xhigh' },
      };

      const applied = applyPinnedModelsToAgents({
        repoRoot: tempRepo,
        resolvedWorkers,
        dryRun: false,
      });

      assert.equal(applied.updatedFiles.length, 2);
      const sousContent = fs.readFileSync(path.join(agentsDir, 'sous.md'), 'utf8');
      assert.equal(sousContent.includes('model: pro'), true);
      assert.equal(sousContent.includes('# pinnedSlug: gemini-4-argon-high'), true);
      const flashContent = fs.readFileSync(path.join(agentsDir, 'flash-implementer.md'), 'utf8');
      assert.equal(flashContent.includes('model: pro'), true);
      assert.equal(flashContent.includes('# pinnedSlug: gemini-4-flash-xhigh'), true);

      // Sync to global
      const syncRes = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: tempGlobal,
        dryRun: false,
      });
      assert.equal(syncRes.copiedFiles.length, 2);
      const syncedSous = fs.readFileSync(path.join(tempGlobal, 'agents', 'sous.md'), 'utf8');
      assert.equal(syncedSous.includes('model: pro'), true);
      assert.equal(syncedSous.includes('# pinnedSlug: gemini-4-argon-high'), true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempGlobal, { recursive: true, force: true });
    }
  });

  it('parses models CLI subcommand and options', () => {
    const args1 = ['models', '--family', 'flash', '--slug', 'gemini-4-flash'];
    const p1 = parseArgs(args1);
    assert.equal(p1.command, 'models');
    assert.equal(p1.values.family, 'flash');
    assert.equal(p1.values.slug, 'gemini-4-flash');

    const args2 = ['models', '--worker', 'flash-implementer', '--effort', 'xhigh'];
    const p2 = parseArgs(args2);
    assert.equal(p2.command, 'models');
    assert.equal(p2.values.worker, 'flash-implementer');
    assert.equal(p2.values.effort, 'xhigh');
  });

  it('Test 1: parses cooldown durations and extracts quota failure telemetry', () => {
    assert.equal(parseCooldownDuration('5h'), 18000000);
    assert.equal(parseCooldownDuration('30m'), 1800000);
    assert.equal(parseCooldownDuration('2d 3h'), (2 * 86400 + 3 * 3600) * 1000);
    assert.equal(parseCooldownDuration('resets in 2h 15m'), (2 * 3600 + 15 * 60) * 1000);
    assert.equal(parseCooldownDuration('invalid'), 18000000);

    // Compound untokenized durations
    assert.equal(parseCooldownDuration('3h20m'), 12000000);
    assert.equal(parseCooldownDuration('1d2h30m'), 95400000);

    // Loose fallback preserved vs strict validation
    assert.equal(parseCooldownDuration('notattl'), 18000000);
    assert.equal(parseCooldownDuration('notattl', { strict: true }), null);
    assert.equal(parseCooldownDuration('5hbogus', { strict: true }), null);
    assert.equal(parseCooldownDuration('3h20m', { strict: true }), 12000000);

    const telemetry = extractQuotaFailureTelemetry('RESOURCE_EXHAUSTED: Quota exceeded for gemini-4-argon');
    assert.equal(telemetry.isQuota, true);
    assert.equal(telemetry.baseSlug, 'gemini-4-argon');
  });

  it('Test 2: preserves backward compatibility for loadModelConfig and resolveBestEffortSlug', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-compat-test-'));
    try {
      const res = loadModelConfig(tempDir);
      assert.deepEqual(res, { families: {}, workers: {} });

      const bestEffort = resolveBestEffortSlug({
        family: 'flash',
        targetEffort: 'xhigh',
        availableSlugs: ['gemini-4-flash-xhigh'],
      });
      assert.deepEqual(Object.keys(bestEffort).sort(), [
        'downgraded',
        'resolvedBaseSlug',
        'resolvedEffort',
        'resolvedSlug',
        'targetEffort',
      ]);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('Test 3: persists cooldown ledger and handles automatic expiry and clearing', () => {
    const now = 1000000;
    const ledger = {
      'gemini-4-argon': {
        throttledAt: new Date(now).toISOString(),
        retryAfter: new Date(now + 10000).toISOString(),
        reason: 'Rate limit',
        failureCount: 1,
      },
    };

    assert.equal(isModelInCooldown('gemini-4-argon', ledger, now).inCooldown, true);
    assert.equal(isModelInCooldown('gemini-4-argon', ledger, now + 15000).inCooldown, false);

    const cleaned = cleanExpiredCooldowns(ledger, now + 15000);
    assert.equal('gemini-4-argon' in cleaned, false);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-cooldown-test-'));
    try {
      recordModelCooldown({
        stateDir: tempDir,
        baseSlug: 'gemini-4-argon',
        duration: '1h',
        reason: 'Trial',
        now,
      });
      const recorded = loadExtendedModelConfig(tempDir);
      assert.equal(Boolean(recorded.cooldownLedger['gemini-4-argon']), true);

      clearModelCooldown({ stateDir: tempDir, baseSlug: 'gemini-4-argon' });
      const clearedOne = loadExtendedModelConfig(tempDir);
      assert.equal(Boolean(clearedOne.cooldownLedger['gemini-4-argon']), false);

      recordModelCooldown({
        stateDir: tempDir,
        baseSlug: 'gemini-4-hydrogen',
        duration: '1h',
        reason: 'Trial',
        now,
      });
      clearModelCooldown({ stateDir: tempDir, baseSlug: 'all' });
      const clearedAll = loadExtendedModelConfig(tempDir);
      assert.deepEqual(clearedAll.cooldownLedger, {});

      recordModelCooldown({
        stateDir: tempDir,
        baseSlug: 'gemini-4-carbon',
        duration: '3h20m',
        reason: 'Compound duration test',
        now,
      });
      const compoundRecorded = loadExtendedModelConfig(tempDir);
      assert.equal(
        new Date(compoundRecorded.cooldownLedger['gemini-4-carbon'].retryAfter).getTime(),
        now + 12000000
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('Test 4: resolves role pool priority chains and active cooldown fallbacks', () => {
    const availableSlugs = [
      'claude-opus-5-5-high',
      'claude-opus-5-5-medium',
      'gemini-4-neon-high',
      'gemini-4-neon-medium',
      'gemini-4-hydrogen-xhigh',
      'gemini-4-hydrogen-high',
    ];
    const rolePools = {
      depth: ['claude-opus-5-5', 'gemini-4-neon', 'gemini-4-hydrogen'],
    };

    // 1. Primary available
    const res1 = resolveModelWithFallback({
      rolePool: 'depth',
      targetEffort: 'high',
      availableSlugs,
      config: { rolePools },
      cooldownLedger: {},
    });
    assert.equal(res1.resolvedSlug, 'claude-opus-5-5-high');
    assert.equal(res1.activeFallback, false);
    assert.equal(res1.priorityIndex, 0);

    // 2. Primary in cooldown -> fallback to neon
    const now = Date.now();
    const cooldown1 = {
      'claude-opus-5-5': {
        throttledAt: new Date(now).toISOString(),
        retryAfter: new Date(now + 60000).toISOString(),
        reason: '429',
      },
    };
    const res2 = resolveModelWithFallback({
      rolePool: 'depth',
      targetEffort: 'high',
      availableSlugs,
      config: { rolePools },
      cooldownLedger: cooldown1,
      now,
    });
    assert.equal(res2.resolvedSlug, 'gemini-4-neon-high');
    assert.equal(res2.activeFallback, true);
    assert.equal(res2.priorityIndex, 1);

    // 3. Both in cooldown -> fallback to hydrogen honoring targetEffort ('high', NOT forced xhigh)
    const cooldown2 = {
      ...cooldown1,
      'gemini-4-neon': {
        throttledAt: new Date(now).toISOString(),
        retryAfter: new Date(now + 60000).toISOString(),
        reason: '429',
      },
    };
    const res3 = resolveModelWithFallback({
      rolePool: 'depth',
      targetEffort: 'high',
      availableSlugs,
      config: { rolePools },
      cooldownLedger: cooldown2,
      now,
    });
    assert.equal(res3.resolvedSlug, 'gemini-4-hydrogen-high');
    assert.equal(res3.activeFallback, true);
    assert.equal(res3.priorityIndex, 2);
  });

  it('Test 5: honors declared targetEffort on gemini-4-hydrogen without forcing xhigh, while honoring per-model modelEfforts', () => {
    const availableSlugs = [
      'gemini-4-hydrogen-xhigh',
      'gemini-4-hydrogen-high',
      'gemini-4-hydrogen-medium',
    ];

    const w1 = resolveModelWithFallback({
      workerId: 'context-enricher',
      rolePool: 'breadth',
      targetEffort: 'high',
      availableSlugs,
    });
    assert.equal(w1.resolvedEffort, 'high');
    assert.equal(w1.resolvedSlug, 'gemini-4-hydrogen-high');

    const w2 = resolveModelWithFallback({
      workerId: 'spec-architect',
      rolePool: 'depth',
      targetEffort: 'high',
      availableSlugs,
    });
    assert.equal(w2.resolvedEffort, 'high');
    assert.equal(w2.resolvedSlug, 'gemini-4-hydrogen-high');

    const w3 = resolveModelWithFallback({
      workerId: 'flash-scanner',
      rolePool: 'flash',
      targetEffort: 'medium',
      availableSlugs,
    });
    assert.equal(w3.resolvedEffort, 'medium');
    assert.equal(w3.resolvedSlug, 'gemini-4-hydrogen-medium');

    // Explicit xhigh target still resolves cleanly when requested
    const w4 = resolveModelWithFallback({
      workerId: 'flash-scanner',
      rolePool: 'flash',
      targetEffort: 'xhigh',
      availableSlugs,
    });
    assert.equal(w4.resolvedEffort, 'xhigh');
    assert.equal(w4.resolvedSlug, 'gemini-4-hydrogen-xhigh');
  });

  it('Test 6: enforces frontmatter alignment and preserves pinnedSlug during cooldown fallback', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const ceContent = fs.readFileSync(path.join(repoRoot, 'agents', 'context-enricher.md'), 'utf8');
    assert.equal(ceContent.includes('model: pro'), true);
    assert.equal(ceContent.includes('# pinnedSlug: gemini-4-neon-low'), true);

    const avContent = fs.readFileSync(path.join(repoRoot, 'agents', 'app-verifier.md'), 'utf8');
    assert.equal(avContent.includes('model: pro'), true);
    assert.equal(avContent.includes('# pinnedSlug: gemini-4-neon-low'), true);

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-frontmatter-test-'));
    try {
      const agentsDir = path.join(tempRepo, 'agents');
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.writeFileSync(
        path.join(agentsDir, 'spec-architect.md'),
        '---\nname: spec-architect\nmodel: pro\n# pinnedSlug: gemini-4-neon-high\n# targetEffort: high\nsubagent: true\n---\n# Instructions'
      );

      // Active fallback scenario
      const resolvedWorkers = {
        'spec-architect': {
          modelTier: 'pro',
          targetEffort: 'high',
          resolvedSlug: 'gemini-4-hydrogen-high',
          activeFallback: true,
          reason: 'Cooldown fallback',
        },
      };

      applyPinnedModelsToAgents({
        repoRoot: tempRepo,
        resolvedWorkers,
        dryRun: false,
      });

      const updated = fs.readFileSync(path.join(agentsDir, 'spec-architect.md'), 'utf8');
      assert.equal(updated.includes('model: pro'), true);
      assert.equal(updated.includes('# pinnedSlug: gemini-4-neon-high'), true);
      assert.equal(updated.includes('# activeSlug: gemini-4-hydrogen-high'), true);
      assert.equal(updated.includes('# fallbackReason: Cooldown fallback'), true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('Test 7: executes declarative CLI subcommands and agent-optimized tooltips', async () => {
    const code1 = await runCli([
      'models',
      'chain',
      '--role',
      'depth',
      '--replace',
      'gemini-4-argon=gemini-4-carbon',
      '--dry-run',
    ]);
    assert.equal(code1, 0);

    const code2 = await runCli([
      'models',
      'add',
      '--model',
      'gemini-5-pro',
      '--efforts',
      'max,xhigh,high,medium,low',
      '--role',
      'depth',
      '--dry-run',
    ]);
    assert.equal(code2, 0);

    const code3 = await runCli(['models', 'chain', '--role', 'invalid-pool']);
    assert.equal(code3, 1);

    const codeInvalidTtl = await runCli([
      'models',
      'cooldown',
      '--model',
      'gemini-4-argon',
      '--ttl',
      'notattl',
    ]);
    assert.equal(codeInvalidTtl, 1);
  });

  it('Test 8: injects CLI launcher arguments and records resolution in pipeline manifest', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-launcher-test-'));
    const tempState = path.join(tempRepo, '.state');
    fs.mkdirSync(tempState, { recursive: true });

    try {
      const launchArgs = buildSousLaunchArgs({
        repoRoot: tempRepo,
        snapshot: {},
        stateDir: tempState,
      });
      assert.equal(launchArgs.includes('--agent'), true);
      assert.equal(launchArgs.includes('sous'), true);
      assert.equal(launchArgs.includes('--model'), true);
      assert.equal(launchArgs.includes('--effort'), true);

      const manifest = advancePipelineStage({
        stateDir: tempState,
        ticketId: 'AGE-15',
        stageId: 'STAGE_2_SPEC',
        resolvedSlug: 'gemini-4-hydrogen-xhigh',
        resolvedBaseSlug: 'gemini-4-hydrogen',
        resolvedEffort: 'xhigh',
        activeFallback: true,
      });

      const stageRec = manifest.stages['STAGE_2_SPEC'];
      assert.equal(stageRec.resolvedSlug, 'gemini-4-hydrogen-xhigh');
      assert.equal(stageRec.resolvedBaseSlug, 'gemini-4-hydrogen');
      assert.equal(stageRec.resolvedEffort, 'xhigh');
      assert.equal(stageRec.activeFallback, true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('Test 9: parses live agy /usage output and maps groups and buckets to base slugs', () => {
    const rawFixture = JSON.stringify({
      status: 'SUCCESS',
      num_turns: 0,
      usage: { total_tokens: 0 },
      command: {
        name: 'usage',
        data: {
          groups: [
            {
              name: 'Gemini Models',
              description: 'Models within this group: Gemini 4 Hydrogen, Gemini 3.8 Flash',
              buckets: [
                {
                  id: 'gemini-weekly',
                  name: 'Weekly Limit Remaining',
                  window: 'weekly',
                  remaining_fraction: 1,
                  reset_time: '2026-11-21T10:36:28Z',
                },
                {
                  id: 'gemini-5h',
                  name: 'Five Hour Limit Remaining',
                  window: '5h',
                  remaining_fraction: 0.85,
                  reset_time: '2026-11-14T15:36:28Z',
                },
              ],
            },
            {
              name: 'Claude and GPT models',
              description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B',
              buckets: [
                {
                  id: '3p-weekly',
                  name: 'Weekly Limit Remaining',
                  window: 'weekly',
                  remaining_fraction: 1,
                  reset_time: '2026-11-21T10:36:28Z',
                },
                {
                  id: '3p-5h',
                  name: 'Five Hour Limit Remaining',
                  window: '5h',
                  remaining_fraction: 0.12,
                  reset_time: '2026-11-14T15:36:28Z',
                },
              ],
            },
            {
              name: 'Gemini 4 Argon',
              description: 'For paid Pro plans, Argon quota is separate.',
              buckets: [
                {
                  id: 'gemini-argon-wtu-weekly',
                  name: 'Gemini 4 Argon Weekly Limit',
                  window: 'weekly',
                  remaining_fraction: 0.9798666834831238,
                  reset_time: '2026-11-21T10:34:22Z',
                },
              ],
            },
          ],
        },
      },
    });

    const parsed = parseAgyUsageOutput(rawFixture);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.groups.length, 3);

    // Group 0: Gemini Models (unified bucket covering Neon, Carbon, Argon, Hydrogen, Flash)
    assert.equal(parsed.groups[0].name, 'Gemini Models');
    assert.deepEqual(parsed.groups[0].buckets[0].models, [
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-hydrogen',
      'gemini-4-flash',
      'gemini-3.8-flash',
    ]);

    // Group 1: Claude & GPT Models
    assert.equal(parsed.groups[1].name, 'Claude and GPT models');
    assert.deepEqual(parsed.groups[1].buckets[0].models, [
      'claude-opus-5-5',
      'claude-sonnet-5-5',
      'gpt-oss-120b',
    ]);

    // Group 2: Gemini 4 Argon
    assert.equal(parsed.groups[2].name, 'Gemini 4 Argon');
    assert.deepEqual(parsed.groups[2].buckets[0].models, ['gemini-4-argon']);

    // Empty or invalid input handling
    assert.equal(parseAgyUsageOutput(null).ok, false);
    assert.equal(parseAgyUsageOutput('not-json').ok, false);
  });

  it('Test 10: probes live agy usage quota, records cooldowns for exhausted buckets, and clears stale cooldowns when quota recovers', () => {
    const tempState = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-quota-probe-test-'));
    try {
      const now = Date.parse('2026-11-14T12:00:00Z');
      const resetTimeFuture = '2026-11-14T15:36:28Z';

      // 1. Quota Exhaustion for Claude & GPT group (3p-5h at 0% quota)
      const exhaustedFixture = {
        status: 'SUCCESS',
        num_turns: 0,
        usage: { total_tokens: 0 },
        command: {
          name: 'usage',
          data: {
            groups: [
              {
                name: 'Claude and GPT models',
                buckets: [
                  {
                    id: '3p-5h',
                    name: 'Five Hour Limit Remaining',
                    window: '5h',
                    remaining_fraction: 0.0,
                    reset_time: resetTimeFuture,
                  },
                ],
              },
            ],
          },
        },
      };

      const probe1 = probeAgyUsageQuota({
        stateDir: tempState,
        execFn: () => JSON.stringify(exhaustedFixture),
        reserveThreshold: 0.0,
        now,
      });

      assert.equal(probe1.ok, true);
      assert.equal(probe1.triggeredCooldowns.length, 3);
      const triggeredSlugs = probe1.triggeredCooldowns.map((t) => t.baseSlug).sort();
      assert.deepEqual(triggeredSlugs, ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-oss-120b']);

      // Verify cooldown ledger persisted on disk
      const config1 = loadExtendedModelConfig(tempState);
      assert.equal(Boolean(config1.cooldownLedger['claude-opus-5-5']), true);
      assert.equal(
        config1.cooldownLedger['claude-opus-5-5'].retryAfter,
        new Date(resetTimeFuture).toISOString()
      );

      // 2. Recovery: Quota resets (remaining_fraction = 1.0 > 0.0)
      const recoveredFixture = {
        status: 'SUCCESS',
        num_turns: 0,
        usage: { total_tokens: 0 },
        command: {
          name: 'usage',
          data: {
            groups: [
              {
                name: 'Claude and GPT models',
                buckets: [
                  {
                    id: '3p-5h',
                    name: 'Five Hour Limit Remaining',
                    window: '5h',
                    remaining_fraction: 1.0,
                    reset_time: '2026-11-14T20:36:28Z',
                  },
                ],
              },
            ],
          },
        },
      };

      const probe2 = probeAgyUsageQuota({
        stateDir: tempState,
        execFn: () => JSON.stringify(recoveredFixture),
        reserveThreshold: 0.0,
        now,
      });

      assert.equal(probe2.ok, true);
      assert.equal(probe2.triggeredCooldowns.length, 0);
      assert.equal(probe2.clearedCooldowns.length, 3);
      const clearedSlugs = probe2.clearedCooldowns.map((c) => c.baseSlug).sort();
      assert.deepEqual(clearedSlugs, ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-oss-120b']);

      const config2 = loadExtendedModelConfig(tempState);
      assert.equal(Boolean(config2.cooldownLedger['claude-opus-5-5']), false);
    } finally {
      fs.rmSync(tempState, { recursive: true, force: true });
    }
  });

  it('Test 11: executes models probe CLI and models sync --probe with reserve thresholds', async () => {
    const codeProbe = await runCli(['models', 'probe', '--reserve', '0.05', '--dry-run']);
    assert.equal(codeProbe, 0);

    const codeProbeJson = await runCli(['models', 'probe', '--json', '--dry-run']);
    assert.equal(codeProbeJson, 0);

    const codeSyncProbe = await runCli(['models', 'sync', '--probe', '--reserve', '0.05', '--dry-run']);
    assert.equal(codeSyncProbe, 0);
  });

  it('Test 12: auto-persists unacknowledged isQuota retrospect errors in buildStationSnapshot', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-station-quota-test-'));
    const tempState = path.join(tempRepo, '.state');
    const tempBrain = path.join(tempRepo, '.brain');
    fs.mkdirSync(tempState, { recursive: true });
    fs.mkdirSync(tempBrain, { recursive: true });

    try {
      const convoId = 'session-429-test-12345678';
      const sessionDir = path.join(tempBrain, convoId);
      fs.mkdirSync(sessionDir, { recursive: true });

      const logsDir = path.join(sessionDir, '.system_generated', 'logs');
      fs.mkdirSync(logsDir, { recursive: true });
      fs.writeFileSync(
        path.join(logsDir, 'transcript.jsonl'),
        JSON.stringify({
          source: 'USER_EXPLICIT',
          content: 'Run developer task',
          step_index: 0,
        }) +
          '\n' +
          JSON.stringify({
            step_index: 1,
            type: 'TOOL_INVOCATION',
            status: 'ERROR',
            created_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
            error: '429 RESOURCE_EXHAUSTED: Quota exceeded for gemini-4-argon, retry-after: 2h',
          })
      );

      const snapshot = buildStationSnapshot({
        repoRoot: tempRepo,
        stateDir: tempState,
        brainDir: tempBrain,
        dryRun: false,
      });

      // Verify auto-persisted cooldown in snapshot and disk ledger
      assert.equal(Boolean(snapshot.modelCooldowns['gemini-4-argon']), true);
      const cfg = loadExtendedModelConfig(tempState);
      assert.equal(Boolean(cfg.cooldownLedger['gemini-4-argon']), true);
      assert.equal(cfg.cooldownLedger['gemini-4-argon'].reason.includes('Auto-detected 429'), true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('Test 13: evaluates effortUpgraded vs downgraded semantics and verifies applyPinnedModelsToAgents baseline preservation on sync', () => {
    // 1. Effort upgraded vs downgraded semantics
    // Maintainer targets 'medium' on Opus, but modelEfforts upgrades fallback on Neon to 'high' -> upgrade!
    const now = Date.now();
    const upgraded = resolveModelWithFallback({
      workerId: 'maintainer',
      rolePool: 'maintainer',
      targetEffort: 'medium',
      availableSlugs: ['claude-opus-5-5-medium', 'gemini-4-neon-high', 'gemini-4-hydrogen-high'],
      cooldownLedger: {
        'claude-opus-5-5': {
          throttledAt: new Date(now).toISOString(),
          retryAfter: new Date(now + 60000).toISOString(),
          reason: '429',
        },
      },
      now,
    });
    assert.equal(upgraded.resolvedBaseSlug, 'gemini-4-neon');
    assert.equal(upgraded.resolvedEffort, 'high');
    assert.equal(upgraded.effortUpgraded, true);
    assert.equal(upgraded.effortAdjusted, true);
    assert.equal(upgraded.downgraded, true); // backward-compatible flag

    // Target 'high', resolved to 'medium' -> downgraded, not upgraded
    const lowered = resolveModelWithFallback({
      workerId: 'spec-architect',
      rolePool: 'depth',
      targetEffort: 'high',
      availableSlugs: ['claude-opus-5-5-medium'],
    });
    assert.equal(lowered.resolvedEffort, 'medium');
    assert.equal(lowered.effortUpgraded, false);
    assert.equal(lowered.downgraded, true);

    // 2. applyPinnedModelsToAgents baseline preservation
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-baseline-preservation-test-'));
    const tempState = path.join(tempRepo, '.state');
    const agentsDir = path.join(tempRepo, 'agents');
    fs.mkdirSync(tempState, { recursive: true });
    fs.mkdirSync(agentsDir, { recursive: true });

    try {
      fs.writeFileSync(
        path.join(agentsDir, 'spec-architect.md'),
        '---\nname: spec-architect\nmodel: pro\n# pinnedSlug: gemini-4-neon-high\n# targetEffort: high\nsubagent: true\n---\n# Instructions'
      );

      // When called without explicit resolvedWorkers, applyPinnedModelsToAgents preserves baseline
      applyPinnedModelsToAgents({
        repoRoot: tempRepo,
        stateDir: tempState,
        dryRun: false,
      });

      const updatedSpec = fs.readFileSync(path.join(agentsDir, 'spec-architect.md'), 'utf8');
      assert.equal(updatedSpec.includes('# pinnedSlug: gemini-4-neon-high'), true);
      assert.equal(updatedSpec.includes('# activeSlug: claude-opus-5-5-high'), true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});

describe('Visual Verification Proof Publisher · mise publish-proof', () => {
  function createMockPngBuffer(width = 1440, height = 900, tag = 'mock') {
    const buf = Buffer.alloc(32);
    buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    buf.writeUInt32BE(13, 8);
    buf.write('IHDR', 12, 4, 'ascii');
    buf.writeUInt32BE(width, 16);
    buf.writeUInt32BE(height, 20);
    buf.write(tag, 24, 'utf8');
    return buf;
  }

  it('collects and sorts proof images, filtering out non-image files and rejecting invalid paths', () => {
    assert.throws(() => collectProofImages(null), /Missing or invalid dirPath/);
    assert.throws(() => collectProofImages('C:/nonexistent/directory/path/12345'), /Directory does not exist/);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-proof-test-'));
    try {
      fs.writeFileSync(path.join(tempDir, '02-middle.png'), 'fake-png-2');
      fs.writeFileSync(path.join(tempDir, '01-first.jpg'), 'fake-jpg-1');
      fs.writeFileSync(path.join(tempDir, '03-last.webp'), 'fake-webp-3');
      fs.writeFileSync(path.join(tempDir, 'ignore.txt'), 'text file');
      fs.writeFileSync(path.join(tempDir, 'notes.md'), '# notes');

      const images = collectProofImages(tempDir);
      assert.equal(images.length, 3);
      assert.equal(images[0].name, '01-first.jpg');
      assert.equal(images[1].name, '02-middle.png');
      assert.equal(images[2].name, '03-last.webp');
      assert.equal(images[0].sizeBytes, 10);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('formats proof markdown with table, cross-references, and visual gallery', () => {
    const md = formatProofMarkdown({
      ticketId: 'AGE-7',
      repoSlug: 'imaerafukien/expense-tracker',
      branch: 'verification-assets',
      prNumber: 18,
      issueNumber: 12,
      summary: 'Automated ROI and Multi-Broker allocations verified live.',
      images: [
        {
          name: '01-portfolio-baseline.png',
          remotePath: 'proofs/AGE-7/01-portfolio-baseline.png',
        },
        {
          name: '03-multi-broker-autosplit.png',
          remotePath: 'proofs/AGE-7/03-multi-broker-autosplit.png',
        },
      ],
    });

    assert.equal(md.includes('## 📸 Live Verification Proof (AGE-7)'), true);
    assert.equal(md.includes('**Pull Request**: [#18](https://github.com/imaerafukien/expense-tracker/pull/18)'), true);
    assert.equal(md.includes('**Issue**: [#12](https://github.com/imaerafukien/expense-tracker/issues/12)'), true);
    assert.equal(md.includes('Automated ROI and Multi-Broker allocations verified live.'), true);
    assert.equal(md.includes('| # | Verification Step | Direct Image Link |'), true);
    assert.equal(md.includes('[🖼️ View 01-portfolio-baseline.png](https://github.com/imaerafukien/expense-tracker/blob/verification-assets/proofs/AGE-7/01-portfolio-baseline.png)'), true);
    assert.equal(md.includes('### Visual Gallery'), true);
    assert.equal(md.includes('### 1. Portfolio Baseline'), true);
    assert.equal(md.includes('### 2. Multi Broker Autosplit'), true);
    assert.equal(md.includes('<img src="https://github.com/imaerafukien/expense-tracker/blob/verification-assets/proofs/AGE-7/03-multi-broker-autosplit.png?raw=true" alt="Multi Broker Autosplit" width="720" />'), true);
  });

  it('handles publishVerificationProof dry-run without executing commands', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-dry-proof-'));
    try {
      fs.writeFileSync(path.join(tempDir, '01-screenshot.png'), createMockPngBuffer(1440, 900, 'shot1'));

      const result = publishVerificationProof({
        repoSlug: 'owner/test-repo',
        ticketId: 'AGE-99',
        imagesDir: tempDir,
        prNumber: 5,
        issueNumber: 3,
        summary: 'Dry run check',
        dryRun: true,
      });

      assert.equal(result.dryRun, true);
      assert.equal(result.uploadedCount, 1);
      assert.equal(result.branch, 'verification-assets');
      assert.equal(result.prCommented, false);
      assert.equal(result.issueCommented, false);
      assert.equal(result.imageUrls[0], 'https://github.com/owner/test-repo/blob/verification-assets/proofs/AGE-99/01-screenshot.png');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('publishes verification proof with mocked execFn on a new orphan branch', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-exec-proof-'));
    try {
      fs.writeFileSync(path.join(tempDir, '01-baseline.png'), createMockPngBuffer(1440, 900, 'base'));
      fs.writeFileSync(path.join(tempDir, '02-modal.png'), createMockPngBuffer(1440, 900, 'modal'));

      const executedCommands = [];
      const mockExecFn = (cmd) => {
        executedCommands.push(cmd);
        if (cmd.includes('git/blobs')) {
          return JSON.stringify({ sha: 'blob_sha_123' });
        }
        if (cmd.includes('git/ref/heads/verification-assets')) {
          // Branch does not exist yet (throws error like gh 404)
          throw new Error('HTTP 404: Not Found');
        }
        if (cmd.includes('git/trees')) {
          return JSON.stringify({ sha: 'tree_sha_456' });
        }
        if (cmd.includes('git/commits')) {
          return JSON.stringify({ sha: 'commit_sha_789' });
        }
        if (cmd.includes('git/refs')) {
          return JSON.stringify({ ref: 'refs/heads/verification-assets', object: { sha: 'commit_sha_789' } });
        }
        if (cmd.includes('gh pr comment')) {
          return 'pr comment posted';
        }
        if (cmd.includes('gh issue comment')) {
          return 'issue comment posted';
        }
        return '{}';
      };

      const result = publishVerificationProof({
        repoSlug: 'imaerafukien/expense-tracker',
        ticketId: 'AGE-7',
        imagesDir: tempDir,
        prNumber: 18,
        issueNumber: 12,
        summary: 'Live proof for AGE-7',
        dryRun: false,
        execFn: mockExecFn,
      });

      assert.equal(result.uploadedCount, 2);
      assert.equal(result.dryRun, false);
      assert.equal(result.prCommented, true);
      assert.equal(result.issueCommented, true);

      // Verify commands executed
      const blobCommands = executedCommands.filter((c) => c.includes('git/blobs'));
      assert.equal(blobCommands.length, 2);
      const treeCommand = executedCommands.find((c) => c.includes('git/trees'));
      assert.equal(Boolean(treeCommand), true);
      const commitCommand = executedCommands.find((c) => c.includes('git/commits'));
      assert.equal(Boolean(commitCommand), true);
      const refCommand = executedCommands.find((c) => c.includes('git/refs --method POST'));
      assert.equal(Boolean(refCommand), true);
      const prCommand = executedCommands.find((c) => c.includes('gh pr comment 18'));
      assert.equal(Boolean(prCommand), true);
      const issueCommand = executedCommands.find((c) => c.includes('gh issue comment 12'));
      assert.equal(Boolean(issueCommand), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('publishes verification proof with mocked execFn on an existing branch (PATCH ref)', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-exec-patch-'));
    try {
      fs.writeFileSync(path.join(tempDir, '01-step.png'), createMockPngBuffer(1440, 900, 'step'));

      const executedCommands = [];
      const mockExecFn = (cmd) => {
        executedCommands.push(cmd);
        if (cmd.includes('git/blobs')) {
          return JSON.stringify({ sha: 'blob_sha_patch' });
        }
        if (cmd.includes('git/ref/heads/verification-assets')) {
          return JSON.stringify({
            ref: 'refs/heads/verification-assets',
            object: { sha: 'existing_parent_sha' },
          });
        }
        if (cmd.includes('git/commits/existing_parent_sha')) {
          return JSON.stringify({
            sha: 'existing_parent_sha',
            tree: { sha: 'existing_tree_sha' },
          });
        }
        if (cmd.includes('git/trees')) {
          return JSON.stringify({ sha: 'tree_sha_patch' });
        }
        if (cmd.includes('git/commits')) {
          return JSON.stringify({ sha: 'commit_sha_patch' });
        }
        if (cmd.includes('refs/heads/verification-assets --method PATCH')) {
          return JSON.stringify({ ok: true });
        }
        return '{}';
      };

      const result = publishVerificationProof({
        repoSlug: 'imaerafukien/expense-tracker',
        ticketId: 'AGE-8',
        imagesDir: tempDir,
        dryRun: false,
        execFn: mockExecFn,
      });

      assert.equal(result.uploadedCount, 1);
      assert.equal(result.prCommented, false);
      assert.equal(result.issueCommented, false);

      const patchCommand = executedCommands.find((c) =>
        c.includes('git/refs/heads/verification-assets --method PATCH')
      );
      assert.equal(Boolean(patchCommand), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces No Duplicate Screenshots Invariant (duplicate SHA-256 rejection)', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-dup-test-'));
    try {
      const buffer = createMockPngBuffer(1440, 900, 'identical-content');
      fs.writeFileSync(path.join(tempDir, '01-portfolio-baseline.png'), buffer);
      fs.writeFileSync(path.join(tempDir, '02-category-inline-edit.png'), buffer);

      const images = collectProofImages(tempDir);
      assert.throws(
        () => validateProofImages(images),
        /Duplicate screenshot detected: 01-portfolio-baseline\.png and 02-category-inline-edit\.png are byte-for-byte identical/
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces Minimum Viewport Dimensions and Desktop-First Primary Invariant', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-dims-test-'));
    try {
      // 1. Broken crop (e.g. 500x300 height < 480)
      fs.writeFileSync(path.join(tempDir, '01-broken-crop.png'), createMockPngBuffer(500, 300, 'crop'));
      const images1 = collectProofImages(tempDir);
      assert.throws(
        () => validateProofImages(images1),
        /invalid viewport dimensions \(500x300\)\. Minimum allowed dimensions are 320x480/
      );
      fs.unlinkSync(path.join(tempDir, '01-broken-crop.png'));

      // 2. Non-mobile named screenshot at cramped mobile width (412x732)
      fs.writeFileSync(path.join(tempDir, '01-feature-page.png'), createMockPngBuffer(412, 732, 'cramped'));
      const images2 = collectProofImages(tempDir);
      assert.throws(
        () => validateProofImages(images2),
        /captured at cramped viewport \(412x732\)\. Primary feature proof screenshots must be desktop-first/
      );
      fs.unlinkSync(path.join(tempDir, '01-feature-page.png'));

      // 3. Desktop primary (1440x900) + mobile/tablet-named screenshots (390x844, 768x1024) pass
      fs.writeFileSync(path.join(tempDir, '01-portfolio-baseline.png'), createMockPngBuffer(1440, 900, 'desk1'));
      fs.writeFileSync(path.join(tempDir, '06-investments-mobile-viewport.png'), createMockPngBuffer(390, 844, 'mob1'));
      fs.writeFileSync(path.join(tempDir, '08-tablet-viewport.png'), createMockPngBuffer(768, 1024, 'tab1'));
      const images3 = collectProofImages(tempDir);
      const validated = validateProofImages(images3);
      assert.equal(validated.length, 3);
      assert.equal(validated[0].width, 1440);
      assert.equal(validated[1].width, 390);
      assert.equal(validated[2].width, 768);
      fs.unlinkSync(path.join(tempDir, '01-portfolio-baseline.png'));
      fs.unlinkSync(path.join(tempDir, '06-investments-mobile-viewport.png'));
      fs.unlinkSync(path.join(tempDir, '08-tablet-viewport.png'));

      // 4. allowMobileOnly allows mobile screenshots even if not mobile-named
      fs.writeFileSync(path.join(tempDir, '01-screen-a.png'), createMockPngBuffer(390, 844, 'mobA'));
      fs.writeFileSync(path.join(tempDir, '02-screen-b.png'), createMockPngBuffer(390, 844, 'mobB'));
      const images4 = collectProofImages(tempDir);
      const valMobileOnly = validateProofImages(images4, { allowMobileOnly: true });
      assert.equal(valMobileOnly.length, 2);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('supports comment upsert: updates existing proof comment via PATCH or creates new', () => {
    const executedCommands = [];
    const mockRun = (cmd) => {
      executedCommands.push(cmd);
      if (cmd.includes('issues/12/comments') && !cmd.includes('PATCH')) {
        // Return existing comments array with matching proof comment
        return JSON.stringify([
          { id: 1001, body: 'Some general comment' },
          { id: 6835306750, body: '## 📸 Live Verification Proof (AGE-7)\n\nPrevious proof text...' },
        ]);
      }
      if (cmd.includes('issues/18/comments') && !cmd.includes('PATCH')) {
        // Return comments without matching proof comment
        return JSON.stringify([
          { id: 2001, body: 'Linear linkback' },
        ]);
      }
      if (cmd.includes('--method PATCH')) {
        return JSON.stringify({ id: 6835306750, updated: true });
      }
      if (cmd.includes('gh pr comment')) {
        return 'pr comment created';
      }
      return '{}';
    };

    // Case A: Upsert on existing comment (Issue 12)
    const resIssue = postOrUpdateComment({
      repoSlug: 'imaerafukien/expense-tracker',
      number: 12,
      ticketId: 'AGE-7',
      markdown: '## 📸 Live Verification Proof (AGE-7)\n\nUpdated proof...',
      isPr: false,
      run: mockRun,
    });
    assert.equal(resIssue.commented, true);
    assert.equal(resIssue.updated, true);
    assert.equal(resIssue.commentId, 6835306750);
    const patchCmd = executedCommands.find((c) =>
      c.includes('issues/comments/6835306750 --method PATCH')
    );
    assert.equal(Boolean(patchCmd), true);

    // Case B: Create new comment (PR 18)
    const resPr = postOrUpdateComment({
      repoSlug: 'imaerafukien/expense-tracker',
      number: 18,
      ticketId: 'AGE-7',
      markdown: '## 📸 Live Verification Proof (AGE-7)\n\nNew proof...',
      isPr: true,
      run: mockRun,
    });
    assert.equal(resPr.commented, true);
    assert.equal(resPr.updated, false);
    const prCmd = executedCommands.find((c) => c.includes('gh pr comment 18'));
    assert.equal(Boolean(prCmd), true);
  });

  it('parses publish-proof CLI subcommand and options', () => {
    const args = [
      'publish-proof',
      '--domain',
      'EXP',
      '--ticket',
      'AGE-7',
      '--images-dir',
      'C:/proofs/age-7',
      '--pr',
      '18',
      '--issue-number',
      '12',
      '--summary',
      'Verified Multi-Broker Lot Entry & 1-Tap Auto-Split Shares',
      '--dry-run',
    ];
    const parsed = parseArgs(args);
    assert.equal(parsed.command, 'publish-proof');
    assert.equal(parsed.values.domain, 'EXP');
    assert.equal(parsed.values.ticket, 'AGE-7');
    assert.equal(parsed.values['images-dir'], 'C:/proofs/age-7');
    assert.equal(parsed.values.pr, '18');
    assert.equal(parsed.values['issue-number'], '12');
    assert.equal(
      parsed.values.summary,
      'Verified Multi-Broker Lot Entry & 1-Tap Auto-Split Shares'
    );
    assert.equal(parsed.flags['dry-run'], true);
  });
});

describe('Deterministic Code-Line Counter (countFileLinesAndDocstrings)', () => {
  it('accurately separates code, comments, docstrings, and blank lines', () => {
    const sample = [
      '/**',
      ' * @purpose Sample module for line count testing',
      ' */',
      '',
      '// A single-line comment',
      'const a = 1;',
      '/* A multi-line block comment',
      '   spanning two lines */',
      'const b = 2;',
      '',
    ].join('\n');

    const metrics = countFileLinesAndDocstrings(sample, { filePath: 'test.js' });
    assert.equal(metrics.totalLines, 10);
    assert.equal(metrics.codeLines, 2);
    assert.equal(metrics.commentAndDocLines, 6);
    assert.equal(metrics.blankLines, 2);
    assert.equal(metrics.docstringCount, 1);
    assert.equal(metrics.hasModuleDocstring, true);
    assert.equal(metrics.exceedsSoftCap, false);
  });

  it('proves docstrings and comments do NOT count toward the 500-line soft cap', () => {
    // 300 code lines + 250 docstring/comment lines + 50 blank lines = 600 total lines
    const lines = [];
    lines.push('/**');
    lines.push(' * @purpose Module with extensive documentation');
    for (let i = 0; i < 246; i++) {
      lines.push(` * Documentation line ${i}`);
    }
    lines.push(' */');
    lines.push('// single comment');

    for (let i = 0; i < 50; i++) {
      lines.push('');
    }

    for (let i = 0; i < 300; i++) {
      lines.push(`const x_${i} = ${i};`);
    }

    const content = lines.join('\n');
    const metrics = countFileLinesAndDocstrings(content);
    assert.equal(metrics.totalLines, 600);
    assert.equal(metrics.codeLines, 300);
    assert.equal(metrics.commentAndDocLines, 250);
    assert.equal(metrics.blankLines, 50);
    assert.equal(metrics.exceedsSoftCap, false);
  });

  it('retires default numeric softCodeLineCap while supporting opt-in softCodeLineCap parameter', () => {
    const lines = [];
    for (let i = 0; i < 20; i++) {
      lines.push(`// Comment line ${i}`);
    }
    for (let i = 0; i < 520; i++) {
      lines.push(`const val_${i} = ${i};`);
    }

    const content = lines.join('\n');
    const defaultMetrics = countFileLinesAndDocstrings(content);
    assert.equal(defaultMetrics.codeLines, 520);
    assert.equal(defaultMetrics.commentAndDocLines, 20);
    assert.equal(defaultMetrics.exceedsSoftCap, false);

    const optInMetrics = countFileLinesAndDocstrings(content, { softCodeLineCap: 500 });
    assert.equal(optInMetrics.exceedsSoftCap, true);
  });

  it('detects module docstrings and exported symbol docstring gaps', () => {
    const content = [
      '/**',
      ' * @purpose Module header purpose',
      ' */',
      '',
      '/**',
      ' * @purpose Documented exported function',
      ' */',
      'export function documentedFn() {',
      '  return 42;',
      '}',
      '',
      'export function undocumentedFn() {',
      '  return 0;',
      '}',
    ].join('\n');

    const metrics = countFileLinesAndDocstrings(content);
    assert.equal(metrics.hasModuleDocstring, true);
    assert.equal(metrics.docstringCount, 2);
    assert.equal(metrics.exportedSymbolCount, 2);
    assert.deepEqual(metrics.missingDocstrings, ['undocumentedFn']);
  });
});

describe('Project Maintainability Audit & Work Slicing', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-maint-test-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('audits project files and aggregates metrics', () => {
    // Healthy file
    fs.writeFileSync(
      path.join(tempDir, 'healthy.mjs'),
      [
        '/**',
        ' * @purpose Healthy file',
        ' */',
        'export function healthyFn() { return true; }',
      ].join('\n')
    );

    // Oversized file (>500 code lines)
    const bigLines = [
      '/**',
      ' * @purpose Big God file',
      ' */',
      'export function bigFn() {',
    ];
    for (let i = 0; i < 505; i++) {
      bigLines.push(`  const a_${i} = ${i};`);
    }
    bigLines.push('  return 0;');
    bigLines.push('}');
    fs.writeFileSync(path.join(tempDir, 'oversized.mjs'), bigLines.join('\n'));

    // Undocumented file
    fs.writeFileSync(
      path.join(tempDir, 'undoc.mjs'),
      'export function undocumented() { return null; }'
    );

    const auditResult = auditProjectMaintainability(tempDir, { domainId: 'TEST' });
    assert.equal(auditResult.totalFiles, 3);
    assert.equal(auditResult.softCapViolations.length, 0);
    assert.equal(auditResult.docstringGaps.length >= 1, true);
    const undocGap = auditResult.docstringGaps.find((g) => g.filePath === 'undoc.mjs');
    assert.ok(undocGap);
    assert.equal(undocGap.missingModuleDoc, true);
    assert.deepEqual(undocGap.missingDocstrings, ['undocumented']);
  });

  it('enforces digestible work slicing rule (ticketization by blast radius)', () => {
    const mockAuditResult = {
      projectPath: '/projects/expense-tracker',
      domainId: 'EXP',
      scannedAt: new Date().toISOString(),
      totalFiles: 10,
      totalCodeLines: 4000,
      totalCommentAndDocLines: 500,
      totalBlankLines: 300,
      softCapViolations: [
        {
          filePath: 'src/pages/DebtTrackerPage.tsx',
          codeLines: 1615,
          totalLines: 1800,
          overage: 1115,
          commentRatioPercent: 10.2,
        },
        {
          filePath: 'src/pages/SettingsPage.tsx',
          codeLines: 1312,
          totalLines: 1450,
          overage: 812,
          commentRatioPercent: 9.5,
        },
      ],
      docstringGaps: [
        {
          filePath: 'src/services/debt.ts',
          missingModuleDoc: true,
          missingDocstrings: ['calculateRemaining'],
          documentedSymbols: 0,
          totalSymbols: 1,
          coveragePercent: 0,
        },
        {
          filePath: 'src/services/settings.ts',
          missingModuleDoc: true,
          missingDocstrings: ['getPreferences'],
          documentedSymbols: 0,
          totalSymbols: 1,
          coveragePercent: 0,
        },
        {
          filePath: 'src/services/budget.ts',
          missingModuleDoc: true,
          missingDocstrings: ['getMonthlyBudget'],
          documentedSymbols: 0,
          totalSymbols: 1,
          coveragePercent: 0,
        },
      ],
      summary: {
        docstringCoveragePercent: 40.0,
        softCapViolationCount: 2,
        healthyFilesCount: 5,
      },
    };

    const roadmap = sliceMaintainabilityTickets(mockAuditResult, { projectName: 'Expense Tracker' });
    assert.equal(roadmap.batchTickets.length, 1);
    assert.equal(roadmap.batchTickets[0].mode, 'enrich-docs');
    assert.equal(roadmap.batchTickets[0].blastRadius, 'batch-behavior-preserving');
    assert.equal(roadmap.batchTickets[0].targetFiles.length, 3);

    assert.equal(roadmap.isolatedTickets.length, 2);
    assert.equal(roadmap.isolatedTickets[0].mode, 'decompose');
    assert.equal(roadmap.isolatedTickets[0].blastRadius, 'isolated-structural-refactor');
    assert.equal(roadmap.isolatedTickets[0].targetFiles[0], 'src/pages/DebtTrackerPage.tsx');
    assert.equal(roadmap.isolatedTickets[1].targetFiles[0], 'src/pages/SettingsPage.tsx');

    assert.equal(roadmap.allTickets.length, 3);

    const report = formatMaintainabilityReport(mockAuditResult, roadmap);
    assert.equal(report.includes('DebtTrackerPage.tsx'), true);
    assert.equal(report.includes('SettingsPage.tsx'), true);
    assert.equal(report.includes('batch-behavior-preserving'), true);
  });
});

describe('Worker Registry & Model Fallback Chain for Maintainer', () => {
  it('registers maintainer worker and exports pool aliases', () => {
    assert.ok(WORKER_REGISTRY.maintainer);
    assert.equal(WORKER_REGISTRY.maintainer.id, 'maintainer');
    assert.equal(WORKER_REGISTRY.maintainer.pinnedSlug, 'claude-opus-5-5-medium');
    assert.equal(WORKER_REGISTRY.maintainer.rolePool, 'maintainer');
    assert.equal(WORKER_REGISTRY.maintainer.targetEffort, 'medium');

    assert.equal(WORKER_POOL, WORKER_REGISTRY);
    assert.equal(ROLE_MODEL_POOLS, DEFAULT_ROLE_POOLS);
    assert.deepEqual(DEFAULT_ROLE_POOLS.maintainer, [
      'claude-opus-5-5',
      'gemini-4-neon',
      'gemini-4-hydrogen',
    ]);
    assert.deepEqual(WORKER_REGISTRY.maintainer.modelEfforts, {
      'gemini-4-neon': 'high',
      'gemini-4-hydrogen': 'high',
    });
    assert.ok(MAINTAINABILITY_RULES);
    assert.equal(MAINTAINABILITY_RULES.softCodeLineCap, null);
    assert.equal(MAINTAINABILITY_RULES.designPhilosophy, 'deep-modules-and-seams');
    assert.equal(MAINTAINABILITY_RULES.vocabularySkill, 'codebase-design');
    assert.equal(MAINTAINABILITY_RULES.architectureReviewSkill, 'improve-codebase-architecture');
    assert.deepEqual(MAINTAINABILITY_RULES.tieredDocstrings.mandatory, ['@purpose']);
  });

  it('evaluates fallback chain resolution for maintainer role pool', () => {
    const availableSlugs = [
      'claude-opus-5-5-high',
      'claude-opus-5-5-medium',
      'claude-opus-5-5-low',
      'gemini-4-neon-xhigh',
      'gemini-4-neon-high',
      'gemini-4-neon-medium',
      'gemini-4-neon-low',
      'gemini-4-hydrogen-xhigh',
      'gemini-4-hydrogen-high',
      'gemini-4-hydrogen-medium',
    ];

    // 1. Healthy: resolves claude-opus-5-5-medium
    const resHealthy = resolveModelWithFallback({
      workerId: 'maintainer',
      rolePool: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
    });
    assert.equal(resHealthy.resolvedBaseSlug, 'claude-opus-5-5');
    assert.equal(resHealthy.resolvedSlug, 'claude-opus-5-5-medium');
    assert.equal(resHealthy.activeFallback, false);

    // 2. claude-opus-5-5 in cooldown: resolves gemini-4-neon-high via per-model modelEfforts
    const now = Date.now();
    const cooldownClaude = {
      'claude-opus-5-5': {
        throttledAt: new Date(now).toISOString(),
        retryAfter: new Date(now + 3600000).toISOString(),
        reason: 'Rate limited',
      },
    };
    const resNeon = resolveModelWithFallback({
      workerId: 'maintainer',
      rolePool: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
      cooldownLedger: cooldownClaude,
      now,
    });
    assert.equal(resNeon.resolvedBaseSlug, 'gemini-4-neon');
    assert.equal(resNeon.resolvedSlug, 'gemini-4-neon-high');
    assert.equal(resNeon.activeFallback, true);

    // 3. Both claude-opus-5-5 and gemini-4-neon in cooldown: resolves gemini-4-hydrogen-high
    const cooldownBoth = {
      ...cooldownClaude,
      'gemini-4-neon': {
        throttledAt: new Date(now).toISOString(),
        retryAfter: new Date(now + 3600000).toISOString(),
        reason: 'Rate limited',
      },
    };
    const resHydrogen = resolveModelWithFallback({
      workerId: 'maintainer',
      rolePool: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
      cooldownLedger: cooldownBoth,
      now,
    });
    assert.equal(resHydrogen.resolvedBaseSlug, 'gemini-4-hydrogen');
    assert.equal(resHydrogen.resolvedSlug, 'gemini-4-hydrogen-high');
    assert.equal(resHydrogen.activeFallback, true);
  });
});

describe('CLI Execution & Pipeline State Transitions for Maintainability', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-cli-maint-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('executes mise maintain CLI with JSON and dry-run output', async () => {
    const exitCode = await runCli(['maintain', '--project', 'OS', '--mode', 'audit', '--json', '--dry-run']);
    assert.equal(exitCode, 0);
  });

  it('routes SOFT_CAP_JUSTIFICATION_REQUIRED status in pipeline', () => {
    const stateDir = path.join(tempDir, '.state');
    const ticketId = 'AGE-20';

    const updated = advancePipelineStage({
      stateDir,
      ticketId,
      stageId: 'STAGE_4_REVIEW',
      status: 'SOFT_CAP_JUSTIFICATION_REQUIRED',
      agentId: 'outcome-reviewer',
      summary: 'File DebtTrackerPage.tsx exceeds 500 code lines',
      bouncedReason: 'DebtTrackerPage.tsx has 1615 executable code lines',
    });

    assert.equal(updated.awaitingExecutiveDecision, true);
    assert.equal(updated.executiveGate, 'GATE_2_TRADEOFF_SELECTION');
    assert.equal(updated.nextStage, 'STAGE_3_IMPLEMENTATION');

    // Also verify BOUNCED_TO_IMPLEMENTER resets gate and returns to STAGE_3_IMPLEMENTATION
    const bounced = advancePipelineStage({
      stateDir,
      ticketId,
      stageId: 'STAGE_4_REVIEW',
      status: 'BOUNCED_TO_IMPLEMENTER',
      agentId: 'outcome-reviewer',
      summary: 'Missing @purpose docstrings',
    });

    assert.equal(bounced.currentStage, 'STAGE_3_IMPLEMENTATION');
    assert.equal(bounced.awaitingExecutiveDecision, false);
    assert.equal(bounced.executiveGate, null);
  });
});

describe('Foundational Job Primitive, mise dispatch Engine & Verdict Telemetry', () => {
  let tempDir;
  let stateDir;
  let appDataDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-job-test-'));
    stateDir = path.join(tempDir, '.state');
    appDataDir = path.join(tempDir, 'antigravity');
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(appDataDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('mines conversation transcript telemetry for missing and populated logs', () => {
    // 1. Missing transcript returns safe zero counts
    const emptyResult = mineConversationTranscript('non-existent-convo', { appDataDir });
    assert.deepEqual(emptyResult, {
      toolCallCount: 0,
      toolBreakdown: {},
      errorCount: 0,
      stepErrors: [],
    });

    // 2. Populated transcript with tool calls and errors
    const convoId = 'test-convo-telemetry';
    const logsDir = path.join(appDataDir, 'brain', convoId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const transcriptLines = [
      JSON.stringify({
        step_index: 0,
        type: 'MODEL_RESPONSE',
        tool_calls: [{ name: 'run_command' }, { name: 'read_file' }],
      }),
      JSON.stringify({
        step_index: 1,
        type: 'TOOL_RESULT',
        tool_name: 'run_command',
        status: 'ERROR',
        error: 'Command failed with exit code 1',
      }),
      JSON.stringify({
        step_index: 2,
        name: 'write_file',
        status: 'DONE',
      }),
    ];
    fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), transcriptLines.join('\n'), 'utf8');

    const telemetry = mineConversationTranscript(convoId, { appDataDir });
    assert.equal(telemetry.toolCallCount, 3);
    assert.equal(telemetry.toolBreakdown.run_command, 1);
    assert.equal(telemetry.toolBreakdown.read_file, 1);
    assert.equal(telemetry.toolBreakdown.write_file, 1);
    assert.equal(telemetry.errorCount, 1);
    assert.equal(telemetry.stepErrors.length, 1);
    assert.equal(telemetry.stepErrors[0].stepIndex, 1);
    assert.equal(telemetry.stepErrors[0].toolName, 'run_command');
    assert.match(telemetry.stepErrors[0].snippet, /Command failed with exit code 1/);
  });

  it('dispatches worker job happy path with model resolution and telemetry', () => {
    const convoId = 'test-convo-123';
    const logsDir = path.join(appDataDir, 'brain', convoId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    fs.writeFileSync(
      path.join(logsDir, 'transcript.jsonl'),
      JSON.stringify({
        step_index: 0,
        type: 'MODEL_RESPONSE',
        tool_calls: [{ name: 'read_file' }, { name: 'run_command' }],
      }),
      'utf8'
    );

    let capturedArgs = [];
    let capturedOpts = null;
    const mockSpawnFn = (cmd, args, opts) => {
      capturedArgs = args;
      capturedOpts = opts;
      return {
        status: 0,
        stdout: JSON.stringify({
          conversation_id: convoId,
          status: 'SUCCESS',
          duration_seconds: 4.2,
          usage: {
            input_tokens: 1500,
            output_tokens: 250,
            total_tokens: 1750,
          },
          response: 'Audit completed successfully',
        }),
      };
    };

    const job = dispatchWorkerJob({
      workerId: 'maintainer',
      prompt: 'Hygiene audit',
      ticketId: 'AGE-27',
      domainId: 'OS',
      stateDir,
      appDataDir,
      spawnFn: mockSpawnFn,
    });

    assert.equal(job.status, 'COMPLETED');
    assert.equal(job.executedSlug, 'claude-opus-5-5-medium');
    assert.equal(job.wallTimeMs, 4200);
    assert.equal(job.tokens.total_tokens, 1750);
    assert.equal(job.toolCallCount, 2);
    assert.equal(capturedArgs.includes('--dangerously-skip-permissions'), true);
    assert.ok(
      capturedOpts && capturedOpts.timeout >= 7200000,
      `Expected default dispatch timeout >= 7200000ms, got ${capturedOpts?.timeout}`
    );

    // Verify manifest exists on disk
    const manifestPath = path.join(stateDir, 'jobs', `${job.jobId}.json`);
    assert.equal(fs.existsSync(manifestPath), true);
    const diskManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(diskManifest.jobId, job.jobId);
    assert.equal(diskManifest.status, 'COMPLETED');

    // Verify ledger contains summary
    const ledgerPath = path.join(stateDir, 'jobs-ledger.json');
    assert.equal(fs.existsSync(ledgerPath), true);
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    const entry = ledger.jobs.find((j) => j.jobId === job.jobId);
    assert.ok(entry);
    assert.equal(entry.status, 'COMPLETED');
    assert.equal(entry.executedSlug, 'claude-opus-5-5-medium');
  });

  it('dispatches worker job with automatic quota fallback loop and cooldown recording', () => {
    let callCount = 0;
    const attemptedModels = [];

    const mockSpawnFn = (cmd, args) => {
      callCount++;
      const modelIdx = args.indexOf('--model');
      const model = modelIdx >= 0 ? args[modelIdx] : 'unknown';
      attemptedModels.push(model);

      if (callCount === 1) {
        return {
          status: 1,
          stderr: 'RESOURCE_EXHAUSTED: Quota exceeded for 3p-5h window, resets in 2h',
        };
      }

      return {
        status: 0,
        stdout: JSON.stringify({
          conversation_id: 'fallback-convo-456',
          status: 'SUCCESS',
          duration_seconds: 2.5,
          usage: { input_tokens: 800, output_tokens: 150, total_tokens: 950 },
        }),
      };
    };

    const job = dispatchWorkerJob({
      workerId: 'maintainer',
      prompt: 'Refactor primitive',
      ticketId: 'AGE-27',
      stateDir,
      appDataDir,
      spawnFn: mockSpawnFn,
    });

    assert.equal(job.status, 'COMPLETED');
    assert.equal(job.fallbackTriggered, true);
    assert.deepEqual(job.fallbackChainTried, [
      'claude-opus-5-5-medium',
      'gemini-4-neon-high',
    ]);
    assert.equal(job.executedSlug, 'gemini-4-neon-high');

    // Verify cooldown is recorded in models.json
    const modelsPath = path.join(stateDir, 'models.json');
    assert.equal(fs.existsSync(modelsPath), true);
    const modelsConfig = JSON.parse(fs.readFileSync(modelsPath, 'utf8'));
    assert.ok(modelsConfig.cooldownLedger?.['claude-opus-5-5']);
    assert.ok(modelsConfig.cooldownLedger['claude-opus-5-5'].retryAfter);

    // Verify automatic self-healing report emitted
    const reportsDir = path.join(stateDir, 'reports', 'maintainer');
    assert.equal(fs.existsSync(reportsDir), true);
    const reportFiles = fs.readdirSync(reportsDir);
    assert.equal(reportFiles.length >= 1, true);
  });

  it('records job verdict and triggers self-healing friction hook on BOUNCED / non-passing verdicts', () => {
    // Seed a completed job
    const jobId = 'job-seed-verdict-1';
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobsDir, `${jobId}.json`),
      JSON.stringify({
        jobId,
        status: 'COMPLETED',
        workerId: 'flash-implementer',
        ticketId: 'AGE-27',
        domainId: 'OS',
        executedSlug: 'gemini-4-hydrogen-xhigh',
        wallTimeMs: 1200,
        startedAt: new Date().toISOString(),
      }),
      'utf8'
    );

    // 1. BOUNCED verdict triggers self-healing report
    const bounced = recordJobVerdict({
      stateDir,
      jobId,
      verdict: 'BOUNCED',
      notes: 'Missing test assertion',
      claims: ['code written'],
    });
    assert.equal(bounced.verdict, 'BOUNCED');
    assert.equal(bounced.notes, 'Missing test assertion');

    const manifestDisk = JSON.parse(fs.readFileSync(path.join(jobsDir, `${jobId}.json`), 'utf8'));
    assert.equal(manifestDisk.verdict, 'BOUNCED');

    const reportsDir = path.join(stateDir, 'reports', 'flash-implementer');
    assert.equal(fs.existsSync(reportsDir), true);
    const reportFiles = fs.readdirSync(reportsDir);
    assert.equal(reportFiles.length >= 1, true);
    const reportContent = JSON.parse(fs.readFileSync(path.join(reportsDir, reportFiles[0]), 'utf8'));
    assert.match(reportContent.summary, /BOUNCED/);

    // 2. PASS verdict updates without error
    const passed = recordJobVerdict({
      stateDir,
      jobId,
      verdict: 'PASS',
      notes: 'All tests pass',
    });
    assert.equal(passed.verdict, 'PASS');
  });

  it('emits observational reports with proposals: [] for fallback, failed job, and non-PASS verdict without creating rules/*.md on auto-promote', () => {
    const globalDir = path.join(tempDir, 'global-config');

    // 1. Quota fallback scenario
    let fallbackCall = 0;
    const fallbackJob = dispatchWorkerJob({
      workerId: 'maintainer',
      prompt: 'Fallback test',
      ticketId: 'AGE-99',
      repoRoot: tempDir,
      stateDir,
      appDataDir,
      spawnFn: () => {
        fallbackCall++;
        if (fallbackCall === 1) {
          return {
            status: 1,
            stderr: 'RESOURCE_EXHAUSTED: Quota exceeded for 3p-5h window, resets in 1h',
          };
        }
        return {
          status: 0,
          stdout: JSON.stringify({
            conversation_id: 'obs-fallback-convo',
            status: 'SUCCESS',
            duration_seconds: 1.0,
            usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 },
          }),
        };
      },
    });
    assert.equal(fallbackJob.status, 'COMPLETED');
    assert.equal(fallbackJob.fallbackTriggered, true);

    // 2. All-candidates-failed job execution
    const failedJob = dispatchWorkerJob({
      workerId: 'app-verifier',
      prompt: 'Failure test',
      ticketId: 'AGE-99',
      repoRoot: tempDir,
      stateDir,
      appDataDir,
      spawnFn: () => ({
        error: new Error('Fatal runtime crash'),
        stderr: 'Fatal runtime crash',
      }),
    });
    assert.equal(failedJob.status, 'FAILED');

    // 3. Non-PASS verdict
    const verdictJobId = 'job-obs-verdict-1';
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobsDir, `${verdictJobId}.json`),
      JSON.stringify({
        jobId: verdictJobId,
        status: 'COMPLETED',
        workerId: 'outcome-reviewer',
        ticketId: 'AGE-99',
        domainId: 'OS',
        executedSlug: 'claude-opus-5-5-medium',
        wallTimeMs: 500,
        startedAt: new Date().toISOString(),
      }),
      'utf8'
    );
    const failedVerdict = recordJobVerdict({
      stateDir,
      jobId: verdictJobId,
      verdict: 'FAIL',
      notes: 'Verification failed',
    });
    assert.equal(failedVerdict.verdict, 'FAIL');

    // Verify all emitted reports are observational (proposals: []) and include jobId in summary
    const ingested = ingestWorkerReports(stateDir);
    assert.equal(ingested.reports.length, 3);
    assert.equal(ingested.pendingProposals.length, 0);

    const byWorker = Object.fromEntries(ingested.reports.map((r) => [r.workerId, r]));
    assert.deepEqual(byWorker['maintainer'].proposals, []);
    assert.equal(byWorker['maintainer'].summary.includes(fallbackJob.jobId), true);
    assert.deepEqual(byWorker['app-verifier'].proposals, []);
    assert.equal(byWorker['app-verifier'].summary.includes(failedJob.jobId), true);
    assert.deepEqual(byWorker['outcome-reviewer'].proposals, []);
    assert.equal(byWorker['outcome-reviewer'].summary.includes(verdictJobId), true);

    // Running autoPromotePendingProposals afterwards promotes nothing and creates zero rules/*.md
    const autoRes = autoPromotePendingProposals({
      repoRoot: tempDir,
      stateDir,
      globalConfigDir: globalDir,
      dryRun: false,
      includeCode: true,
    });
    assert.equal(autoRes.promoted.length, 0);
    assert.equal(fs.existsSync(path.join(tempDir, 'rules')), false);
    assert.equal(fs.existsSync(path.join(globalDir, 'rules')), false);
  });

  it('aggregates listJobs and computeJobStats correctly', () => {
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });

    const seedJobs = [
      {
        jobId: 'job-1',
        status: 'COMPLETED',
        workerId: 'maintainer',
        ticketId: 'AGE-27',
        verdict: 'PASS',
        totalTokens: 1000,
        wallTimeMs: 2000,
        toolCallCount: 3,
        errorCount: 0,
        startedAt: '2026-11-15T01:00:00.000Z',
      },
      {
        jobId: 'job-2',
        status: 'COMPLETED',
        workerId: 'maintainer',
        ticketId: 'AGE-27',
        verdict: 'PASS',
        totalTokens: 2000,
        wallTimeMs: 4000,
        toolCallCount: 5,
        errorCount: 0,
        startedAt: '2026-11-15T01:05:00.000Z',
      },
      {
        jobId: 'job-3',
        status: 'FAILED',
        workerId: 'flash-scanner',
        ticketId: 'AGE-26',
        verdict: 'BOUNCED',
        totalTokens: 500,
        wallTimeMs: 1500,
        toolCallCount: 1,
        errorCount: 2,
        startedAt: '2026-11-15T01:10:00.000Z',
      },
    ];

    for (const j of seedJobs) {
      fs.writeFileSync(path.join(jobsDir, `${j.jobId}.json`), JSON.stringify(j, null, 2), 'utf8');
    }

    // Also write to ledger
    fs.writeFileSync(
      path.join(stateDir, 'jobs-ledger.json'),
      JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), jobs: seedJobs }, null, 2),
      'utf8'
    );

    const maintainerJobs = listJobs({ stateDir, workerId: 'maintainer', limit: 10 });
    assert.equal(maintainerJobs.length, 2);
    // Newest first
    assert.equal(maintainerJobs[0].jobId, 'job-2');

    const stats = computeJobStats({ stateDir });
    assert.equal(stats.totalJobs, 3);
    assert.equal(stats.statusBreakdown.COMPLETED, 2);
    assert.equal(stats.statusBreakdown.FAILED, 1);
    assert.equal(stats.verdictBreakdown.PASS, 2);
    assert.equal(stats.verdictBreakdown.BOUNCED, 1);
    assert.equal(stats.totalTokens, 3500);
    assert.equal(stats.totalToolCalls, 9);
    assert.equal(stats.totalErrors, 2);
    assert.equal(stats.avgWallTimeMs, 2500);
  });

  it('executes CLI subcommands mise dispatch and mise job', async () => {
    // 1. Dry run dispatch with explicit intent
    const dispatchCode = await runCli([
      'dispatch',
      '--worker', 'maintainer',
      '--intent', 'Anti-spaghetti codebase audit on pro/medium',
      '--prompt', 'Test run',
      '--dry-run',
      '--json',
      '--repo-root', tempDir,
    ]);
    assert.equal(dispatchCode, 0);

    // 2. Job list
    const listCode = await runCli(['job', '--list', '--json', '--repo-root', tempDir]);
    assert.equal(listCode, 0);

    // 3. Job stats
    const statsCode = await runCli(['job', '--stats', '--json', '--repo-root', tempDir]);
    assert.equal(statsCode, 0);

    // 4. Job verdict stamping
    const jobId = 'job-cli-verdict-test';
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobsDir, `${jobId}.json`),
      JSON.stringify({
        jobId,
        status: 'COMPLETED',
        workerId: 'maintainer',
        startedAt: new Date().toISOString(),
      }),
      'utf8'
    );

    const verdictCode = await runCli([
      'job',
      '--id', jobId,
      '--verdict', 'PASS',
      '--notes', 'All good',
      '--repo-root', tempDir,
    ]);
    assert.equal(verdictCode, 0);
  });

  it('bounds ledger.jobs at 500 entries in updateJobsLedger', () => {
    // Seed ledger with 505 entries
    const existingJobs = [];
    for (let i = 0; i < 505; i++) {
      existingJobs.push({
        jobId: `job-seed-${i}`,
        status: 'COMPLETED',
        workerId: 'maintainer',
        startedAt: new Date(Date.now() - i * 1000).toISOString(),
      });
    }
    fs.writeFileSync(
      path.join(stateDir, 'jobs-ledger.json'),
      JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), jobs: existingJobs }, null, 2),
      'utf8'
    );

    // Record a new verdict which invokes updateJobsLedger
    const testJobId = 'job-seed-0';
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobsDir, `${testJobId}.json`),
      JSON.stringify({
        jobId: testJobId,
        status: 'COMPLETED',
        workerId: 'maintainer',
        startedAt: new Date().toISOString(),
      }),
      'utf8'
    );

    recordJobVerdict({
      stateDir,
      jobId: testJobId,
      verdict: 'PASS',
      notes: 'Testing bounded cap',
    });

    const ledger = JSON.parse(fs.readFileSync(path.join(stateDir, 'jobs-ledger.json'), 'utf8'));
    assert.equal(ledger.jobs.length <= 500, true);
    assert.equal(ledger.jobs.length, 500);
  });

  it('handles pipeline stage advancement with --advance STAGE_5_VERIFICATION and --reviewer', async () => {
    const ticketId = 'AGE-TEST-PIPELINE';
    // Initialize pipeline manifest at STAGE_3_IMPLEMENTATION
    const ticketDir = path.join(stateDir, 'pipeline', ticketId);
    fs.mkdirSync(ticketDir, { recursive: true });
    fs.writeFileSync(
      path.join(ticketDir, 'manifest.json'),
      JSON.stringify({
        ticketId,
        domainId: 'OS',
        currentStage: 'STAGE_4_REVIEW',
        awaitingExecutiveDecision: false,
        stages: {
          STAGE_1_CONTEXT: { status: 'COMPLETED' },
          STAGE_2_SPEC: { status: 'COMPLETED' },
          STAGE_3_IMPLEMENTATION: { status: 'COMPLETED', agentId: 'flash-implementer' },
        },
        history: [],
      }),
      'utf8'
    );

    const exitCode = await runCli([
      'pipeline',
      '--ticket', ticketId,
      '--advance', 'STAGE_5_VERIFICATION',
      '--reviewer', 'outcome-reviewer',
      '--repo-root', tempDir,
    ]);
    assert.equal(exitCode, 0);

    const updated = JSON.parse(fs.readFileSync(path.join(ticketDir, 'manifest.json'), 'utf8'));
    assert.equal(updated.currentStage, 'STAGE_5_VERIFICATION');
    assert.equal(updated.stages.STAGE_4_REVIEW?.status, 'COMPLETED');
    assert.equal(updated.stages.STAGE_4_REVIEW?.agentId, 'outcome-reviewer');
  });

  it('proves all 16 registered workers declare preloadSkills and agent markdown frontmatter aligns', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const workerKeys = Object.keys(WORKER_REGISTRY);
    assert.equal(workerKeys.length, 16);

    for (const key of workerKeys) {
      const def = WORKER_REGISTRY[key];
      assert.ok(Array.isArray(def.preloadSkills), `Worker ${key} must declare preloadSkills array`);

      const agentPath = path.join(repoRoot, 'agents', `${key}.md`);
      assert.equal(fs.existsSync(agentPath), true, `agents/${key}.md must exist`);
      const content = fs.readFileSync(agentPath, 'utf8');

      assert.match(content, /^mainAgent:\s*true/m, `agents/${key}.md must have mainAgent: true`);
      assert.match(content, /^subagent:\s*true/m, `agents/${key}.md must have subagent: true`);
      assert.match(content, /^preloadSkills:/m, `agents/${key}.md must declare preloadSkills in frontmatter`);
    }
  });
});

describe('Pinned Agent Registry, Strict Pinning & Unpinned Subagent Enforcement', () => {
  it('enforces PINNED_AGENT_POLICY and defines/syncs custom pinned agents without unpinned leaks', async () => {
    assert.equal(PINNED_AGENT_POLICY.allowRuntimeAdHoc, false);
    assert.equal(PINNED_AGENT_POLICY.allowTierOverrideOnInvoke, false);
    assert.equal(PINNED_AGENT_POLICY.enforceStrictPin, true);

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-pinned-repo-'));
    const tempGlobal = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-pinned-global-'));
    const stateDir = path.join(tempRepo, '.state');

    try {
      const defResult = definePinnedAgent({
        id: 'hydrogen-xhigh-reviewer',
        slug: 'gemini-4-hydrogen-xhigh',
        role: 'Dedicated Hydrogen XHigh Outcome Reviewer',
        skills: ['outcome-review'],
        strictPin: true,
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir: tempGlobal,
        allowUnlisted: true,
      });

      assert.equal(defResult.defined, true);
      assert.equal(defResult.agent.modelTier, 'flash');
      assert.equal(defResult.agent.targetEffort, 'xhigh');
      assert.equal(defResult.agent.pinnedSlug, 'gemini-4-hydrogen-xhigh');
      assert.equal(fs.existsSync(path.join(tempRepo, 'agents', 'hydrogen-xhigh-reviewer.md')), true);
      assert.equal(fs.existsSync(path.join(tempGlobal, 'agents', 'hydrogen-xhigh-reviewer.md')), true);

      const merged = getMergedWorkerRegistry(stateDir);
      assert.ok(merged['hydrogen-xhigh-reviewer']);

      const resolved = resolveAllWorkerModels({
        stateDir,
        repoRoot: tempRepo,
        availableSlugs: [
          'gemini-4-hydrogen-xhigh',
          'gemini-4-hydrogen-high',
          'gemini-4-neon-high',
          'gemini-4-neon-medium',
          'gemini-4-neon-low',
          'claude-opus-5-5-high',
        ],
      });
      assert.equal(resolved.workers['hydrogen-xhigh-reviewer'].resolvedSlug, 'gemini-4-hydrogen-xhigh');
      assert.equal(resolved.workers['neon-medium-implementer'].resolvedSlug, 'gemini-4-neon-medium');
      assert.equal(resolved.workers['neon-high-researcher'].resolvedSlug, 'gemini-4-neon-high');
      assert.equal(resolved.workers['neon-low-implementer'].resolvedSlug, 'gemini-4-neon-low');
      assert.equal(resolved.workers['neon-low-researcher'].resolvedSlug, 'gemini-4-neon-low');
      assert.equal(resolved.workers['neon-high-implementer'].resolvedSlug, 'gemini-4-neon-high');

      // CLI list & pin compatibility
      const exitList = await runCli(['agents', 'list', '--repo-root', tempRepo, '--json']);
      assert.equal(exitList, 0);
      const listed = listPinnedAgents({ repoRoot: tempRepo, stateDir, globalConfigDir: tempGlobal });
      const customListed = listed.find((a) => a.id === 'hydrogen-xhigh-reviewer');
      assert.ok(customListed);
      assert.equal(customListed.hasAgentFile, true);
      assert.equal(customListed.syncedGlobal, true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempGlobal, { recursive: true, force: true });
    }
  });

  it('wires agents define --mcp into definePinnedAgent, writes YAML - name entries, and passes validateAgentRegistry', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-mcp-agent-repo-'));
    const tempGlobal = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-mcp-agent-global-'));
    const stateDir = path.join(tempRepo, '.state');
    const agentsDir = path.join(tempRepo, 'agents');

    const origLog = console.log;
    const captured = [];
    console.log = (...args) => captured.push(args.join(' '));

    try {
      // Seed minimal valid built-in agent files so validateAgentRegistry can audit the full registry
      fs.mkdirSync(agentsDir, { recursive: true });
      for (const id of Object.keys(WORKER_REGISTRY)) {
        const def = WORKER_REGISTRY[id];
        const toolsBlock = id === 'sous' ? '  - run_command\n  - invoke_subagent' : '  - run_command';
        fs.writeFileSync(
          path.join(agentsDir, `${id}.md`),
          `---\nname: ${id}\nmainAgent: true\nsubagent: true\nmodel: ${def.modelTier}\n# pinnedSlug: ${def.pinnedSlug}\n# targetEffort: ${def.targetEffort}\ninheritCustomizations: false\ninheritMcp: false\nmcpServers: []\ntools:\n${toolsBlock}\n---\n# ${id}\n`,
          'utf8'
        );
      }

      // 1. CLI --help documents --mcp flag
      const helpExit = await runCli(['agents', '--help']);
      assert.equal(helpExit, 0);
      assert.equal(captured.join('\n').includes('--mcp'), true);

      // 2. CLI agents define --mcp parses comma-separated servers and passes mcpServers into definePinnedAgent
      captured.length = 0;
      const cliExit = await runCli([
        'agents',
        'define',
        '--id',
        'game-dev-mcp-test',
        '--slug',
        'gemini-4-hydrogen-high',
        '--mcp',
        'godot-mcp, blender-mcp',
        '--role',
        'Godot and Blender MCP Game Dev Worker',
        '--skills',
        'tdd,lookdev-rhythm-video',
        '--repo-root',
        tempRepo,
        '--allow-unlisted',
        '--dry-run',
        '--json',
      ]);
      assert.equal(cliExit, 0);
      const cliResult = JSON.parse(captured.join('\n'));
      assert.equal(cliResult.dryRun, true);
      assert.equal(cliResult.agent.inheritMcp, false);
      assert.deepEqual(cliResult.agent.mcpServers, ['godot-mcp', 'blender-mcp']);

      // 3. definePinnedAgent writes valid '- name: <server>' YAML list entries and passes validateAgentRegistry
      const defined = definePinnedAgent({
        id: 'game-dev-mcp-test',
        slug: 'gemini-4-hydrogen-high',
        role: 'Godot and Blender MCP Game Dev Worker',
        skills: ['tdd', 'lookdev-rhythm-video'],
        mcpServers: cliResult.agent.mcpServers,
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir: tempGlobal,
        allowUnlisted: true,
      });
      assert.equal(defined.defined, true);
      assert.deepEqual(defined.agent.mcpServers, ['godot-mcp', 'blender-mcp']);

      const writtenMd = fs.readFileSync(path.join(agentsDir, 'game-dev-mcp-test.md'), 'utf8');
      assert.equal(writtenMd.includes('inheritMcp: false'), true);
      assert.equal(
        writtenMd.includes('mcpServers:\n  - name: godot-mcp\n  - name: blender-mcp'),
        true,
        `Expected YAML list entries in agents/game-dev-mcp-test.md, got:\n${writtenMd}`
      );

      const validation = validateAgentRegistry({
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir: tempGlobal,
      });
      assert.equal(
        validation.valid,
        true,
        `Expected validateAgentRegistry to pass, got errors: ${validation.errors.join('; ')}`
      );
      assert.deepEqual(validation.errors, []);
      assert.deepEqual(validation.warnings, []);
      assert.equal(validation.customCount, 1);
    } finally {
      console.log = origLog;
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempGlobal, { recursive: true, force: true });
    }
  });

  it('rejects unregistered agent files and banned define_subagent tool in validateAgentRegistry and dispatchWorkerJob', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-validate-repo-'));
    const stateDir = path.join(tempRepo, '.state');
    const agentsDir = path.join(tempRepo, 'agents');

    try {
      fs.mkdirSync(agentsDir, { recursive: true });
      fs.writeFileSync(
        path.join(agentsDir, 'rogue-unpinned.md'),
        '---\nname: rogue-unpinned\nmainAgent: true\nsubagent: true\nmodel: flash\ntools:\n  - define_subagent\n---\n# Rogue'
      );

      const validation = validateAgentRegistry({ repoRoot: tempRepo, stateDir });
      assert.equal(validation.valid, false);
      assert.equal(
        validation.errors.some((e) => e.includes('rogue-unpinned.md') && e.includes('Unregistered')),
        true
      );

      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'rogue-unpinned',
            prompt: 'Run test',
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /Unknown or unpinned workerId/
      );

      // Strict pin must not silently fall back to other models when configured strictly on neon-medium
      fs.writeFileSync(
        path.join(agentsDir, 'neon-medium-implementer.md'),
        '---\nname: neon-medium-implementer\nmainAgent: true\nsubagent: true\nmodel: pro\n# pinnedSlug: gemini-4-neon-medium\n# targetEffort: medium\n---\n# Test'
      );
      const triedModels = [];
      const failJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Strict pin check',
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_cmd, args) => {
          const mIdx = args.indexOf('--model');
          const eIdx = args.indexOf('--effort');
          triedModels.push(`${args[mIdx + 1]}-${args[eIdx + 1]}`);
          return { status: 1, stderr: 'RESOURCE_EXHAUSTED: neon cooldown' };
        },
      });
      assert.equal(failJob.status, 'FAILED');
      assert.deepEqual(triedModels, ['gemini-4-neon-medium']);

      // Honors models.json worker override cleanly
      fs.writeFileSync(
        path.join(agentsDir, 'flash-implementer.md'),
        '---\nname: flash-implementer\nmainAgent: true\nsubagent: true\nmodel: flash\n# pinnedSlug: gemini-4-hydrogen-high\n# targetEffort: high\n---\n# Test'
      );
      await runCli(['models', 'pin', '--worker', 'flash-implementer', '--slug', 'gemini-4-hydrogen-high', '--repo-root', tempRepo, '--dry-run']);
      saveModelConfig(stateDir, {
        workers: {
          'flash-implementer': { pinnedSlug: 'gemini-4-hydrogen-high', targetEffort: 'high', strictPin: true },
        },
      });
      let overrideSlug = null;
      const overrideJob = dispatchWorkerJob({
        workerId: 'flash-implementer',
        prompt: 'Override pin check',
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_cmd, args) => {
          const mIdx = args.indexOf('--model');
          const eIdx = args.indexOf('--effort');
          overrideSlug = `${args[mIdx + 1]}-${args[eIdx + 1]}`;
          return { status: 0, stdout: JSON.stringify({ conversation_id: 'ov-1', status: 'SUCCESS', usage: { total_tokens: 10 } }) };
        },
      });
      assert.equal(overrideJob.status, 'COMPLETED');
      assert.equal(overrideSlug, 'gemini-4-hydrogen-high');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('allows invoke_subagent on sous while banning it on headless workers, requires explicit dispatch --intent, honors --slug/--effort and --resume, and protects strictPin', async () => {
    assert.equal(PINNED_AGENT_POLICY.allowOrchestratorInvokeSubagent, false);
    assert.equal(PINNED_AGENT_POLICY.requireDispatchIntent, true);
    assert.equal(PINNED_AGENT_POLICY.askOperatorWhenUnsure, true);

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-intent-dispatch-'));
    const stateDir = path.join(tempRepo, '.state');
    const agentsDir = path.join(tempRepo, 'agents');

    try {
      fs.mkdirSync(agentsDir, { recursive: true });
      for (const id of Object.keys(WORKER_REGISTRY)) {
        const def = WORKER_REGISTRY[id];
        const toolsBlock = id === 'sous' ? '  - run_command\n  - invoke_subagent' : '  - run_command';
        fs.writeFileSync(
          path.join(agentsDir, `${id}.md`),
          `---\nname: ${id}\nmainAgent: true\nsubagent: true\nmodel: ${def.modelTier}\n# pinnedSlug: ${def.pinnedSlug}\n# targetEffort: ${def.targetEffort}\ntools:\n${toolsBlock}\n---\n# ${id}`
        );
      }

      const sousVal = validateAgentRegistry({ repoRoot: tempRepo, stateDir });
      assert.equal(sousVal.valid, true, `Expected sous with invoke_subagent to pass, got: ${sousVal.errors.join('; ')}`);

      const flashDef = WORKER_REGISTRY['flash-implementer'];
      fs.writeFileSync(
        path.join(agentsDir, 'flash-implementer.md'),
        `---\nname: flash-implementer\nmainAgent: true\nsubagent: true\nmodel: ${flashDef.modelTier}\n# pinnedSlug: ${flashDef.pinnedSlug}\n# targetEffort: ${flashDef.targetEffort}\ntools:\n  - run_command\n  - invoke_subagent\n---\n# flash-implementer`
      );
      const val = validateAgentRegistry({ repoRoot: tempRepo, stateDir });
      assert.equal(val.valid, false);
      assert.equal(
        val.errors.some((e) => e.includes("banned headless worker tool 'invoke_subagent'")),
        true
      );

      // Clean spec-architect + strict hydrogen-high-implementer + strict neon-high-implementer fixtures
      fs.writeFileSync(
        path.join(agentsDir, 'flash-implementer.md'),
        `---\nname: flash-implementer\nmainAgent: true\nsubagent: true\nmodel: ${flashDef.modelTier}\n# pinnedSlug: ${flashDef.pinnedSlug}\n# targetEffort: ${flashDef.targetEffort}\ntools:\n  - run_command\n---\n# flash-implementer`
      );

      // 1. CLI dispatch without --intent must fail cleanly
      const origErr = console.error;
      const errLogs = [];
      console.error = (...args) => errLogs.push(args.join(' '));
      let missingIntentCode = 0;
      try {
        missingIntentCode = await runCli([
          'dispatch',
          '--worker', 'spec-architect',
          '--prompt', 'Refactor state',
          '--dry-run',
          '--repo-root', tempRepo,
        ]);
      } finally {
        console.error = origErr;
      }
      assert.equal(missingIntentCode, 1);
      assert.match(errLogs.join('\n'), /--intent/);

      // 2. CLI dispatch WITH --intent and explicit --slug works (including explicit hydrogen xhigh opt-in)
      const intentionalCode = await runCli([
        'dispatch',
        '--worker', 'spec-architect',
        '--intent', 'Need xhigh hydrogen exploratory reasoning for prototype synthesis',
        '--slug', 'gemini-4-hydrogen-xhigh',
        '--prompt', 'Build feel prototype',
        '--dry-run',
        '--json',
        '--repo-root', tempRepo,
      ]);
      assert.equal(intentionalCode, 0);

      // 3. Explicit --effort xhigh on claude-opus-5-5 rejects cleanly rather than silently downgrading
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'spec-architect',
            intent: 'Invalid effort test',
            slug: 'claude-opus-5-5-xhigh',
            prompt: 'Test',
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /does not support effort 'xhigh'/
      );

      // 4. Explicit override on strictPin=true workers rejects cleanly
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'neon-medium-implementer',
            intent: 'Attempt downgrade',
            effort: 'low',
            prompt: 'Test',
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /strictPin=true/
      );
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'neon-high-implementer',
            intent: 'Attempt override on neon strictPin',
            effort: 'medium',
            prompt: 'Test',
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /strictPin=true/
      );

      // 5. Explicit --slug records intent + selectionMode, and --resume <jobId> passes --conversation
      let firstArgs = [];
      const firstJob = dispatchWorkerJob({
        workerId: 'spec-architect',
        intent: 'Initial deep implementation on hydrogen xhigh',
        slug: 'gemini-4-hydrogen-xhigh',
        prompt: 'Implement v1',
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_cmd, args) => {
          firstArgs = args;
          return {
            status: 0,
            stdout: JSON.stringify({ conversation_id: 'conv-warm-77', status: 'SUCCESS', usage: { total_tokens: 42 } }),
          };
        },
      });
      assert.equal(firstJob.intent, 'Initial deep implementation on hydrogen xhigh');
      assert.equal(firstJob.selectionMode, 'explicit');
      assert.equal(firstJob.executedSlug, 'gemini-4-hydrogen-xhigh');
      assert.equal(firstArgs.includes('--conversation'), false);

      let resumeArgs = [];
      const resumedJob = dispatchWorkerJob({
        workerId: 'spec-architect',
        intent: 'Continue warm context for follow-up polish on hydrogen xhigh',
        slug: 'gemini-4-hydrogen-xhigh',
        resume: firstJob.jobId,
        prompt: 'Polish edge case',
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_cmd, args) => {
          resumeArgs = args;
          return {
            status: 0,
            stdout: JSON.stringify({ conversation_id: 'conv-warm-77', status: 'SUCCESS', usage: { total_tokens: 21 } }),
          };
        },
      });
      assert.equal(resumedJob.resumedFrom, firstJob.jobId);
      assert.equal(resumedJob.resumedConversationId, 'conv-warm-77');
      const convIdx = resumeArgs.indexOf('--conversation');
      assert.equal(convIdx >= 0 && resumeArgs[convIdx + 1] === 'conv-warm-77', true);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('locks sous as strict orchestrator without file-editing tools and validates agents/sous.md', () => {
    for (const bannedTool of ['write_file', 'edit_file', 'notebook_edit']) {
      const badSousMarkdown = [
        '---',
        'name: sous',
        'mainAgent: true',
        'subagent: true',
        'model: pro',
        '# pinnedSlug: gemini-4-argon-high',
        '# targetEffort: high',
        'tools:',
        '  - run_command',
        `  - ${bannedTool}`,
        '---',
        '# Sous',
      ].join('\n');

      const errors = collectAgentMarkdownErrors('sous', badSousMarkdown);
      assert.equal(
        errors.includes(
          `Agent 'agents/sous.md' declares banned orchestrator tool '${bannedTool}' (sous is strictly an orchestrator and cannot mount file-editing tools).`
        ),
        true,
        `Expected banned orchestrator tool error for ${bannedTool}, got: ${JSON.stringify(errors)}`
      );

      // Workers remain permitted to declare file-editing tools
      const implementerMarkdown = badSousMarkdown.replace('name: sous', 'name: flash-implementer');
      assert.deepEqual(collectAgentMarkdownErrors('flash-implementer', implementerMarkdown), []);
    }

    // ask_question is permitted on interactive sous, but banned on headless non-sous workers
    const sousWithAskQuestion = [
      '---',
      'name: sous',
      'mainAgent: true',
      'subagent: true',
      'model: pro',
      '# pinnedSlug: gemini-4-argon-high',
      '# targetEffort: high',
      'tools:',
      '  - run_command',
      '  - ask_question',
      '---',
      '# Sous',
    ].join('\n');
    assert.deepEqual(collectAgentMarkdownErrors('sous', sousWithAskQuestion), []);

    const workerWithAskQuestion = sousWithAskQuestion.replace('name: sous', 'name: flash-implementer');
    const workerAskErrors = collectAgentMarkdownErrors('flash-implementer', workerWithAskQuestion);
    assert.equal(
      workerAskErrors.includes(
        "Agent 'agents/flash-implementer.md' declares banned headless worker tool 'ask_question' (interactive ask_question is restricted to sous)."
      ),
      true,
      `Expected banned headless worker tool error for ask_question, got: ${JSON.stringify(workerAskErrors)}`
    );

    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );
    const repoValidation = validateAgentRegistry({
      repoRoot,
      stateDir: path.join(repoRoot, '.state'),
      globalConfigDir: null,
    });
    assert.equal(repoValidation.valid, true, `Expected valid registry, got errors: ${repoValidation.errors.join('; ')}`);
    assert.deepEqual(repoValidation.errors, []);
  });
});

describe('Discovery Fast-Iteration Lane (DISCOVERY vs FUNNEL)', () => {
  it('defines WORKFLOW_LANES and routes DISCOVERY domains to DISCOVERY_FAST_LOOP without funnel reviews', async () => {
    assert.equal(WORKFLOW_LANES.FUNNEL.requiresReviews, true);
    assert.equal(WORKFLOW_LANES.FUNNEL.requiresSpecCeremony, true);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.requiresReviews, true);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.requiresSpecCeremony, false);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.allowInlineImplementation, false);
    assert.equal(WORKFLOW_LANES.DISCOVERY.requiresReviews, false);
    assert.equal(WORKFLOW_LANES.DISCOVERY.requiresSpecCeremony, false);
    assert.equal(WORKFLOW_LANES.DISCOVERY.allowInlineImplementation, false);

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-discovery-repo-'));
    const tempSandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-discovery-sandbox-'));
    const stateDir = path.join(tempRepo, '.state');

    try {
      const code = await runCli([
        'onboard',
        '--domain', 'GAME',
        '--lane', 'discovery',
        '--path', tempSandbox,
        '--verify', 'npm test && npm run build',
        '--repo-root', tempRepo,
      ]);
      assert.equal(code, 0);

      const profile = collectProjectProfile(DOMAIN_REGISTRY.GAME, { stateDir, repoRoot: tempRepo });
      assert.equal(profile.workflowLane, 'DISCOVERY');
      assert.equal(profile.onboarded, true);
      assert.equal(profile.verifyCommand, 'npm test && npm run build');

      const queue = buildAutoDispatchQueue({
        domains: [DOMAIN_REGISTRY.GAME],
        githubStatuses: [{ domainId: 'GAME', openPullRequests: [], openIssues: [] }],
        linearIssues: {
          issues: [
            {
              id: 'AGE-29',
              title: '[GAME] Project onboarding, beginner game-dev research & player-experience goal alignment',
              priority: 2,
              priorityName: 'High',
              status: 'In Progress',
              domainId: 'GAME',
            },
          ],
          byDomain: {},
        },
        projectProfiles: { GAME: profile },
      });

      assert.equal(queue.length, 1);
      assert.equal(queue[0].action, 'DISCOVERY_FAST_LOOP');
      assert.equal(queue[0].workflowLane, 'DISCOVERY');
      assert.equal(queue[0].stageId, null);
      assert.equal(queue[0].worker, 'sous');
      assert.equal(queue[0].pinnedSlug, 'gemini-4-neon-low');
      assert.equal(queue[0].modelTier, 'pro');
      assert.equal(queue[0].thinkingEffort, 'low');
      assert.equal(queue[0].preferredModelSeries, 'neon');

      const briefing = renderBriefingMarkdown(
        reduceStationSnapshot({
          domains: [DOMAIN_REGISTRY.GAME],
          gitStatuses: [{ domainId: 'GAME', exists: true, isClean: true, branch: 'main' }],
          githubStatuses: [{ domainId: 'GAME', openPullRequests: [], openIssues: [] }],
          linearIssues: { issues: queue.map((q) => ({ ...q, id: q.ticketId, status: 'In Progress' })), byDomain: { GAME: [] } },
          projectProfiles: [profile],
        })
      );
      assert.match(briefing, /DISCOVERY_FAST_LOOP/);
      assert.match(briefing, /discovery-fast-loop/);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempSandbox, { recursive: true, force: true });
    }
  });
});

describe('Neon High, Hydrogen High, Carbon Opt-In & Maintainer Fallback Restructure', () => {
  it('enforces maintainer per-model fallback effort chain in both resolveModelWithFallback and resolveDispatchPlan', () => {
    const availableSlugs = [
      'claude-opus-5-5-medium',
      'gemini-4-neon-xhigh',
      'gemini-4-neon-high',
      'gemini-4-neon-medium',
      'gemini-4-hydrogen-xhigh',
      'gemini-4-hydrogen-high',
      'gemini-4-hydrogen-medium',
    ];
    const now = Date.now();

    // resolveModelWithFallback: Opus -> Neon High -> Hydrogen High
    const r1 = resolveModelWithFallback({
      workerId: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
      cooldownLedger: {},
      now,
    });
    assert.equal(r1.resolvedSlug, 'claude-opus-5-5-medium');

    const r2 = resolveModelWithFallback({
      workerId: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
      cooldownLedger: {
        'claude-opus-5-5': {
          throttledAt: new Date(now).toISOString(),
          retryAfter: new Date(now + 60000).toISOString(),
          reason: '429',
        },
      },
      now,
    });
    assert.equal(r2.resolvedSlug, 'gemini-4-neon-high');

    const r3 = resolveModelWithFallback({
      workerId: 'maintainer',
      targetEffort: 'medium',
      availableSlugs,
      cooldownLedger: {
        'claude-opus-5-5': {
          throttledAt: new Date(now).toISOString(),
          retryAfter: new Date(now + 60000).toISOString(),
          reason: '429',
        },
        'gemini-4-neon': {
          throttledAt: new Date(now).toISOString(),
          retryAfter: new Date(now + 60000).toISOString(),
          reason: '429',
        },
      },
      now,
    });
    assert.equal(r3.resolvedSlug, 'gemini-4-hydrogen-high');

    // resolveDispatchPlan: default candidateSlugs honor per-model effort overrides
    const planDefault = resolveDispatchPlan({
      workerId: 'maintainer',
      workerDef: WORKER_REGISTRY.maintainer,
      intent: 'Deepen module seam',
      requireIntent: true,
    });
    assert.deepEqual(
      planDefault.candidateSlugs.map((c) => c.slug),
      ['claude-opus-5-5-medium', 'gemini-4-neon-high', 'gemini-4-hydrogen-high']
    );

    // Explicit --effort overrides per-model defaults cleanly
    const planExplicit = resolveDispatchPlan({
      workerId: 'maintainer',
      workerDef: WORKER_REGISTRY.maintainer,
      intent: 'Explicit low effort pass',
      requireIntent: true,
      effort: 'low',
    });
    assert.deepEqual(
      planExplicit.candidateSlugs.map((c) => c.slug),
      ['claude-opus-5-5-low', 'gemini-4-neon-low', 'gemini-4-hydrogen-low']
    );
  });

  it('honors declared targetEffort on gemini-4-hydrogen while permitting explicit --slug gemini-4-hydrogen-xhigh', () => {
    const resolved = resolveModelWithFallback({
      workerId: 'flash-implementer',
      targetEffort: 'high',
      availableSlugs: ['gemini-4-hydrogen-xhigh', 'gemini-4-hydrogen-high'],
    });
    assert.equal(resolved.resolvedSlug, 'gemini-4-hydrogen-high');
    assert.equal(resolved.resolvedEffort, 'high');
    assert.equal(resolved.effortUpgraded, false);

    const planExplicitXhigh = resolveDispatchPlan({
      workerId: 'flash-implementer',
      workerDef: WORKER_REGISTRY['flash-implementer'],
      intent: 'Explicit xhigh opt-in for tough debugging',
      requireIntent: true,
      slug: 'gemini-4-hydrogen-xhigh',
    });
    assert.equal(planExplicitXhigh.requestedSlug, 'gemini-4-hydrogen-xhigh');
    assert.equal(planExplicitXhigh.requestedEffort, 'xhigh');
  });

  it('rejects xhigh on gemini-4-carbon and keeps carbon opt-in (excluded from default rolePools)', () => {
    assert.deepEqual(MODEL_BASE_EFFORTS['gemini-4-carbon'], ['high', 'medium', 'low']);
    assert.equal(MODEL_BASE_EFFORTS['gemini-4-carbon'].includes('xhigh'), false);

    // Carbon must not appear in any automatic fallback rolePool
    for (const [poolName, models] of Object.entries(DEFAULT_ROLE_POOLS)) {
      assert.equal(
        models.includes('gemini-4-carbon'),
        false,
        `DEFAULT_ROLE_POOLS.${poolName} must not automatically include opt-in gemini-4-carbon`
      );
      assert.equal(
        models.includes('gemini-4-argon'),
        false,
        `DEFAULT_ROLE_POOLS.${poolName} must not include retired gemini-4-argon`
      );
    }

    assert.throws(
      () =>
        resolveDispatchPlan({
          workerId: 'spec-architect',
          workerDef: WORKER_REGISTRY['spec-architect'],
          intent: 'Attempt invalid carbon xhigh',
          requireIntent: true,
          slug: 'gemini-4-carbon-xhigh',
        }),
      /does not support effort 'xhigh'/
    );

    // Opt-in carbon high works cleanly
    const carbonHighPlan = resolveDispatchPlan({
      workerId: 'spec-architect',
      workerDef: WORKER_REGISTRY['spec-architect'],
      intent: 'Explicit carbon high opt-in',
      requireIntent: true,
      slug: 'gemini-4-carbon-high',
    });
    assert.equal(carbonHighPlan.requestedSlug, 'gemini-4-carbon-high');
  });

  it('defines neon-high-*, neon-medium-implementer, neon-low-* with strictPin and purges hydrogen-high-* and pro-coder', () => {
    assert.equal(Object.keys(WORKER_REGISTRY).length, 16);
    assert.equal(WORKER_REGISTRY['pro-coder'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-xhigh-implementer'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-xhigh-researcher'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-high-implementer'], undefined);
    assert.equal(WORKER_REGISTRY['hydrogen-high-researcher'], undefined);

    assert.equal(WORKER_REGISTRY['neon-high-implementer'].pinnedSlug, 'gemini-4-neon-high');
    assert.equal(WORKER_REGISTRY['neon-high-implementer'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-high-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-high-implementer'].stageId, 'STAGE_6_RELEASE');

    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].pinnedSlug, 'gemini-4-neon-medium');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].targetEffort, 'medium');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-medium-implementer'].stageId, 'STAGE_3_IMPLEMENTATION');

    assert.equal(WORKER_REGISTRY['neon-high-researcher'].pinnedSlug, 'gemini-4-neon-high');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].targetEffort, 'high');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-high-researcher'].stageId, 'STAGE_1_CONTEXT');

    assert.equal(WORKER_REGISTRY['neon-low-implementer'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-low-implementer'].stageId, 'STAGE_3_IMPLEMENTATION');

    assert.equal(WORKER_REGISTRY['neon-low-researcher'].pinnedSlug, 'gemini-4-neon-low');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].targetEffort, 'low');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].rolePool, 'neon');
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].strictPin, true);
    assert.equal(WORKER_REGISTRY['neon-low-researcher'].stageId, 'STAGE_1_CONTEXT');

    assert.equal(parsePinnedSlug('gemini-4-neon-high').rolePool, 'neon');
    assert.equal(parsePinnedSlug('gemini-4-neon-medium').rolePool, 'neon');
    assert.equal(parsePinnedSlug('gemini-4-neon-low').rolePool, 'neon');
    assert.equal(parsePinnedSlug('gemini-4-hydrogen-high').rolePool, 'hydrogen');
  });

  it('maps unified Gemini Models quota buckets to gemini-4-neon and gemini-4-carbon alongside hydrogen/flash', () => {
    const unified = mapQuotaBucketToModels('Gemini Models', 'gemini-5h');
    assert.equal(unified.includes('gemini-4-neon'), true);
    assert.equal(unified.includes('gemini-4-carbon'), true);
    assert.equal(unified.includes('gemini-4-hydrogen'), true);
    assert.equal(unified.includes('gemini-4-flash'), true);
    assert.equal(unified.includes('gemini-3.8-flash'), true);

    // Legacy explicit argon bucket preserved for backwards compatibility
    assert.deepEqual(mapQuotaBucketToModels('Gemini 4 Argon', 'gemini-argon-wtu-weekly'), ['gemini-4-argon']);
  });

  it('enforces Full Neon Cleanup invariant (zero active hydrogen-high built-in workers, Neon low/medium/high pins aligned with agents/*.md)', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );

    const hydrogenWorkers = Object.values(WORKER_REGISTRY).filter(
      (w) => typeof w.pinnedSlug === 'string' && w.pinnedSlug.startsWith('gemini-4-hydrogen')
    );
    assert.equal(hydrogenWorkers.length, 0);
    assert.equal(fs.existsSync(path.join(repoRoot, 'agents', 'hydrogen-high-implementer.md')), false);
    assert.equal(fs.existsSync(path.join(repoRoot, 'agents', 'hydrogen-high-researcher.md')), false);

    const neonMediumWorkers = Object.values(WORKER_REGISTRY).filter(
      (w) => typeof w.pinnedSlug === 'string' && w.pinnedSlug === 'gemini-4-neon-medium'
    );
    assert.equal(neonMediumWorkers.length, 1);
    for (const worker of neonMediumWorkers) {
      assert.equal(worker.modelTier, 'pro');
      assert.equal(worker.targetEffort, 'medium');
      const agentMd = fs.readFileSync(path.join(repoRoot, 'agents', `${worker.id}.md`), 'utf8');
      assert.equal(agentMd.includes('model: pro'), true, `agents/${worker.id}.md must declare model: pro`);
      assert.equal(
        agentMd.includes('# pinnedSlug: gemini-4-neon-medium'),
        true,
        `agents/${worker.id}.md must declare # pinnedSlug: gemini-4-neon-medium`
      );
      assert.equal(
        agentMd.includes('# targetEffort: medium'),
        true,
        `agents/${worker.id}.md must declare # targetEffort: medium`
      );
    }

    const neonHighWorkers = Object.values(WORKER_REGISTRY).filter(
      (w) => typeof w.pinnedSlug === 'string' && w.pinnedSlug === 'gemini-4-neon-high'
    );
    assert.equal(neonHighWorkers.length, 7);
    assert.equal(neonHighWorkers.some((w) => w.id === 'neon-high-researcher'), true);
    for (const worker of neonHighWorkers) {
      assert.equal(worker.modelTier, 'pro');
      assert.equal(worker.targetEffort, 'high');
      const agentMd = fs.readFileSync(path.join(repoRoot, 'agents', `${worker.id}.md`), 'utf8');
      assert.equal(agentMd.includes('model: pro'), true, `agents/${worker.id}.md must declare model: pro`);
      assert.equal(
        agentMd.includes('# pinnedSlug: gemini-4-neon-high'),
        true,
        `agents/${worker.id}.md must declare # pinnedSlug: gemini-4-neon-high`
      );
      assert.equal(
        agentMd.includes('# targetEffort: high'),
        true,
        `agents/${worker.id}.md must declare # targetEffort: high`
      );
    }

    const neonLowWorkers = Object.values(WORKER_REGISTRY).filter(
      (w) => typeof w.pinnedSlug === 'string' && w.pinnedSlug === 'gemini-4-neon-low'
    );
    assert.equal(neonLowWorkers.length, 7);
    for (const worker of neonLowWorkers) {
      assert.equal(worker.modelTier, 'pro');
      assert.equal(worker.targetEffort, 'low');
      const agentMd = fs.readFileSync(path.join(repoRoot, 'agents', `${worker.id}.md`), 'utf8');
      assert.equal(
        agentMd.includes('model: pro'),
        true,
        `agents/${worker.id}.md must declare model: pro`
      );
      assert.equal(
        agentMd.includes('# pinnedSlug: gemini-4-neon-low'),
        true,
        `agents/${worker.id}.md must declare # pinnedSlug: gemini-4-neon-low`
      );
      assert.equal(
        agentMd.includes('# targetEffort: low'),
        true,
        `agents/${worker.id}.md must declare # targetEffort: low`
      );
    }

    // Maintainer fallback chain to gemini-4-hydrogen must also use high, never medium
    assert.equal(WORKER_REGISTRY.maintainer.modelEfforts['gemini-4-hydrogen'], 'high');

    // Stage 1, Stage 3, and Stage 5 must pin gemini-4-neon-low at low effort
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_1_CONTEXT.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_3_IMPLEMENTATION.pinnedSlug, 'gemini-4-neon-low');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.thinkingEffort, 'low');
    assert.equal(PIPELINE_STAGES.STAGE_5_VERIFICATION.pinnedSlug, 'gemini-4-neon-low');
  });
});

describe('Quota Conservation, Resume Telemetry & Proof-Publishing Gate', () => {
  function createMockPngBuffer(width = 1440, height = 900, tag = 'mock') {
    const buf = Buffer.alloc(32);
    buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    buf.writeUInt32BE(13, 8);
    buf.write('IHDR', 12, 4, 'ascii');
    buf.writeUInt32BE(width, 16);
    buf.writeUInt32BE(height, 20);
    buf.write(tag, 24, 'utf8');
    return buf;
  }

  it('computes resume deltaTokens, accurate wallTimeMs, and avoids cumulative double-counting in ledger/stats', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-resume-delta-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      const appDataDir = path.join(tempDir, 'appdata');
      const convId = 'conv-delta-100';
      const transcriptDir = path.join(appDataDir, 'brain', convId, '.system_generated', 'logs');
      fs.mkdirSync(transcriptDir, { recursive: true });
      fs.writeFileSync(
        path.join(transcriptDir, 'transcript.jsonl'),
        [
          JSON.stringify({ input_tokens: 8000, cache_read_tokens: 0, tool_calls: [{ name: 'view_file' }, { name: 'run_command' }] }),
        ].join('\n'),
        'utf8'
      );

      let clockMs = 1_700_000_000_000;
      const nowFn = () => clockMs;

      const job1 = dispatchWorkerJob({
        workerId: 'flash-implementer',
        prompt: 'Initial implementation',
        intent: 'Initial Stage 3 dispatch',
        repoRoot: tempDir,
        stateDir,
        appDataDir,
        nowFn,
        spawnFn: () => ({
          status: 0,
          stdout: JSON.stringify({
            conversation_id: convId,
            duration_seconds: 12.5,
            num_turns: 2,
            usage: {
              input_tokens: 8000,
              output_tokens: 1000,
              thinking_tokens: 500,
              cache_read_tokens: 0,
              total_tokens: 9500,
            },
            response: 'Initial pass done',
          }),
          stderr: '',
        }),
      });

      assert.equal(job1.wallTimeMs, 12500);
      assert.deepEqual(job1.deltaTokens, {
        input_tokens: 8000,
        output_tokens: 1000,
        thinking_tokens: 500,
        cache_read_tokens: 0,
        total_tokens: 9500,
      });
      assert.equal(job1.cumulativeTokens.total_tokens, 9500);
      assert.equal(job1.cacheHitRatio, 0);
      assert.equal(job1.toolCallCount, 2);
      assert.equal(job1.step1UncachedTokens, 8000);
      assert.equal(job1.lastContextTokens, 8000);

      // Simulate a failed retry with 0 tokens between job1 and job2; must NOT mask job1's cumulativeTokens
      clockMs += 100_000;
      const failedRetry = dispatchWorkerJob({
        workerId: 'flash-implementer',
        prompt: 'Transient failure',
        intent: 'Retry before resume',
        resume: job1.jobId,
        repoRoot: tempDir,
        stateDir,
        appDataDir,
        nowFn,
        spawnFn: () => ({
          status: 1,
          stdout: '',
          stderr: 'Transient network error',
        }),
      });
      assert.equal(failedRetry.status, 'FAILED');
      assert.equal(failedRetry.cacheHitRatio, null);

      // Append resumed turn transcript lines & advance wall clock by 3000ms
      fs.appendFileSync(
        path.join(transcriptDir, 'transcript.jsonl'),
        `\n${JSON.stringify({ input_tokens: 400, cache_read_tokens: 7600, tool_calls: [{ name: 'edit_file' }] })}`,
        'utf8'
      );

      clockMs += 60_000;
      const job2 = dispatchWorkerJob({
        workerId: 'flash-implementer',
        prompt: 'Follow-up fix',
        intent: 'Warm resume follow-up',
        resume: job1.jobId,
        repoRoot: tempDir,
        stateDir,
        appDataDir,
        nowFn: () => clockMs,
        spawnFn: () => {
          clockMs += 3000;
          return {
            status: 0,
            stdout: JSON.stringify({
              conversation_id: convId,
              duration_seconds: 999, // cumulative duration from CLI must be ignored on resume
              num_turns: 3,
              usage: {
                input_tokens: 8400,
                output_tokens: 1500,
                thinking_tokens: 700,
                cache_read_tokens: 7600,
                total_tokens: 18200,
              },
              response: 'Follow-up complete',
            }),
            stderr: '',
          };
        },
      });

      assert.equal(job2.wallTimeMs, 3000);
      assert.deepEqual(job2.deltaTokens, {
        input_tokens: 400,
        output_tokens: 500,
        thinking_tokens: 200,
        cache_read_tokens: 7600,
        total_tokens: 8700,
      });
      assert.deepEqual(job2.tokens, job2.deltaTokens);
      assert.equal(job2.cumulativeTokens.total_tokens, 18200);
      assert.equal(job2.cacheHitRatio, 0.95);
      assert.equal(job2.toolCallCount, 1);
      assert.equal(job2.cumulativeToolCallCount, 3);
      assert.equal(job2.lastContextTokens, 8000);

      // Verify ledger & computeJobStats sum deltas only (no cumulative double-counting)
      const ledgerJobs = listJobs({ stateDir });
      assert.equal(ledgerJobs.length, 3);
      const ledgerJob2 = ledgerJobs.find((j) => j.jobId === job2.jobId);
      assert.equal(ledgerJob2.totalTokens, 8700);
      assert.equal(ledgerJob2.deltaTokens.total_tokens, 8700);
      assert.equal(ledgerJob2.wallTimeMs, 3000);

      const stats = computeJobStats({ stateDir });
      assert.equal(stats.totalTokens, 9500 + 8700);
      assert.equal(stats.totalUncachedInputTokens, 8000 + 400);
      assert.equal(stats.totalCacheReadTokens, 7600);
      assert.equal(stats.avgCacheHitRatio, 0.475);
      assert.equal(stats.totalToolCalls, 3);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces stale --resume (>30m idle + >100K context) guard and honors --force-resume override', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-stale-resume-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      const jobsDir = path.join(stateDir, 'jobs');
      fs.mkdirSync(jobsDir, { recursive: true });

      const baseTimeMs = 1_700_000_000_000;
      const heavyParent = {
        jobId: 'job-heavy-parent',
        workerId: 'flash-implementer',
        status: 'COMPLETED',
        conversationId: 'conv-heavy-1',
        startedAt: new Date(baseTimeMs - 60_000).toISOString(),
        completedAt: new Date(baseTimeMs).toISOString(),
        lastContextTokens: 125_000,
        cumulativeTokens: { input_tokens: 25_000, cache_read_tokens: 100_000, total_tokens: 125_000 },
        tokens: { input_tokens: 25_000, cache_read_tokens: 100_000, total_tokens: 125_000 },
      };
      fs.writeFileSync(path.join(jobsDir, `${heavyParent.jobId}.json`), JSON.stringify(heavyParent, null, 2));

      // Also write a newer 0-token FAILED retry to ensure it cannot bypass the stale guard
      const failedRetry = {
        jobId: 'job-heavy-failed',
        workerId: 'flash-implementer',
        status: 'FAILED',
        conversationId: 'conv-heavy-1',
        startedAt: new Date(baseTimeMs + 29 * 60_000).toISOString(),
        completedAt: new Date(baseTimeMs + 29 * 60_000 + 1000).toISOString(),
        tokens: { input_tokens: 0, output_tokens: 0, thinking_tokens: 0, cache_read_tokens: 0, total_tokens: 0 },
      };
      fs.writeFileSync(path.join(jobsDir, `${failedRetry.jobId}.json`), JSON.stringify(failedRetry, null, 2));

      // Light parent (>30m idle, <=100K context) must NOT trigger guard
      const lightParent = {
        jobId: 'job-light-parent',
        workerId: 'flash-implementer',
        status: 'COMPLETED',
        conversationId: 'conv-light-1',
        startedAt: new Date(baseTimeMs - 60_000).toISOString(),
        completedAt: new Date(baseTimeMs).toISOString(),
        lastContextTokens: 80_000,
        cumulativeTokens: { input_tokens: 20_000, cache_read_tokens: 60_000, total_tokens: 80_000 },
      };
      fs.writeFileSync(path.join(jobsDir, `${lightParent.jobId}.json`), JSON.stringify(lightParent, null, 2));

      // 1. Within 30m idle -> allowed
      const warmPlan = resolveDispatchPlan({
        workerId: 'flash-implementer',
        workerDef: WORKER_REGISTRY['flash-implementer'],
        stateDir,
        intent: 'Warm resume within 30m',
        requireIntent: true,
        resume: heavyParent.jobId,
        nowMs: baseTimeMs + 25 * 60_000,
      });
      assert.equal(warmPlan.staleResumeWarning, null);

      // 2. >30m idle with <=100K context -> allowed
      const lightPlan = resolveDispatchPlan({
        workerId: 'flash-implementer',
        workerDef: WORKER_REGISTRY['flash-implementer'],
        stateDir,
        intent: 'Resume light session after 45m',
        requireIntent: true,
        resume: lightParent.jobId,
        nowMs: baseTimeMs + 45 * 60_000,
      });
      assert.equal(lightPlan.staleResumeWarning, null);

      // 3. >30m idle + >100K context without forceResume -> throws
      assert.throws(
        () =>
          resolveDispatchPlan({
            workerId: 'flash-implementer',
            workerDef: WORKER_REGISTRY['flash-implementer'],
            stateDir,
            intent: 'Attempt stale resume',
            requireIntent: true,
            resume: heavyParent.jobId,
            nowMs: baseTimeMs + 31 * 60_000,
          }),
        /Stale resume guard: conversation 'conv-heavy-1' has been idle 31m \(> 30m\) with ~125K prior context tokens \(> 100K\)/
      );

      // 4. forceResume: true -> succeeds with staleResumeWarning on plan & job
      const forcedPlan = resolveDispatchPlan({
        workerId: 'flash-implementer',
        workerDef: WORKER_REGISTRY['flash-implementer'],
        stateDir,
        intent: 'Forced stale resume',
        requireIntent: true,
        resume: heavyParent.jobId,
        forceResume: true,
        nowMs: baseTimeMs + 40 * 60_000,
      });
      assert.equal(typeof forcedPlan.staleResumeWarning, 'string');
      assert.equal(forcedPlan.staleResumeWarning.includes('40m (> 30m)'), true);

      const parsedFlags = parseArgs([
        'dispatch',
        '--worker', 'flash-implementer',
        '--intent', 'Override stale guard',
        '--prompt', 'Continue',
        '--resume', heavyParent.jobId,
        '--force-resume',
        '--dry-run',
      ]);
      assert.equal(parsedFlags.flags['force-resume'], true);

      const cliJob = dispatchWorkerJob({
        workerId: 'flash-implementer',
        prompt: 'Continue',
        intent: 'Override stale guard',
        requireIntent: true,
        resume: heavyParent.jobId,
        forceResume: true,
        nowFn: () => baseTimeMs + 40 * 60_000,
        repoRoot: tempDir,
        stateDir,
        dryRun: true,
      });
      assert.equal(cliJob.status, 'DRY_RUN');
      assert.equal(cliJob.staleResumeWarning.includes('--force-resume'), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('renders and validates agent-registry inheritCustomizations, inheritMcp, and mcpServers whitelists', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-agent-mcp-'));
    try {
      const stateDir = path.join(tempDir, '.state');
      const globalConfigDir = path.join(tempDir, '.gemini-config');

      // Default isolated worker rendering
      const isolatedMd = renderAgentMarkdown({
        id: 'isolated-worker',
        role: 'Isolated worker',
        modelTier: 'flash',
        pinnedSlug: 'gemini-4-hydrogen-medium',
        targetEffort: 'medium',
      });
      assert.equal(isolatedMd.includes('inheritCustomizations: false'), true);
      assert.equal(isolatedMd.includes('inheritMcp: false'), true);
      assert.equal(isolatedMd.includes('mcpServers: []'), true);
      assert.deepEqual(collectAgentMarkdownErrors('isolated-worker', isolatedMd), []);

      // Explicit MCP whitelist rendering
      const scopedMd = renderAgentMarkdown({
        id: 'scoped-verifier',
        role: 'Scoped MCP verifier',
        modelTier: 'flash',
        pinnedSlug: 'gemini-4-hydrogen-medium',
        targetEffort: 'medium',
        inheritCustomizations: true,
        inheritMcp: false,
        mcpServers: ['linear_linear', { name: 'chrome-devtools-mcp' }],
      });
      assert.equal(scopedMd.includes('inheritCustomizations: true'), true);
      assert.equal(scopedMd.includes('inheritMcp: false'), true);
      assert.equal(scopedMd.includes('mcpServers:\n  - name: linear_linear\n  - name: chrome-devtools-mcp'), true);
      assert.deepEqual(collectAgentMarkdownErrors('scoped-verifier', scopedMd), []);

      // Rejects flat string list entries and inline non-empty arrays in mcpServers
      const flatErrs = collectAgentMarkdownErrors(
        'bad-agent',
        scopedMd.replace('  - name: linear_linear', '  - linear_linear')
      );
      assert.equal(flatErrs.some((e) => e.includes('invalid mcpServers entry')), true);

      const inlineErrs = collectAgentMarkdownErrors(
        'bad-inline-agent',
        isolatedMd.replace('mcpServers: []', 'mcpServers: [linear_linear]')
      );
      assert.equal(inlineErrs.some((e) => e.includes('invalid inline mcpServers value')), true);

      // definePinnedAgent persists and writes scoped MCP/customization flags
      const defined = definePinnedAgent({
        id: 'custom-scoped-worker',
        slug: 'gemini-4-hydrogen-medium',
        role: 'Custom scoped MCP worker',
        skills: ['app-verification'],
        inheritCustomizations: false,
        inheritMcp: false,
        mcpServers: ['firebase-mcp-server'],
        repoRoot: tempDir,
        stateDir,
        globalConfigDir,
        allowUnlisted: true,
      });
      assert.equal(defined.defined, true);
      assert.equal(defined.agent.inheritCustomizations, false);
      assert.equal(defined.agent.inheritMcp, false);
      assert.deepEqual(defined.agent.mcpServers, ['firebase-mcp-server']);

      const writtenMd = fs.readFileSync(path.join(tempDir, 'agents', 'custom-scoped-worker.md'), 'utf8');
      assert.equal(writtenMd.includes('inheritCustomizations: false'), true);
      assert.equal(writtenMd.includes('inheritMcp: false'), true);
      assert.equal(writtenMd.includes('  - name: firebase-mcp-server'), true);
      assert.deepEqual(collectAgentMarkdownErrors('custom-scoped-worker', writtenMd), []);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('stamps proofPublished in manifest and emits/clears [PROOF GATE] warning on Stage 5 -> Stage 6', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-proof-gate-'));
    const origWarn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      const stateDir = path.join(tempDir, '.state');
      const ticketId = 'AGE-999';
      const screenshotsDir = path.join(stateDir, 'pipeline', ticketId, 'screenshots');
      fs.mkdirSync(screenshotsDir, { recursive: true });
      fs.writeFileSync(path.join(screenshotsDir, '01-desktop-view.png'), createMockPngBuffer(1440, 900, 'desktop'));

      // Dry run must NOT stamp proofPublished
      const dryRes = publishVerificationProof({
        repoSlug: 'marvenpmanzano/personal-os',
        ticketId,
        imagesDir: screenshotsDir,
        prNumber: 42,
        dryRun: true,
        stateDir,
      });
      assert.equal(dryRes.dryRun, true);
      assert.equal(getPipelineManifest(stateDir, ticketId).proofPublished, undefined);

      // Advance Stage 5 -> Stage 6 while screenshots exist and proofPublished is absent -> [PROOF GATE] warning
      const preManifest = advancePipelineStage({
        stateDir,
        ticketId,
        domainId: 'EXP',
        stageId: 'STAGE_5_VERIFICATION',
        status: 'COMPLETED',
        agentId: 'app-verifier',
        summary: 'Verified locally, awaiting PR creation',
      });
      assert.equal(preManifest.currentStage, 'STAGE_6_RELEASE');
      assert.equal(typeof preManifest.proofGateWarning, 'string');
      assert.equal(preManifest.proofGateWarning.includes('[PROOF GATE] Warning:'), true);
      assert.equal(preManifest.proofGateWarning.includes('01-desktop-view.png'), true);
      assert.equal(warnings.some((w) => w.includes('[PROOF GATE] Warning:')), true);

      const gateBefore = checkProofPublishingGate(stateDir, ticketId);
      assert.equal(gateBefore.required, true);
      assert.deepEqual(gateBefore.pendingScreenshots, ['01-desktop-view.png']);

      // Live publishVerificationProof with mocked gh execFn stamps proofPublished and clears proofGateWarning
      const mockExec = (cmd) => {
        if (cmd.includes('/git/blobs')) return JSON.stringify({ sha: 'blob-sha-1' });
        if (cmd.includes('/git/ref/heads/')) throw new Error('404 Not Found');
        if (cmd.includes('/git/trees')) return JSON.stringify({ sha: 'tree-sha-1' });
        if (cmd.includes('/git/commits')) return JSON.stringify({ sha: 'commit-sha-1' });
        if (cmd.includes('/git/refs')) return JSON.stringify({ ref: 'refs/heads/verification-assets' });
        if (cmd.includes('gh api repos/') && cmd.includes('/comments')) return JSON.stringify([]);
        if (cmd.includes('gh pr comment')) return '';
        return '{}';
      };

      const pubRes = publishVerificationProof({
        repoSlug: 'marvenpmanzano/personal-os',
        ticketId,
        imagesDir: screenshotsDir,
        prNumber: 42,
        issueNumber: 7,
        summary: 'Verified after PR creation',
        execFn: mockExec,
        stateDir,
      });
      assert.equal(pubRes.uploadedCount, 1);
      assert.equal(pubRes.proofPublished.prNumber, 42);
      assert.equal(pubRes.proofPublished.issueNumber, 7);
      assert.equal(pubRes.proofPublished.uploadedCount, 1);

      const postManifest = getPipelineManifest(stateDir, ticketId);
      assert.equal(postManifest.proofPublished.prNumber, 42);
      assert.equal(postManifest.proofPublished.uploadedCount, 1);
      assert.equal(Object.hasOwn(postManifest, 'proofGateWarning'), false);

      const gateAfter = checkProofPublishingGate(stateDir, ticketId);
      assert.equal(gateAfter.required, false);
      assert.equal(gateAfter.warning, null);

      // Direct recordProofPublishedManifest updates existing manifest cleanly too
      const restamped = recordProofPublishedManifest({
        stateDir,
        ticketId,
        prNumber: 43,
        uploadedCount: 2,
      });
      assert.equal(restamped.proofPublished.prNumber, 43);
      assert.equal(restamped.currentStage, 'STAGE_6_RELEASE');
    } finally {
      console.warn = origWarn;
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('AGE-12 Layer A: Protected-Policy Lock, Sync/Registry Enforcement & Model Mutation Guards', () => {
  const realRepoRoot = path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
    '..'
  );

  function setupTempPolicyRepo() {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-policy-lock-'));
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(path.join(tempRepo, 'config'), { recursive: true });
    fs.mkdirSync(path.join(tempRepo, '.state'), { recursive: true });
    for (const stateFile of ['models.json', 'projects.json', 'agents.json']) {
      const src = path.join(realRepoRoot, '.state', stateFile);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(tempRepo, '.state', stateFile));
      }
    }
    approvePolicyLock({
      repoRoot: tempRepo,
      stateDir: path.join(tempRepo, '.state'),
      reason: 'Test baseline lock',
    });
    return tempRepo;
  }

  it('validates live repo policy-lock.json and snapshots strictly the 4 protected surfaces', () => {
    const lock = readPolicyLock({ repoRoot: realRepoRoot });
    assert.ok(lock, 'config/policy-lock.json must exist in repoRoot');

    const snapshot = buildPolicySnapshot({ repoRoot: realRepoRoot });
    assert.deepEqual(Object.keys(snapshot).sort(), [
      'domains',
      'pinnedAgentPolicy',
      'rolePools',
      'stages',
      'workers',
    ]);

    assert.equal(snapshot.workers.sous.tools.includes('ask_question'), true);
    assert.equal(snapshot.workers.sous.tools.includes('invoke_subagent'), true);
    assert.equal(snapshot.workers['context-enricher'].targetEffort, 'low');
    assert.equal(snapshot.workers['context-enricher'].registry.targetEffort, 'low');
    assert.equal(snapshot.workers['context-enricher'].agent.targetEffort, 'low');
    assert.equal(snapshot.workers['hydrogen-high-implementer'], undefined);
    assert.equal(snapshot.workers['hydrogen-high-researcher'], undefined);
    assert.equal(snapshot.workers['neon-medium-implementer'].strictPin, true);
    assert.equal(snapshot.workers['neon-medium-implementer'].pinnedSlug, 'gemini-4-neon-medium');
    assert.equal(snapshot.workers['neon-high-researcher'].strictPin, true);
    assert.equal(snapshot.workers['neon-high-researcher'].pinnedSlug, 'gemini-4-neon-high');
    if (snapshot.workers['game-dev-worker']) {
      assert.equal(snapshot.workers['game-dev-worker'].pinnedSlug, 'gemini-4-neon-medium');
      assert.equal(snapshot.workers['game-dev-worker'].targetEffort, 'medium');
    }
    assert.deepEqual(snapshot.workers['app-verifier'].mcpServers, [
      'chrome-devtools-mcp',
      'firebase-mcp-server',
    ]);
    assert.equal(snapshot.domains.OS.maxAutoLevel, 'L4');
    assert.equal(snapshot.domains.OS.userFacing, false);
    assert.deepEqual(snapshot.rolePools.hydrogen, ['gemini-4-hydrogen']);

    const validation = validatePolicyLock({ repoRoot: realRepoRoot });
    assert.equal(validation.valid, true, `Unexpected policy-lock drift: ${JSON.stringify(validation.diffs)}`);
    assert.deepEqual(validation.diffs, []);
  });

  it('detects WORKER_REGISTRY-only drift without agents/*.md shadowing (P0-2)', () => {
    const tempRepo = setupTempPolicyRepo();
    const stateDir = path.join(tempRepo, '.state');

    try {
      const mutatedRegistry = structuredClone(WORKER_REGISTRY);
      mutatedRegistry['context-enricher'] = {
        ...mutatedRegistry['context-enricher'],
        targetEffort: 'medium',
        pinnedSlug: 'gemini-4-neon-medium',
      };

      const check = validatePolicyLock({
        repoRoot: tempRepo,
        stateDir,
        workerRegistry: mutatedRegistry,
      });
      assert.equal(check.valid, false);
      assert.equal(
        check.diffs.some((d) => d.path === 'workers.context-enricher.targetEffort' && d.currentValue === 'medium'),
        true
      );
      assert.equal(
        check.diffs.some((d) => d.path === 'workers.context-enricher.registryVsAgent'),
        true
      );
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('detects drift across worker effort/MCP/domain and blocks syncAssetsToGlobal & validateAgentRegistry', async () => {
    const tempRepo = setupTempPolicyRepo();
    const tempGlobal = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-policy-global-'));
    const stateDir = path.join(tempRepo, '.state');

    try {
      assert.equal(validatePolicyLock({ repoRoot: tempRepo, stateDir }).valid, true);
      assert.equal(await runCli(['policy', 'check', '--repo-root', tempRepo]), 0);

      // Mutate worker targetEffort in agents/*.md (registry-vs-agent drift)
      const enricherPath = path.join(tempRepo, 'agents', 'context-enricher.md');
      const originalEnricher = fs.readFileSync(enricherPath, 'utf8');
      fs.writeFileSync(
        enricherPath,
        originalEnricher.replace('# targetEffort: low', '# targetEffort: medium'),
        'utf8'
      );

      // Mutate domain workflowLane in .state/projects.json
      saveProjectOverride(stateDir, 'EXP', { workflowLane: 'DISCOVERY' });

      const driftCheck = validatePolicyLock({ repoRoot: tempRepo, stateDir });
      assert.equal(driftCheck.valid, false);
      assert.equal(
        driftCheck.diffs.some((d) => d.path === 'workers.context-enricher.agent.targetEffort' && d.currentValue === 'medium'),
        true
      );
      assert.equal(
        driftCheck.diffs.some((d) => d.path === 'workers.context-enricher.registryVsAgent'),
        true
      );
      assert.equal(
        driftCheck.diffs.some((d) => d.path === 'domains.EXP.workflowLane' && d.currentValue === 'DISCOVERY'),
        true
      );

      // syncAssetsToGlobal must refuse sync on drift when config/policy-lock.json exists
      assert.throws(
        () => syncAssetsToGlobal({ repoRoot: tempRepo, stateDir, globalConfigDir: tempGlobal }),
        /\[POLICY LOCK\] Refusing sync/
      );

      // validateAgentRegistry must fail on drift when config/policy-lock.json exists
      const regReport = validateAgentRegistry({ repoRoot: tempRepo, stateDir });
      assert.equal(regReport.valid, false);
      assert.equal(regReport.errors.some((e) => e.includes('[POLICY LOCK]')), true);

      // CLI policy check must return non-zero on drift
      assert.equal(await runCli(['policy', 'check', '--repo-root', tempRepo]), 1);

      // Reconcile agents/context-enricher.md and apply a .state/models.json override instead
      fs.writeFileSync(enricherPath, originalEnricher, 'utf8');
      saveModelConfig(stateDir, { workers: { 'context-enricher': { targetEffort: 'medium' } } });

      // P1-3 & P1-3b: policy approve on existing lock MUST fail without --decision (even with --bootstrap-lock)
      assert.throws(
        () => approvePolicyLock({ repoRoot: tempRepo, stateDir, reason: 'Unverified update' }),
        /without a verified --decision/
      );
      assert.equal(await runCli(['policy', 'approve', '--reason', 'Unverified update', '--repo-root', tempRepo]), 1);
      assert.equal(
        await runCli(['policy', 'approve', '--bootstrap-lock', '--reason', 'bypass test', '--repo-root', tempRepo]),
        1
      );

      // With a verified --decision, policy approve succeeds and restores valid state
      const approveDecision = captureAskQuestionDecision({
        stateDir,
        payload: {
          conversationId: 'conv-approve-drift',
          stepIdx: 1,
          result: 'A1: Approve drift update',
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Approve drift update', 'Reject'],
                  question: 'Approve policy update?',
                },
              ],
            },
          },
        },
      });
      assert.equal(
        await runCli([
          'policy',
          'approve',
          '--decision',
          approveDecision.decisionId,
          '--reason',
          'Test approval',
          '--repo-root',
          tempRepo,
        ]),
        0
      );
      assert.equal(await runCli(['policy', 'check', '--repo-root', tempRepo]), 0);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempGlobal, { recursive: true, force: true });
    }
  });

  it('guards mise models pin/chain/remove against drift unless a verified --decision is passed', async () => {
    const tempRepo = setupTempPolicyRepo();
    const stateDir = path.join(tempRepo, '.state');

    try {
      // Blocked without --decision
      assert.equal(
        await runCli(['models', 'pin', '--worker', 'context-enricher', '--effort', 'medium', '--repo-root', tempRepo]),
        1
      );
      assert.equal(
        await runCli([
          'models',
          'chain',
          '--role',
          'depth',
          '--replace',
          'gemini-4-neon=gemini-4-carbon',
          '--repo-root',
          tempRepo,
        ]),
        1
      );
      assert.equal(
        await runCli(['models', 'remove', '--role', 'flash', '--model', 'gemini-4-hydrogen', '--repo-root', tempRepo]),
        1
      );
      // P1-1: models add --role and secondary fallback chain changes blocked without --decision
      assert.equal(
        await runCli([
          'models',
          'add',
          '--model',
          'gemini-3.5-flash',
          '--allow-unlisted',
          '--role',
          'flash',
          '--position',
          'start',
          '--repo-root',
          tempRepo,
        ]),
        1
      );
      const origLog = console.log;
      const chainLogs = [];
      console.log = (...args) => chainLogs.push(args.join(' '));
      let secondaryChainExit = 0;
      try {
        secondaryChainExit = await runCli([
          'models',
          'chain',
          '--role',
          'breadth',
          '--models',
          'gemini-4-hydrogen,gemini-3.8-flash',
          '--repo-root',
          tempRepo,
        ]);
      } finally {
        console.log = origLog;
      }
      assert.equal(secondaryChainExit, 1);
      assert.equal(chainLogs.some((l) => l.includes('Set role pool')), false);
      // Blocked with nonexistent --decision
      assert.equal(
        await runCli([
          'models',
          'pin',
          '--worker',
          'context-enricher',
          '--effort',
          'medium',
          '--decision',
          'dec-1700000000-000000',
          '--repo-root',
          tempRepo,
        ]),
        1
      );

      // Capture a verified operator decision
      const captured = captureAskQuestionDecision({
        stateDir,
        payload: {
          conversationId: 'conv-policy-test',
          stepIdx: 1,
          result: 'A1: Approve medium effort for context-enricher',
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Approve medium effort for context-enricher', 'Keep high effort'],
                  question: 'Lower context-enricher effort?',
                },
              ],
            },
          },
        },
      });

      // Succeeds when valid --decision is supplied
      assert.equal(
        await runCli([
          'models',
          'pin',
          '--worker',
          'context-enricher',
          '--effort',
          'medium',
          '--decision',
          captured.decisionId,
          '--repo-root',
          tempRepo,
        ]),
        0
      );

      // Policy approve with --decision seals approvedByDecisionId
      assert.equal(
        await runCli([
          'policy',
          'approve',
          '--decision',
          captured.decisionId,
          '--reason',
          'Approved via test decision',
          '--repo-root',
          tempRepo,
        ]),
        0
      );
      const updatedLock = readPolicyLock({ repoRoot: tempRepo });
      assert.equal(updatedLock.approvedByDecisionId, captured.decisionId);
      assert.equal(updatedLock.workers['context-enricher'].targetEffort, 'medium');

      // P1-1: models unpin blocked without --decision, succeeds with --decision
      assert.equal(
        await runCli(['models', 'unpin', '--worker', 'context-enricher', '--repo-root', tempRepo]),
        1
      );
      assert.equal(
        await runCli([
          'models',
          'unpin',
          '--worker',
          'context-enricher',
          '--decision',
          captured.decisionId,
          '--repo-root',
          tempRepo,
        ]),
        0
      );
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});

describe('AGE-12 Layer B: Immutable Decision-ID Loop, Contract Injection & CWD Domain Inference', () => {
  const realRepoRoot = path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
    '..'
  );

  it('captures exact Phase 0 d2358163 transcript fixture, handles multi-select commas & write-ins, and rejects SHA-256 tampering', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-decision-ledger-'));
    const stateDir = path.join(tempDir, '.state');

    try {
      // Exact Phase 0 d2358163-a326-421a-a211-71c97fccd9f0 transcript_full.jsonl fixture
      const transcriptPath = path.join(tempDir, 'transcript_full.jsonl');
      const d2358163Lines = [
        JSON.stringify({
          step_index: 0,
          source: 'USER_EXPLICIT',
          type: 'USER_INPUT',
          status: 'DONE',
          content: 'Run Phase 0 ask_question smoke test only',
        }),
        JSON.stringify({
          step_index: 1,
          source: 'MODEL',
          type: 'PLANNER_RESPONSE',
          status: 'DONE',
          tool_calls: [
            {
              name: 'ask_question',
              args: {
                questions: [
                  {
                    is_multi_select: true,
                    options: ['(Recommended) Option 1 lossless', 'Option 2 lossy'],
                    question: 'Phase 0 ask_question smoke test: choose any combination of dummy options.',
                  },
                ],
              },
            },
          ],
        }),
        JSON.stringify({
          step_index: 2,
          source: 'MODEL',
          type: 'GENERIC',
          status: 'DONE',
          created_at: '2026-12-03T10:15:20Z',
          content:
            'Created At: 2026-12-03T18:15:20+08:00\nCompleted At: 2026-12-03T18:15:30+08:00\nCreated At: 2026-12-03T18:15:20+08:00\nCompleted At: 2026-12-03T18:15:30+08:00\nA1: (Recommended) Option 1 lossless',
        }),
      ];
      fs.writeFileSync(transcriptPath, `${d2358163Lines.join('\n')}\n`, 'utf8');

      const phase0Payload = {
        conversationId: 'd2358163-a326-421a-a211-71c97fccd9f0',
        hookEventName: 'PostToolUse',
        stepIdx: 2,
        toolCall: {
          args: {
            questions: [
              {
                is_multi_select: true,
                options: ['(Recommended) Option 1 lossless', 'Option 2 lossy'],
                question: 'Phase 0 ask_question smoke test: choose any combination of dummy options.',
              },
            ],
          },
          id: 'call_7804017877206257221',
          name: 'ask_question',
        },
        transcriptPath,
      };

      const captured = captureAskQuestionDecision({
        payload: phase0Payload,
        stateDir,
        nowFn: () => 1796295000000,
      });
      assert.match(captured.decisionId, /^dec-1796295000-[0-9a-f]{6}$/);
      assert.equal(captured.record.items.length, 1);
      assert.deepEqual(captured.record.items[0].selected, ['(Recommended) Option 1 lossless']);
      assert.deepEqual(captured.record.items[0].excluded, ['Option 2 lossy']);
      assert.equal(captured.record.items[0].writeIn, null);

      const verified = verifyDecisionRecord({ stateDir, decisionId: captured.decisionId });
      assert.equal(verified.valid, true);
      assert.equal(listDecisionRecords({ stateDir }).length, 1);

      // Multi-select with commas inside option text + write-in on second question
      const multiTranscriptPath = path.join(tempDir, 'transcript_multi.jsonl');
      fs.writeFileSync(
        multiTranscriptPath,
        `${JSON.stringify({
          step_index: 5,
          content:
            'A1: Q1: Fast, lossless, Q2: Scope MCPs (clean, safe)\nA2: Custom: only phase 1A',
        })}\n`,
        'utf8'
      );
      const multiCaptured = captureAskQuestionDecision({
        stateDir,
        ticketId: 'AGE-12',
        domainId: 'OS',
        payload: {
          conversationId: 'conv-multi',
          stepIdx: 5,
          transcriptPath: multiTranscriptPath,
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: true,
                  options: [
                    'Q1: Fast, lossless',
                    'Q2: Scope MCPs (clean, safe)',
                    'Q3: Downgrade effort (lossy)',
                  ],
                  question: 'Select optimizations',
                },
                {
                  is_multi_select: false,
                  options: ['Full scope', 'Cancel'],
                  question: 'Confirm scope',
                },
              ],
            },
          },
        },
      });
      assert.deepEqual(multiCaptured.record.items[0].selected, [
        'Q1: Fast, lossless',
        'Q2: Scope MCPs (clean, safe)',
      ]);
      assert.deepEqual(multiCaptured.record.items[0].excluded, ['Q3: Downgrade effort (lossy)']);
      assert.equal(multiCaptured.record.items[0].writeIn, null);
      assert.deepEqual(multiCaptured.record.items[1].selected, []);
      assert.deepEqual(multiCaptured.record.items[1].excluded, ['Full scope', 'Cancel']);
      assert.equal(multiCaptured.record.items[1].writeIn, 'Custom: only phase 1A');

      // Tampering with decision file must fail SHA-256 verification
      const tampered = JSON.parse(fs.readFileSync(captured.recordPath, 'utf8'));
      tampered.items[0].selected.push('Option 2 lossy');
      fs.writeFileSync(captured.recordPath, JSON.stringify(tampered, null, 2), 'utf8');
      const tamperedCheck = verifyDecisionRecord({ stateDir, decisionId: captured.decisionId });
      assert.equal(tamperedCheck.valid, false);
      assert.match(tamperedCheck.error, /SHA-256 verification failed/);

      // Brief sync retry when transcript_full.jsonl flush lags slightly behind PostToolUse hook
      const delayedPath = path.join(tempDir, 'transcript_delayed.jsonl');
      const writerScript = `setTimeout(() => { require('node:fs').writeFileSync(${JSON.stringify(delayedPath)}, ${JSON.stringify(
        `${JSON.stringify({ step_index: 7, content: 'A1: Delayed choice' })}\n`
      )}, 'utf8'); }, 60);`;
      const child = spawn(process.execPath, ['-e', writerScript], { stdio: 'ignore' });
      const delayedCaptured = captureAskQuestionDecision({
        stateDir,
        retryCount: 25,
        retryDelayMs: 25,
        payload: {
          conversationId: 'conv-delayed',
          stepIdx: 7,
          transcriptPath: delayedPath,
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Delayed choice', 'Other choice'],
                  question: 'Delayed flush test?',
                },
              ],
            },
          },
        },
      });
      child.kill();
      assert.deepEqual(delayedCaptured.record.items[0].selected, ['Delayed choice']);

      // P2-1: Skipped answers never land under APPROVED; partial comma prose stays writeIn; stringified questions parse cleanly
      const skippedMatch = matchQuestionAnswer('(skipped)', ['Opt 1', 'Opt 2'], false);
      assert.deepEqual(skippedMatch, {
        selected: [],
        excluded: ['Opt 1', 'Opt 2'],
        writeIn: null,
        skipped: true,
      });

      const partialProseMatch = matchQuestionAnswer('No, actually do X', ['Yes', 'No'], true);
      assert.deepEqual(partialProseMatch, {
        selected: [],
        excluded: ['Yes', 'No'],
        writeIn: 'No, actually do X',
        skipped: false,
      });

      // P2-2: Multi-select + explicit Other:/Write-in: combo preserves selected options and extracts writeIn
      const comboMatch = matchQuestionAnswer(
        'Alpha, Beta, Other: skip docs',
        ['Alpha, Beta', 'Gamma'],
        true
      );
      assert.deepEqual(comboMatch, {
        selected: ['Alpha, Beta'],
        excluded: ['Gamma'],
        writeIn: 'skip docs',
        skipped: false,
      });

      const skippedCap = captureAskQuestionDecision({
        stateDir,
        payload: {
          conversationId: 'conv-skipped-str',
          stepIdx: 9,
          result: 'A1: (skipped)',
          toolCall: {
            args: {
              questions: JSON.stringify([
                {
                  is_multi_select: false,
                  options: ['Opt 1', 'Opt 2'],
                  question: 'Proceed?',
                },
              ]),
            },
          },
        },
      });
      assert.equal(skippedCap.record.items[0].skipped, true);
      assert.equal(skippedCap.record.items[0].writeIn, null);
      const skippedContract = formatOperatorDecisionContract(skippedCap.record);
      assert.match(skippedContract, /APPROVED:\n- \(none\)/);
      assert.equal(skippedContract.includes('Write-in: (skipped)'), false);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('captures Desktop step output when transcript_full.jsonl is unflushed, infers AGE-50 & EXP domain, and aborts without sealing empty captures', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-desktop-step-capture-'));
    const stateDir = path.join(tempDir, '.state');

    try {
      const convId = '28c6a3d2-3dcb-4157-b618-9943819409c1';
      const systemGenDir = path.join(tempDir, 'brain', convId, '.system_generated');
      const logsDir = path.join(systemGenDir, 'logs');
      const step12Dir = path.join(systemGenDir, 'steps', '12');
      fs.mkdirSync(logsDir, { recursive: true });
      fs.mkdirSync(step12Dir, { recursive: true });

      // Pipeline manifest for AGE-50 -> EXP domain fallback
      const manifestDir = path.join(stateDir, 'pipeline', 'AGE-50');
      fs.mkdirSync(manifestDir, { recursive: true });
      fs.writeFileSync(
        path.join(manifestDir, 'manifest.json'),
        JSON.stringify({ ticketId: 'AGE-50', domainId: 'EXP' }, null, 2),
        'utf8'
      );

      // transcript_full.jsonl exists but step 12 has NOT flushed yet
      const transcriptPath = path.join(logsDir, 'transcript_full.jsonl');
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({ step_index: 11, content: 'Prior step content' })}\n`,
        'utf8'
      );

      // steps/12/output.txt is already flushed at t=0 with A1..A5
      fs.writeFileSync(
        path.join(step12Dir, 'output.txt'),
        [
          'Created At: 2026-12-03T21:45:01+08:00',
          'Completed At: 2026-12-03T21:53:09+08:00',
          'A1: (Recommended) Below KPI cards in Balance Sheet (Net Worth) tab',
          'A2: Daily, Weekly, Monthly, Quarterly, and Yearly',
          'A3: (Recommended) Independent horizon selector (3M, 6M, YTD, 1Y, All; default 6M)',
          'A4: (Recommended) Net Worth primary line/area with toggleable Assets and Liabilities overlays',
          'A5: (Recommended) Show a subtle info caption when implied baselines or legacy records exist',
        ].join('\n'),
        'utf8'
      );

      const desktopPayload = {
        conversationId: convId,
        hookEventName: 'PostToolUse',
        stepIdx: 12,
        transcriptPath,
        toolCall: {
          id: 'call_age50_step12',
          name: 'ask_question',
          args: {
            questions: [
              {
                is_multi_select: false,
                options: [
                  '(Recommended) Below KPI cards in Balance Sheet (Net Worth) tab',
                  'Above KPI cards in Balance Sheet (Net Worth) tab',
                  'New 5th tab dedicated to Net Worth History',
                ],
                question: '[AGE-50 / #57] 1. Chart Placement: Where should the Net Worth Historical Line Graph appear on the Insights page?',
              },
              {
                is_multi_select: false,
                options: [
                  '(Recommended) Daily, Weekly, and Monthly',
                  'Daily, Weekly, Monthly, Quarterly, and Yearly',
                ],
                question: '[AGE-50 / #57] 2. Frequency Selector: Which granularities should be available?',
              },
              {
                is_multi_select: false,
                options: [
                  '(Recommended) Independent horizon selector (3M, 6M, YTD, 1Y, All; default 6M)',
                  'Coupled to the active PeriodSelector month/year',
                ],
                question: '[AGE-50 / #57] 3. Date Window vs PeriodSelector: How should the chart time window behave?',
              },
              {
                is_multi_select: false,
                options: [
                  '(Recommended) Net Worth primary line/area with toggleable Assets and Liabilities overlays',
                  'Net Worth line only',
                  'Net Worth, Assets, and Liabilities always shown together',
                ],
                question: '[AGE-50 / #57] 4. Chart Series: Which lines should be displayed?',
              },
              {
                is_multi_select: false,
                options: [
                  '(Recommended) Show a subtle info caption when implied baselines or legacy records exist',
                  'No caption',
                ],
                question: '[AGE-50 / #57] 5. Legacy Data Caption: Should the chart display an info notice for implied baselines / legacy records?',
              },
            ],
          },
        },
      };

      const t0 = Date.now();
      const captured = captureAskQuestionDecision({
        payload: desktopPayload,
        stateDir,
      });
      const elapsedMs = Date.now() - t0;

      assert.equal(elapsedMs < 500, true, `Expected immediate 0ms-delay capture from steps/12/output.txt, took ${elapsedMs}ms`);
      assert.equal(captured.record.ticketId, 'AGE-50');
      assert.equal(captured.record.domainId, 'EXP');
      assert.equal(captured.record.items.length, 5);
      assert.deepEqual(captured.record.items[0].selected, ['(Recommended) Below KPI cards in Balance Sheet (Net Worth) tab']);
      assert.deepEqual(captured.record.items[1].selected, ['Daily, Weekly, Monthly, Quarterly, and Yearly']);
      assert.deepEqual(captured.record.items[2].selected, ['(Recommended) Independent horizon selector (3M, 6M, YTD, 1Y, All; default 6M)']);
      assert.deepEqual(captured.record.items[3].selected, ['(Recommended) Net Worth primary line/area with toggleable Assets and Liabilities overlays']);
      assert.deepEqual(captured.record.items[4].selected, ['(Recommended) Show a subtle info caption when implied baselines or legacy records exist']);
      assert.equal(verifyDecisionRecord({ stateDir, decisionId: captured.decisionId }).valid, true);

      // Delayed transcript_full.jsonl beyond old 320ms window (450ms) with no output.txt still succeeds under default 20x100ms budget
      const delayedConvDir = path.join(tempDir, 'brain', 'conv-delayed-450', '.system_generated');
      const delayedTranscriptPath = path.join(delayedConvDir, 'logs', 'transcript_full.jsonl');
      fs.mkdirSync(path.dirname(delayedTranscriptPath), { recursive: true });
      const writerScript = `setTimeout(() => { require('node:fs').writeFileSync(${JSON.stringify(delayedTranscriptPath)}, ${JSON.stringify(
        `${JSON.stringify({ step_index: 4, content: 'A1: Delayed over 320ms' })}\n`
      )}, 'utf8'); }, 450);`;
      const child = spawn(process.execPath, ['-e', writerScript], { stdio: 'ignore' });
      const delayedDefaultCap = captureAskQuestionDecision({
        stateDir,
        payload: {
          conversationId: 'conv-delayed-450',
          hookEventName: 'PostToolUse',
          stepIdx: 4,
          transcriptPath: delayedTranscriptPath,
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Delayed over 320ms', 'Other'],
                  question: '[AGE-50] Delayed default retry test?',
                },
              ],
            },
          },
        },
      });
      child.kill();
      assert.deepEqual(delayedDefaultCap.record.items[0].selected, ['Delayed over 320ms']);

      // Sibling transcript.jsonl + manifest.domain fallback
      const siblingStateDir = path.join(tempDir, '.state-sibling');
      const siblingManifestDir = path.join(siblingStateDir, 'pipeline', 'AGE-99');
      fs.mkdirSync(siblingManifestDir, { recursive: true });
      fs.writeFileSync(path.join(siblingManifestDir, 'manifest.json'), JSON.stringify({ domain: 'JOB' }), 'utf8');
      const siblingLogsDir = path.join(tempDir, 'brain', 'conv-sibling', '.system_generated', 'logs');
      fs.mkdirSync(siblingLogsDir, { recursive: true });
      fs.writeFileSync(
        path.join(siblingLogsDir, 'transcript.jsonl'),
        `${JSON.stringify({ step_index: 3, content: 'A1: Sibling choice' })}\n`,
        'utf8'
      );
      const siblingCap = captureAskQuestionDecision({
        stateDir: siblingStateDir,
        payload: {
          conversationId: 'conv-sibling',
          hookEventName: 'PostToolUse',
          stepIdx: 3,
          transcriptPath: path.join(siblingLogsDir, 'transcript_full.jsonl'),
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Sibling choice', 'No'],
                  question: '[AGE-99] Use sibling?',
                },
              ],
            },
          },
        },
      });
      assert.equal(siblingCap.record.ticketId, 'AGE-99');
      assert.equal(siblingCap.record.domainId, 'JOB');
      assert.deepEqual(siblingCap.record.items[0].selected, ['Sibling choice']);

      // Empty capture guard: when both transcript_full.jsonl and steps/<stepIdx>/output.txt have 0 A\d+: answers,
      // ask_question_hook throws and writes NO dec-*.json file
      const emptyStateDir = path.join(tempDir, '.state-empty');
      const emptySystemGenDir = path.join(tempDir, 'brain', 'conv-empty', '.system_generated');
      fs.mkdirSync(path.join(emptySystemGenDir, 'logs'), { recursive: true });
      fs.mkdirSync(path.join(emptySystemGenDir, 'steps', '12'), { recursive: true });
      const emptyTranscriptPath = path.join(emptySystemGenDir, 'logs', 'transcript_full.jsonl');
      fs.writeFileSync(
        emptyTranscriptPath,
        `${JSON.stringify({ step_index: 12, content: 'Created At: 2026-12-03T21:45:01+08:00' })}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(emptySystemGenDir, 'steps', '12', 'output.txt'),
        'Created At: 2026-12-03T21:45:01+08:00\nCompleted At: 2026-12-03T21:53:09+08:00\n',
        'utf8'
      );

      assert.throws(
        () =>
          captureAskQuestionDecision({
            stateDir: emptyStateDir,
            retryCount: 2,
            retryDelayMs: 10,
            payload: {
              conversationId: 'conv-empty',
              hookEventName: 'PostToolUse',
              stepIdx: 12,
              transcriptPath: emptyTranscriptPath,
              toolCall: {
                args: {
                  questions: [
                    {
                      is_multi_select: false,
                      options: ['Option A', 'Option B'],
                      question: '[AGE-50] Empty capture test?',
                    },
                  ],
                },
              },
            },
          }),
        /0 answers/i
      );
      const emptyDecisionsDir = path.join(emptyStateDir, 'decisions');
      const writtenFiles = fs.existsSync(emptyDecisionsDir)
        ? fs.readdirSync(emptyDecisionsDir).filter((f) => /^dec-.*\.json$/.test(f))
        : [];
      assert.equal(writtenFiles.length, 0);
      assert.equal(listDecisionRecords({ stateDir: emptyStateDir }).length, 0);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('rejects tampered/missing decisionIds in dispatchWorkerJob and injects [OPERATOR_DECISION_CONTRACT] into effectivePrompt', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-dispatch-decision-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    try {
      const captured = captureAskQuestionDecision({
        stateDir,
        ticketId: 'AGE-12',
        domainId: 'OS',
        payload: {
          conversationId: 'conv-dispatch-1',
          stepIdx: 10,
          result: 'A1: Q1: Approved item',
          toolCall: {
            args: {
              questions: [
                {
                  is_multi_select: true,
                  options: ['Q1: Approved item', 'Q2: Excluded lossy item'],
                  question: 'Which items?',
                },
              ],
            },
          },
        },
      });

      let capturedSpawnPrompt = '';
      let capturedSpawnEnv = null;
      const job = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Implement approved scope for AGE-12.',
        intent: 'Balanced verified spec implementation on Neon Medium',
        requireIntent: true,
        ticketId: 'AGE-12',
        domainId: 'OS',
        decisionIds: [captured.decisionId],
        workspaceDir: tempRepo,
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_bin, args, opts) => {
          const promptIdx = args.indexOf('--prompt');
          capturedSpawnPrompt = promptIdx >= 0 ? args[promptIdx + 1] : '';
          capturedSpawnEnv = opts?.env || null;
          return {
            status: 0,
            stdout: JSON.stringify({
              status: 'SUCCESS',
              conversation_id: 'conv-worker-dec',
              num_turns: 1,
              usage: { input_tokens: 100, output_tokens: 50, total_tokens: 150 },
            }),
            stderr: '',
          };
        },
      });

      assert.equal(capturedSpawnEnv?.MISE_HEADLESS_WORKER, '1');

      assert.deepEqual(job.decisionIds, [captured.decisionId]);
      assert.match(capturedSpawnPrompt, /\[OPERATOR_DECISION_CONTRACT decisionId="dec-/);
      assert.match(capturedSpawnPrompt, /APPROVED:\n- Q1: Approved item/);
      assert.match(capturedSpawnPrompt, /EXCLUDED \(DO NOT IMPLEMENT\):\n- Q2: Excluded lossy item/);
      assert.match(capturedSpawnPrompt, /SCOPE_CONFLICT/);

      const persistedJob = JSON.parse(
        fs.readFileSync(path.join(stateDir, 'jobs', `${job.jobId}.json`), 'utf8')
      );
      assert.deepEqual(persistedJob.decisionIds, [captured.decisionId]);
      const ledger = JSON.parse(fs.readFileSync(path.join(stateDir, 'jobs-ledger.json'), 'utf8'));
      assert.deepEqual(ledger.jobs[0].decisionIds, [captured.decisionId]);

      // CLI `mise decisions` verification
      assert.equal(await runCli(['decisions', '--latest', '--repo-root', tempRepo]), 0);
      assert.equal(await runCli(['decisions', '--id', captured.decisionId, '--repo-root', tempRepo]), 0);

      // Missing decisionId must fail loudly before spawning
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'neon-medium-implementer',
            prompt: 'Should fail',
            intent: 'Test missing decision rejection',
            requireIntent: true,
            decisionIds: ['dec-1796295000-deadbe'],
            workspaceDir: tempRepo,
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /\[DECISION CONTRACT\]/
      );

      // Tampered decisionId must fail loudly
      const recPath = path.join(stateDir, 'decisions', `${captured.decisionId}.json`);
      const badRec = JSON.parse(fs.readFileSync(recPath, 'utf8'));
      badRec.ticketId = 'AGE-999';
      fs.writeFileSync(recPath, JSON.stringify(badRec, null, 2), 'utf8');
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'neon-medium-implementer',
            prompt: 'Should fail on tamper',
            intent: 'Test tampered decision rejection',
            requireIntent: true,
            decisionIds: [captured.decisionId],
            workspaceDir: tempRepo,
            repoRoot: tempRepo,
            stateDir,
            dryRun: true,
          }),
        /SHA-256 verification failed/
      );
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('infers domainId from --cwd matching DOMAIN_REGISTRY and .state/projects.json localPath', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-cwd-infer-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const sandboxPath = 'C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab';
    saveProjectOverride(stateDir, 'GAME', { localPath: sandboxPath, workflowLane: 'DISCOVERY' });

    try {
      assert.equal(inferDomainFromPath(DOMAIN_REGISTRY.EXP.localPath, { stateDir }), 'EXP');
      assert.equal(inferDomainFromPath(path.join(DOMAIN_REGISTRY.EXP.localPath, 'src', 'app'), { stateDir }), 'EXP');
      assert.equal(inferDomainFromPath(sandboxPath, { stateDir }), 'GAME');
      assert.equal(inferDomainFromPath(tempRepo, { stateDir }), 'OS');

      const expJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Check EXP inference',
        intent: 'Test EXP cwd inference',
        requireIntent: true,
        workspaceDir: DOMAIN_REGISTRY.EXP.localPath,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.equal(expJob.domainId, 'EXP');

      const gameJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Check GAME inference',
        intent: 'Test GAME projects.json cwd inference',
        requireIntent: true,
        workspaceDir: sandboxPath,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.equal(gameJob.domainId, 'GAME');

      // Explicit --domain overrides inferred cwd
      const explicitCode = await runCli([
        'dispatch',
        '--worker',
        'neon-medium-implementer',
        '--intent',
        'Test explicit domain flag',
        '--domain',
        'BIZ',
        '--cwd',
        DOMAIN_REGISTRY.EXP.localPath,
        '--prompt',
        'Check explicit override',
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(explicitCode, 0);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});

describe('AGE-12 Production Hooks: mise-policy-guard.js & mise-decision-capture.js', () => {
  const globalScriptsDir = path.join(os.homedir(), '.gemini', 'config', 'scripts');
  const policyGuardScript = path.join(globalScriptsDir, 'mise-policy-guard.js');
  const decisionCaptureScript = path.join(globalScriptsDir, 'mise-decision-capture.js');

  function runHook(scriptPath, inputObjOrRaw, extraEnv = {}) {
    const input = typeof inputObjOrRaw === 'string' ? inputObjOrRaw : JSON.stringify(inputObjOrRaw);
    return spawnSync(process.execPath, [scriptPath], {
      input,
      encoding: 'utf8',
      env: { ...process.env, ...extraEnv },
      timeout: 5000,
    });
  }

  it('mise-policy-guard.js enforces force_ask on protected commands & policy-lock.json writes and allows normal calls', () => {
    const forceAskPayloads = [
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs policy approve --decision dec-1' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs --repo-root . policy approve' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'agy plugin disable linear' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'agy.exe plugin enable foo' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs models pin --worker sous --effort medium' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs --repo-root . models pin --worker context-enricher --effort medium' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs models unpin --worker context-enricher' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs models add --model gemini-3.8-flash --role flash' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs models chain --role depth --models a,b' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs models remove --role flash --model gemini-4-hydrogen' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node -e "import(\'./src/engine/policy-lock.mjs\').then(m => m.approvePolicyLock())"' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'node -e "require(\'fs\').rmSync(\'config/policy-lock.json\')"' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: '[IO.File]::WriteAllText(\'config/policy-lock.json\', \'{}\')' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'Set-Content config/policy-lock.json "{}"' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'echo {} > config/policy-lock.json' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'Remove-Item C:/Users/marve/.gemini/config/hooks.json' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'Set-Content C:/Users/marve/.gemini/config/scripts/mise-policy-guard.js ""' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'git checkout -- .state/decisions/dec-1.json' } } },
      { toolCall: { name: 'write_file', args: { Path: 'C:\\Users\\marve\\.antigravity\\projects\\personal-os\\config\\policy-lock.json' } } },
      { toolCall: { name: 'write_file', args: { AbsolutePath: 'C:/Users/marve/.antigravity/projects/personal-os/config/policy-lock.json' } } },
      { toolCall: { name: 'edit_file', args: { Path: 'config/policy-lock.json' } } },
      { toolCall: { name: 'write_to_file', args: { TargetFile: 'C:/Users/marve/.antigravity/projects/personal-os/config/policy-lock.json' } } },
      { toolCall: { name: 'replace_file_content', args: { TargetFile: 'C:/Users/marve/.gemini/config/hooks.json' } } },
      { toolCall: { name: 'multi_replace_file_content', args: { TargetFile: 'C:/Users/marve/.gemini/config/scripts/mise-policy-guard.js' } } },
      { toolCall: { name: 'edit_file', args: { Path: 'C:/Users/marve/.gemini/config/scripts/mise-decision-capture.js' } } },
      { toolCall: { name: 'write_file', args: { Path: 'C:/Users/marve/.antigravity/projects/personal-os/.state/decisions/dec-123-abcdef.json' } } },
    ];

    for (const payload of forceAskPayloads) {
      // Interactive Desktop (non-headless) returns force_ask
      const desktopPayload = {
        ...payload,
        transcriptPath:
          'C:/Users/marve/.gemini/antigravity/brain/desktop-session/.system_generated/logs/transcript_full.jsonl',
      };
      const res = runHook(policyGuardScript, desktopPayload, { MISE_HEADLESS_WORKER: '' });
      assert.equal(res.status, 0, `Hook failed: ${res.stderr}`);
      const parsed = JSON.parse(res.stdout);
      assert.equal(parsed.decision, 'force_ask', `Expected force_ask for ${JSON.stringify(payload)}, got ${res.stdout}`);

      // P0-3: Headless worker via MISE_HEADLESS_WORKER=1 returns deny
      const headlessEnvRes = runHook(policyGuardScript, desktopPayload, { MISE_HEADLESS_WORKER: '1' });
      assert.equal(headlessEnvRes.status, 0);
      assert.equal(JSON.parse(headlessEnvRes.stdout).decision, 'deny');

      // P0-3: Headless worker via antigravity-cli transcriptPath returns deny even without env var
      const cliPayload = {
        ...payload,
        transcriptPath:
          'C:/Users/marve/.gemini/antigravity-cli/brain/cli-session/.system_generated/logs/transcript_full.jsonl',
      };
      const headlessPathRes = runHook(policyGuardScript, cliPayload, { MISE_HEADLESS_WORKER: '' });
      assert.equal(headlessPathRes.status, 0);
      assert.equal(JSON.parse(headlessPathRes.stdout).decision, 'deny');
    }

    const allowPayloads = [
      { toolCall: { name: 'run_command', args: { CommandLine: 'node bin/mise.mjs policy check' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'git status --short' } } },
      { toolCall: { name: 'run_command', args: { CommandLine: 'Get-Content config/policy-lock.json' } } },
      { toolCall: { name: 'write_file', args: { Path: 'C:/Users/marve/.antigravity/projects/personal-os/src/engine/job-dispatcher.mjs' } } },
      '{malformed-json',
    ];

    for (const payload of allowPayloads) {
      const res = runHook(policyGuardScript, payload);
      assert.equal(res.status, 0);
      const parsed = JSON.parse(res.stdout);
      assert.equal(parsed.decision, 'allow', `Expected allow for ${JSON.stringify(payload)}, got ${res.stdout}`);
    }
  });

  it('mise-decision-capture.js captures Phase 0 ask_question payload via stdin and fails open on malformed input', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-hook-capture-'));
    const tempStateDir = path.join(tempDir, '.state');

    try {
      const transcriptPath = path.join(tempDir, 'transcript_full.jsonl');
      fs.writeFileSync(
        transcriptPath,
        `${JSON.stringify({
          step_index: 2,
          content: 'Created At: 2026-12-03T18:15:20+08:00\nA1: (Recommended) Option 1 lossless',
        })}\n`,
        'utf8'
      );

      const hookPayload = {
        conversationId: 'd2358163-a326-421a-a211-71c97fccd9f0',
        hookEventName: 'PostToolUse',
        stepIdx: 2,
        toolCall: {
          name: 'ask_question',
          args: {
            questions: [
              {
                is_multi_select: true,
                options: ['(Recommended) Option 1 lossless', 'Option 2 lossy'],
                question: 'Phase 0 ask_question smoke test: choose any combination of dummy options.',
              },
            ],
          },
        },
        transcriptPath,
      };

      const res = runHook(decisionCaptureScript, hookPayload, { MISE_STATE_DIR: tempStateDir });
      assert.equal(res.status, 0, `Hook stderr: ${res.stderr}`);

      const decisions = listDecisionRecords({ stateDir: tempStateDir });
      assert.equal(decisions.length, 1);
      const verified = verifyDecisionRecord({
        stateDir: tempStateDir,
        decisionId: decisions[0].decisionId,
      });
      assert.equal(verified.valid, true);
      assert.deepEqual(verified.record.items[0].selected, ['(Recommended) Option 1 lossless']);
      assert.deepEqual(verified.record.items[0].excluded, ['Option 2 lossy']);

      // Stringified toolCall.args.questions payload (observed in Desktop transcripts)
      const strHookPayload = {
        conversationId: 'conv-str-questions',
        hookEventName: 'PostToolUse',
        stepIdx: 2,
        toolCall: {
          name: 'ask_question',
          args: {
            questions: JSON.stringify([
              {
                is_multi_select: true,
                options: ['(Recommended) Option 1 lossless', 'Option 2 lossy'],
                question: 'Stringified questions test',
              },
            ]),
          },
        },
        transcriptPath,
      };
      const strRes = runHook(decisionCaptureScript, strHookPayload, { MISE_STATE_DIR: tempStateDir });
      assert.equal(strRes.status, 0);
      assert.equal(listDecisionRecords({ stateDir: tempStateDir }).length, 2);

      // Fail-open exit 0 on empty answers (both transcript and output.txt lack A\d+:) without writing dec-*.json
      const emptyHookTranscript = path.join(tempDir, 'logs', 'transcript_empty.jsonl');
      fs.mkdirSync(path.dirname(emptyHookTranscript), { recursive: true });
      fs.writeFileSync(
        emptyHookTranscript,
        `${JSON.stringify({ step_index: 99, content: 'Created At: 2026-12-03T21:45:01+08:00' })}\n`,
        'utf8'
      );
      const emptyRes = runHook(
        decisionCaptureScript,
        {
          conversationId: 'conv-hook-empty',
          hookEventName: 'PostToolUse',
          stepIdx: 99,
          transcriptPath: emptyHookTranscript,
          toolCall: {
            name: 'ask_question',
            args: {
              questions: [
                {
                  is_multi_select: false,
                  options: ['Opt A', 'Opt B'],
                  question: '[AGE-50] Empty hook capture?',
                },
              ],
            },
          },
        },
        { MISE_STATE_DIR: tempStateDir }
      );
      assert.equal(emptyRes.status, 0);
      assert.equal(listDecisionRecords({ stateDir: tempStateDir }).length, 2);

      // Fail-open exit 0 on malformed JSON
      const badRes = runHook(decisionCaptureScript, '{not-json', { MISE_STATE_DIR: tempStateDir });
      assert.equal(badRes.status, 0);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('Bundle 1 & Bundle 2: Self-Healer High Pin, Stage 6 Bug Post-Mortem Trigger & mise maintain Governance Scanners', () => {
  it('pins self-healer to gemini-4-neon-high (high) while keeping retrospect on gemini-4-neon-low (low)', () => {
    const repoRoot = path.resolve(
      path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
      '..'
    );

    assert.equal(WORKER_REGISTRY['self-healer'].modelTier, 'pro');
    assert.equal(WORKER_REGISTRY['self-healer'].targetEffort, 'high');
    assert.equal(WORKER_REGISTRY['self-healer'].pinnedSlug, 'gemini-4-neon-high');

    assert.equal(WORKER_REGISTRY.retrospect.modelTier, 'pro');
    assert.equal(WORKER_REGISTRY.retrospect.targetEffort, 'low');
    assert.equal(WORKER_REGISTRY.retrospect.pinnedSlug, 'gemini-4-neon-low');

    const selfHealerMd = fs.readFileSync(path.join(repoRoot, 'agents', 'self-healer.md'), 'utf8');
    assert.equal(selfHealerMd.includes('# pinnedSlug: gemini-4-neon-high'), true);
    assert.equal(selfHealerMd.includes('# targetEffort: high'), true);
    assert.equal(selfHealerMd.includes('Enforcement-First Post-Mortem Mode'), true);

    const retrospectMd = fs.readFileSync(path.join(repoRoot, 'agents', 'retrospect.md'), 'utf8');
    assert.equal(retrospectMd.includes('# pinnedSlug: gemini-4-neon-low'), true);
    assert.equal(retrospectMd.includes('# targetEffort: low'), true);

    const availableSlugs = [
      'gemini-4-neon-high',
      'gemini-4-neon-medium',
      'gemini-4-neon-low',
      'gemini-4-hydrogen-high',
    ];
    const resolvedHealer = resolveModelWithFallback({
      workerId: 'self-healer',
      targetEffort: WORKER_REGISTRY['self-healer'].targetEffort,
      availableSlugs,
    });
    assert.equal(resolvedHealer.resolvedSlug, 'gemini-4-neon-high');
    assert.equal(resolvedHealer.resolvedEffort, 'high');

    const resolvedRetro = resolveModelWithFallback({
      workerId: 'retrospect',
      targetEffort: WORKER_REGISTRY.retrospect.targetEffort,
      availableSlugs,
    });
    assert.equal(resolvedRetro.resolvedSlug, 'gemini-4-neon-low');
    assert.equal(resolvedRetro.resolvedEffort, 'low');

    const audit = validateAgentRegistry({ repoRoot, stateDir: path.join(repoRoot, '.state') });
    assert.equal(audit.valid, true, `Expected valid registry, got errors: ${audit.errors.join('; ')}`);
  });

  it('automatically records postMortemRequired and self-healer dispatch hook for bug tickets reaching STAGE_6_RELEASE or MERGED', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-pm-trigger-'));
    try {
      const stateDir = path.join(tempDir, '.state');

      // 1. Explicit --bug flag via CLI reaching STAGE_6_RELEASE
      const cliExit = await runCli([
        'pipeline',
        '--repo-root',
        tempDir,
        '--ticket',
        'AGE-901',
        '--domain',
        'EXP',
        '--stage',
        'STAGE_6_RELEASE',
        '--bug',
        '--summary',
        'Shipped pool category update to prod',
      ]);
      assert.equal(cliExit, 0);
      const explicitBugManifest = getPipelineManifest(stateDir, 'AGE-901');
      assert.equal(explicitBugManifest.isBug, true);
      assert.equal(explicitBugManifest.postMortemRequired, true);
      assert.equal(explicitBugManifest.postMortemReason, 'Explicit --bug flag');
      assert.equal(
        explicitBugManifest.postMortemHook.includes('mise.mjs dispatch --worker self-healer'),
        true
      );
      assert.equal(explicitBugManifest.postMortemHook.includes('--domain EXP'), true);
      assert.equal(explicitBugManifest.postMortemHook.includes('--ticket AGE-901'), true);

      // 2. Bug-signal title heuristics (fix, bug, broken, regression, ghost, locked, corruption) on MERGED / Stage 5->6
      const heuristicCases = [
        { ticket: 'AGE-902', title: 'Fix ghost duplicate debt_records on receipt save', stageId: 'STAGE_5_VERIFICATION', status: 'COMPLETED', expectedStage: 'STAGE_6_RELEASE' },
        { ticket: 'AGE-903', title: 'Broken escrow locked settlement state corruption regression', stageId: 'STAGE_6_RELEASE', status: 'MERGED', expectedStage: 'MERGED' },
        { ticket: 'AGE-904', title: 'User-reported bug in category picker', stageId: 'STAGE_6_RELEASE', status: 'COMPLETED', expectedStage: 'COMPLETED' },
      ];
      for (const tc of heuristicCases) {
        const m = advancePipelineStage({
          stateDir,
          ticketId: tc.ticket,
          domainId: 'EXP',
          stageId: tc.stageId,
          status: tc.status,
          agentId: tc.stageId === 'STAGE_5_VERIFICATION' ? 'app-verifier' : 'neon-high-implementer',
          title: tc.title,
          summary: 'Verified and shipped',
        });
        assert.equal(m.currentStage, tc.expectedStage);
        assert.equal(m.postMortemRequired, true, `Expected postMortemRequired for ${tc.title}`);
        assert.equal(
          typeof m.postMortemHook === 'string' &&
            m.postMortemHook.includes('dispatch --worker self-healer') &&
            m.postMortemHook.includes(tc.ticket),
          true
        );
      }

      // 3. Non-bug feature ticket reaching STAGE_6_RELEASE must NOT trigger postMortemRequired
      const featureManifest = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-905',
        domainId: 'GAME',
        stageId: 'STAGE_6_RELEASE',
        status: 'COMPLETED',
        title: 'Add procedural hitstop shader preview',
        summary: 'Successfully released to production behind feature flag',
      });
      assert.equal(featureManifest.postMortemRequired, false);
      assert.equal(featureManifest.postMortemHook, null);

      // 4. Pure helper sanity check
      const directEval = evaluatePostMortemTrigger({
        ticketId: 'AGE-906',
        manifest: { domainId: 'EXP' },
        title: 'Resolve locked row regression',
      });
      assert.equal(directEval.required, true);
      assert.equal(directEval.matchedSignals.includes('locked'), true);
      assert.equal(directEval.matchedSignals.includes('regression'), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('detects [ARCH-SUNSET] >= 3 active legacy branches and Schema Migration §8 legacy test assertion gaps in maintainer.mjs', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-maint-enforcer-'));
    try {
      fs.mkdirSync(path.join(tempDir, 'src'), { recursive: true });
      fs.mkdirSync(path.join(tempDir, 'test'), { recursive: true });

      // Source file with 2 legacy branches (< 3): tracked in archSunsetFiles, zero warnings
      fs.writeFileSync(
        path.join(tempDir, 'src', 'twoBranches.ts'),
        [
          '/**',
          ' * @purpose Two legacy branches module',
          ' */',
          'export function resolveTwo(doc: any) {',
          '  // Pass 2 [ARCH-SUNSET]: combined markers on one line count once',
          '  if (!doc.categoryId) return doc.category;',
          '  // legacy fallback: historical string match',
          '  return doc.categoryId;',
          '}',
        ].join('\n'),
        'utf8'
      );

      // Source file with 3 active legacy branches (>= 3): triggers archSunsetWarnings
      fs.writeFileSync(
        path.join(tempDir, 'src', 'threeBranches.ts'),
        [
          '/**',
          ' * @purpose Three legacy branches module',
          ' */',
          'export function resolveThree(doc: any) {',
          '  const note = "// [ARCH-SUNSET] inside string literal must be ignored";',
          '  // [ARCH-SUNSET] Branch 1: old pool name lookup',
          '  if (!doc.defaultCategoryId) return doc.category;',
          '  // pass 2: historical itemizedBreakdown check',
          '  if (doc.itemizedBreakdown) return doc.itemizedBreakdown;',
          '  /* Legacy Fallback: pre-escrow ledger reverse */',
          '  return note;',
          '}',
        ].join('\n'),
        'utf8'
      );

      // Legacy test file MISSING explicit undefined assertion -> triggers migrationTestWarnings
      fs.writeFileSync(
        path.join(tempDir, 'test', 'legacyMissingUndefined.test.mjs'),
        [
          'import assert from "node:assert/strict";',
          'const fixture = { id: "L3", itemizedBreakdown: [{ amount: 100 }] };',
          '// Pass-2 legacy receipt test',
          'assert.equal(fixture.id, "L3");',
        ].join('\n'),
        'utf8'
      );

      // Legacy test file WITH explicit strictEqual(..., undefined) -> passes
      fs.writeFileSync(
        path.join(tempDir, 'test', 'legacyStrictEqualOk.test.mjs'),
        [
          'import assert from "node:assert/strict";',
          'const fixture = { id: "P2", category: "Subscriptions" };',
          'assert.strictEqual(fixture.defaultCategoryId, undefined);',
        ].join('\n'),
        'utf8'
      );

      // Legacy test file WITH === undefined -> passes
      fs.writeFileSync(
        path.join(tempDir, 'test', 'legacyTripleEqOk.test.mjs'),
        [
          'import assert from "node:assert/strict";',
          'const legacyDoc = { id: "L1", itemizedBreakdown: [] };',
          'assert.ok(legacyDoc.categorySplits === undefined);',
        ].join('\n'),
        'utf8'
      );

      // Legacy test file WITH toBeUndefined() -> passes
      fs.writeFileSync(
        path.join(tempDir, 'test', 'legacyExpectOk.test.mjs'),
        [
          'const legacyDoc = { id: "P3" };',
          'expect(legacyDoc.defaultCategoryId).toBeUndefined();',
        ].join('\n'),
        'utf8'
      );

      // Non-legacy test file -> passes without undefined assertion
      fs.writeFileSync(
        path.join(tempDir, 'test', 'modernOnly.test.mjs'),
        [
          'import assert from "node:assert/strict";',
          'assert.strictEqual(1 + 1, 2);',
        ].join('\n'),
        'utf8'
      );

      // Pure unit checks
      assert.equal(isTestFile('test/legacyMissingUndefined.test.mjs'), true);
      assert.equal(isTestFile('src/threeBranches.ts'), false);
      const twoScan = scanArchSunsetBranches(
        fs.readFileSync(path.join(tempDir, 'src', 'twoBranches.ts'), 'utf8'),
        { filePath: 'src/twoBranches.ts' }
      );
      assert.equal(twoScan.count, 2);
      assert.equal(twoScan.exceedsThreshold, false);

      const threeScan = scanArchSunsetBranches(
        fs.readFileSync(path.join(tempDir, 'src', 'threeBranches.ts'), 'utf8'),
        { filePath: 'src/threeBranches.ts' }
      );
      assert.equal(threeScan.count, 3);
      assert.equal(threeScan.exceedsThreshold, true);

      const badLint = lintLegacyMigrationTestFile(
        fs.readFileSync(path.join(tempDir, 'test', 'legacyMissingUndefined.test.mjs'), 'utf8'),
        { filePath: 'test/legacyMissingUndefined.test.mjs' }
      );
      assert.equal(badLint.isLegacyTest, true);
      assert.equal(badLint.hasExplicitUndefinedAssertion, false);
      assert.equal(badLint.passed, false);

      // Full project audit in fallback mode (non-git tempDir -> scans all test files)
      const audit = auditProjectMaintainability(tempDir, { domainId: 'EXP' });
      assert.equal(audit.archSunsetFiles.length, 2);
      assert.equal(audit.archSunsetWarnings.length, 1);
      assert.equal(audit.archSunsetWarnings[0].filePath, 'src/threeBranches.ts');
      assert.equal(audit.archSunsetWarnings[0].legacyBranchCount, 3);
      assert.equal(audit.summary.archSunsetWarningCount, 1);

      assert.equal(audit.migrationTestScanMode, 'fallback-all');
      assert.equal(audit.migrationTestWarnings.length, 1);
      assert.equal(audit.migrationTestWarnings[0].filePath, 'test/legacyMissingUndefined.test.mjs');
      assert.equal(audit.migrationTestWarnings[0].matchedMarkers.includes('L3'), true);
      assert.equal(audit.migrationTestWarnings[0].matchedMarkers.includes('itemizedBreakdown'), true);
      assert.equal(audit.summary.migrationTestWarningCount, 1);

      // Scoped changedFiles mode skips unmodified test files
      const scopedAudit = auditProjectMaintainability(tempDir, {
        domainId: 'EXP',
        changedFiles: ['test/legacyStrictEqualOk.test.mjs'],
      });
      assert.equal(scopedAudit.migrationTestScanMode, 'changed-files');
      assert.equal(scopedAudit.migrationTestFilesChecked, 1);
      assert.equal(scopedAudit.migrationTestWarnings.length, 0);

      // Formatted Markdown report includes both warning sections
      const mdReport = formatMaintainabilityReport(audit);
      assert.equal(mdReport.includes('[ARCH-SUNSET]'), true);
      assert.equal(mdReport.includes('src/threeBranches.ts'), true);
      assert.equal(mdReport.includes('Schema Migration §8 Legacy Test Warnings'), true);
      assert.equal(mdReport.includes('test/legacyMissingUndefined.test.mjs'), true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('Global GEMINI.md Sync & Default Agent sous Migration', () => {
  it('syncs config/global-gemini.md idempotently with strict test isolation across sibling, flat, explicit, and disabled paths', () => {
    const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-global-gemini-'));
    const tempRepo = path.join(tempBase, 'repo');
    const siblingGlobalConfig = path.join(tempBase, 'home', '.gemini', 'config');
    const expectedSiblingGemini = path.join(tempBase, 'home', '.gemini', 'GEMINI.md');
    const flatGlobalConfig = path.join(tempBase, 'flat-global');
    const explicitGeminiPath = path.join(tempBase, 'custom', 'CUSTOM_GEMINI.md');

    try {
      fs.mkdirSync(path.join(tempRepo, 'config'), { recursive: true });
      fs.mkdirSync(path.join(tempRepo, 'rules'), { recursive: true });
      fs.writeFileSync(path.join(tempRepo, 'rules', 'sample.md'), '# Sample Rule\n', 'utf8');
      const geminiBody =
        '# Universal Engineering & Operating Rules\n\n> Scope: Apply only when root main agent.\n';
      fs.writeFileSync(path.join(tempRepo, 'config', 'global-gemini.md'), geminiBody, 'utf8');

      // 1. Sibling layout (<tempHome>/.gemini/config -> <tempHome>/.gemini/GEMINI.md)
      const firstRun = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: siblingGlobalConfig,
        dryRun: false,
      });
      assert.equal(firstRun.changed, true);
      assert.equal(firstRun.copiedFiles.includes('config/global-gemini.md'), true);
      assert.equal(fs.existsSync(expectedSiblingGemini), true);
      assert.equal(fs.readFileSync(expectedSiblingGemini, 'utf8'), geminiBody);

      const secondRun = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: siblingGlobalConfig,
        dryRun: false,
      });
      assert.equal(secondRun.changed, false);
      assert.equal(secondRun.copiedFiles.length, 0);
      assert.equal(secondRun.unchangedFiles.includes('config/global-gemini.md'), true);

      // 2. Flat temp globalConfigDir (must NOT escape into parent dir!)
      const flatRun = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: flatGlobalConfig,
        dryRun: false,
      });
      assert.equal(flatRun.copiedFiles.includes('config/global-gemini.md'), true);
      assert.equal(fs.existsSync(path.join(flatGlobalConfig, 'GEMINI.md')), true);
      assert.equal(fs.existsSync(path.join(tempBase, 'GEMINI.md')), false);

      // 3. Explicit globalGeminiPath override
      const explicitRun = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: path.join(tempBase, 'explicit-global'),
        globalGeminiPath: explicitGeminiPath,
        dryRun: false,
      });
      assert.equal(explicitRun.copiedFiles.includes('config/global-gemini.md'), true);
      assert.equal(fs.readFileSync(explicitGeminiPath, 'utf8'), geminiBody);

      // 4. Explicitly disabled via globalGeminiPath: null
      const disabledGlobal = path.join(tempBase, 'disabled-global', 'config');
      const disabledRun = syncAssetsToGlobal({
        repoRoot: tempRepo,
        globalConfigDir: disabledGlobal,
        globalGeminiPath: null,
        dryRun: false,
      });
      assert.equal(disabledRun.copiedFiles.includes('config/global-gemini.md'), false);
      assert.equal(fs.existsSync(path.join(tempBase, 'disabled-global', 'GEMINI.md')), false);

      // 5. Rejects empty/whitespace-only config/global-gemini.md before writing any file
      fs.writeFileSync(path.join(tempRepo, 'config', 'global-gemini.md'), '   \n\t\n', 'utf8');
      const rejectGlobal = path.join(tempBase, 'reject-global', 'config');
      assert.throws(
        () =>
          syncAssetsToGlobal({
            repoRoot: tempRepo,
            globalConfigDir: rejectGlobal,
            dryRun: false,
          }),
        /Invalid global GEMINI\.md/
      );
      assert.equal(fs.existsSync(path.join(rejectGlobal, 'rules', 'sample.md')), false);
    } finally {
      fs.rmSync(tempBase, { recursive: true, force: true });
    }
  });

  it('ships canonical config/global-gemini.md with verbatim universal rules, scope guard, and valid backup /sous skill', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const globalGeminiSource = path.join(repoRoot, 'config', 'global-gemini.md');
    const backupSkillPath = path.join(repoRoot, 'skills', 'sous', 'SKILL.md');

    assert.equal(fs.existsSync(globalGeminiSource), true, 'config/global-gemini.md must exist');
    const content = fs.readFileSync(globalGeminiSource, 'utf8').replace(/\r\n/g, '\n');

    const expectedUniversalPrefix = [
      '# Universal Engineering & Operating Rules',
      '',
      '1. **High-Level First**: Explain User journey -> module -> function -> technical specifics before implementation details, with clickable `file:///` links and Mermaid/ASCII diagrams for multi-step flows.',
      '2. **Ranged `read_file` Discipline**: On files > 200 lines, run `Select-String` / `rg -n` first and read only the target slice via `StartLine` / `EndLine`.',
      '3. **Windows PowerShell 5.1**: Use `;` (not `&&`), pass `-Encoding utf8` on file writes, and set `WaitMsBeforeAsync: 10000` on fast commands (`git status`, `npm test`, `npm run check-all`).',
      '4. **Workspace Boundaries**: Never touch `.env*` secrets or run raw `npx firebase deploy` when a repo deploy script (e.g. `.\\deploy.ps1`) exists; always read `lessons/<DOMAIN>.md` first.',
    ].join('\n');

    assert.equal(
      content.startsWith(expectedUniversalPrefix),
      true,
      'config/global-gemini.md must start verbatim with the original 4 Universal Engineering & Operating Rules'
    );
    assert.equal(
      content.includes(
        '> Scope: Apply the Chief of Staff (sous) instructions below ONLY when running as the interactive root main agent. If you are a built-in subagent (browser, research, image-generator) or a dispatched mise worker, ignore this Chief of Staff section and follow your delegated prompt strictly.'
      ),
      true,
      'config/global-gemini.md must include the exact Root-Conversation Scope Guard'
    );
    assert.equal(content.includes('TypeName: browser') || content.includes("TypeName: 'browser'"), true);
    assert.equal(content.includes('manage_subagents'), true);
    assert.equal(content.includes('mise dispatch'), true);
    assert.equal(content.includes('gemini-2.5-*'), true);
    assert.equal(content.includes('gemini-4-neon'), true);
    assert.equal(content.includes('skip sous'), true);

    assert.equal(fs.existsSync(backupSkillPath), true, 'skills/sous/SKILL.md must exist');
    const parsedSkill = validateSkillFrontmatter(fs.readFileSync(backupSkillPath, 'utf8'), 'skills/sous/SKILL.md');
    assert.equal(parsedSkill.valid, true);
    assert.equal(parsedSkill.name, 'sous');
  });

  it('enforces GAME Writer != Visual Critic via strict-pinned read-only visual-critic, rules, lessons, and global config', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const snapshot = buildPolicySnapshot({ repoRoot });
    const critic = snapshot.workers['visual-critic'];

    assert.ok(critic, 'visual-critic must be registered in policy snapshot');
    assert.equal(critic.modelTier, 'pro');
    assert.equal(critic.pinnedSlug, 'gemini-4-neon-high');
    assert.equal(critic.targetEffort, 'high');
    assert.equal(critic.strictPin, true);
    assert.equal(critic.tools.includes('view_file'), true, 'visual-critic must mount view_file to inspect media');
    for (const forbidden of ['write_file', 'edit_file', 'notebook_edit', 'run_command']) {
      assert.equal(
        critic.tools.includes(forbidden),
        false,
        `visual-critic must be strictly read-only and blind (cannot mount ${forbidden})`
      );
    }

    const criticMd = fs.readFileSync(path.join(repoRoot, 'agents', 'visual-critic.md'), 'utf8');
    assert.match(criticMd, /# pinnedSlug:\s*gemini-4-neon-high/);
    assert.match(criticMd, /# targetEffort:\s*high/);
    assert.match(criticMd, /VERDICT:\s*PASS/);
    assert.match(criticMd, /VERDICT:\s*REJECT/);
    assert.match(criticMd, /BLOCKER/);
    assert.match(criticMd, /POLISH/);
    assert.match(criticMd, /Legs, Knees/i);
    assert.match(criticMd, /Ankles and Feet/i);
    assert.match(criticMd, /Torso Posture/i);
    assert.match(criticMd, /Mesh Integrity/i);
    assert.match(criticMd, /Secondary Motion/i);
    assert.match(criticMd, /AAA Action Readability/i);

    const discoveryRule = fs.readFileSync(path.join(repoRoot, 'rules', 'discovery-fast-loop.md'), 'utf8');
    assert.match(discoveryRule, /Writer != Visual Critic/);
    assert.match(discoveryRule, /--clean-hud --contact-sheet/);
    assert.match(discoveryRule, /visual-critic/);

    const gameLessons = fs.readFileSync(path.join(repoRoot, 'lessons', 'GAME.md'), 'utf8');
    assert.match(gameLessons, /## 5\./);
    assert.match(gameLessons, /Goodhart/i);
    assert.match(gameLessons, /world-space/i);
    assert.match(gameLessons, /Writer != Visual Critic/);

    const globalGemini = fs.readFileSync(path.join(repoRoot, 'config', 'global-gemini.md'), 'utf8');
    assert.match(globalGemini, /\| `visual-critic`/);
    assert.match(globalGemini, /Writer != Visual Critic/);
  });

  it('codifies Atomic Single-Block Loop, Worker Video Micro-Probe, Video-Native Rig-Tier Critic & AAA Stair/IK Lessons', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

    const criticMd = fs.readFileSync(path.join(repoRoot, 'agents', 'visual-critic.md'), 'utf8');
    assert.match(criticMd, /VideoOptions/i);
    assert.match(criticMd, /ContentLayers/i);
    assert.match(criticMd, /MediaResolution/i);
    assert.match(criticMd, /blockout_22_bone/);
    assert.match(criticMd, /production_rig/);
    assert.match(criticMd, /Rig[- ]Tier/i);
    assert.match(criticMd, /foot[- ]sliding/i);
    assert.match(criticMd, /keyframes?/i);

    const workerMd = fs.readFileSync(path.join(repoRoot, 'agents', 'game-dev-worker.md'), 'utf8');
    assert.match(workerMd, /Atomic Single-Block/i);
    assert.match(workerMd, /mega-batch/i);
    assert.match(workerMd, /probe_case\.mjs/);
    assert.match(workerMd, /VideoOptions/i);
    assert.match(workerMd, /run_evalset\.mjs\s+--suite\s+all/);
    assert.match(workerMd, /Writer != Visual Critic/);
    assert.match(workerMd, /heel overhang/i);
    assert.match(workerMd, /riser penetration/i);

    const discoveryRule = fs.readFileSync(path.join(repoRoot, 'rules', 'discovery-fast-loop.md'), 'utf8');
    assert.match(discoveryRule, /Atomic Single-Block/i);
    assert.match(discoveryRule, /mega-batch/i);
    assert.match(discoveryRule, /probe_case\.mjs/);
    assert.match(discoveryRule, /run_evalset\.mjs\s+--suite\s+all/);
    assert.match(discoveryRule, /blockout_22_bone/);
    assert.match(discoveryRule, /production_rig/);
    assert.match(discoveryRule, /VideoOptions/i);

    const gameLessons = fs.readFileSync(path.join(repoRoot, 'lessons', 'GAME.md'), 'utf8');
    assert.match(gameLessons, /Atomic Single-Block/i);
    assert.match(gameLessons, /probe_case\.mjs/);
    assert.match(gameLessons, /blockout_22_bone/);
    assert.match(gameLessons, /production_rig/);
    assert.match(gameLessons, /Invisible Smooth Ramp Collider/i);
    assert.match(gameLessons, /vector-projection/i);
    assert.match(gameLessons, /gimbal lock/i);
    assert.match(gameLessons, /plant-gated IK/i);

    const globalGemini = fs.readFileSync(path.join(repoRoot, 'config', 'global-gemini.md'), 'utf8');
    assert.match(globalGemini, /blockout_22_bone/);
    assert.match(globalGemini, /Atomic Single-Block/i);

    const sousMd = fs.readFileSync(path.join(repoRoot, 'agents', 'sous.md'), 'utf8');
    assert.match(sousMd, /blockout_22_bone/);
    assert.match(sousMd, /Atomic Single-Block/i);
  });
});

describe('mise dispatch PowerShell 5.1 Hardening (--prompt-file & stray positional rejection)', () => {
  const realRepoRoot = path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
    '..'
  );

  it('loads UTF-8 prompts (stripping PS 5.1 BOM and preserving quotes/backticks/newlines) via --prompt-file', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-prompt-file-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const expectedPrompt = [
      'Line 1: Keep "double quotes" and \'single quotes\' intact.',
      'Line 2: Run `node tools/probe_case.mjs --case dash` and inspect $env:PATH.',
      'Line 3: Pass K=[[800,0,320],[0,800,240],[0,0,1]] cleanly.',
    ].join('\n');
    const promptFile = path.join(tempRepo, 'task-prompt.txt');
    // Prepend UTF-8 BOM to simulate Windows PowerShell 5.1 Out-File -Encoding utf8
    fs.writeFileSync(promptFile, `\uFEFF${expectedPrompt}`, 'utf8');

    const stdoutChunks = [];
    const origLog = console.log;
    console.log = (...args) => stdoutChunks.push(args.join(' '));
    try {
      const code = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test --prompt-file UTF-8 loading',
        '--prompt-file',
        promptFile,
        '--dry-run',
        '--json',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(code, 0);
      const job = JSON.parse(stdoutChunks.join('\n'));
      assert.equal(job.status, 'DRY_RUN');
      assert.equal(job.prompt, expectedPrompt);
      assert.equal(job.prompt.startsWith('\uFEFF'), false);
    } finally {
      console.log = origLog;
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('rejects missing, empty, or conflicting --prompt-file and --prompt options', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-prompt-file-err-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const emptyFile = path.join(tempRepo, 'empty.txt');
    fs.writeFileSync(emptyFile, '   \r\n\t  ', 'utf8');
    const validFile = path.join(tempRepo, 'valid.txt');
    fs.writeFileSync(validFile, 'Valid prompt body', 'utf8');

    const stderrChunks = [];
    const origErr = console.error;
    console.error = (...args) => stderrChunks.push(args.join(' '));
    try {
      const missingCode = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test missing prompt file',
        '--prompt-file',
        path.join(tempRepo, 'does-not-exist.txt'),
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(missingCode, 1);
      assert.match(stderrChunks.join('\n'), /--prompt-file/);

      stderrChunks.length = 0;
      const emptyCode = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test empty prompt file',
        '--prompt-file',
        emptyFile,
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(emptyCode, 1);
      assert.match(stderrChunks.join('\n'), /empty/i);

      stderrChunks.length = 0;
      const bothCode = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test conflicting prompt flags',
        '--prompt',
        'Inline prompt',
        '--prompt-file',
        validFile,
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(bothCode, 1);
      assert.match(stderrChunks.join('\n'), /not both/i);
    } finally {
      console.error = origErr;
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('rejects stray extra positional arguments on dispatch when --prompt or --prompt-file is passed', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-stray-pos-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const validFile = path.join(tempRepo, 'valid.txt');
    fs.writeFileSync(validFile, 'Valid prompt body', 'utf8');

    const stderrChunks = [];
    const origErr = console.error;
    console.error = (...args) => stderrChunks.push(args.join(' '));
    try {
      const promptStrayCode = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test stray positionals with --prompt',
        '--prompt',
        'Truncated first token',
        'stray-word-1',
        'stray-word-2',
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(promptStrayCode, 1);
      assert.match(stderrChunks.join('\n'), /positional/i);
      assert.match(stderrChunks.join('\n'), /--prompt-file/);

      stderrChunks.length = 0;
      const fileStrayCode = await runCli([
        'dispatch',
        '--worker',
        'neon-low-implementer',
        '--intent',
        'Test stray positionals with --prompt-file',
        '--prompt-file',
        validFile,
        'unexpected-tail',
        '--dry-run',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(fileStrayCode, 1);
      assert.match(stderrChunks.join('\n'), /positional/i);
      assert.match(stderrChunks.join('\n'), /--prompt-file/);
    } finally {
      console.error = origErr;
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('codifies Yrelica GAME onboarding, Two-Speed Discovery loop, 2-Min Upward-Bounce & Prompt-to-3D-Animation Studio Pipeline without affecting EXP/FUNNEL', () => {
    // 1. EXP domain & FUNNEL lane remain completely untouched
    assert.equal(DOMAIN_REGISTRY.EXP.repoName, 'expense-tracker');
    assert.equal(DOMAIN_REGISTRY.EXP.verifyCommand, 'npm run check-all && npm run build');
    assert.deepEqual(DOMAIN_REGISTRY.EXP.standardsFiles, [
      'CONTRIBUTING.md',
      'SPECS.md',
      'README.md',
      'firestore.rules',
    ]);
    assert.equal(DOMAIN_REGISTRY.EXP.workflowLane, undefined);

    // 2. GAME domain cleanly onboarded to Yrelica
    assert.equal(DOMAIN_REGISTRY.GAME.localPath, 'D:/dev/yrelica');
    assert.equal(DOMAIN_REGISTRY.GAME.repoOwner, 'imaerafukien');
    assert.equal(DOMAIN_REGISTRY.GAME.repoName, 'yrelica-godot');
    assert.equal(DOMAIN_REGISTRY.GAME.workflowLane, 'GAME_STUDIO');
    assert.equal(DOMAIN_REGISTRY.GAME.verifyCommand, 'node tools/run_evalset.mjs --suite all');

    // 3. Discovery rule + global config GAME/DISCOVERY summary
    const discoveryRule = fs.readFileSync(path.join(realRepoRoot, 'rules', 'discovery-fast-loop.md'), 'utf8');
    assert.match(discoveryRule, /Live Discovery Mode/i);
    assert.match(discoveryRule, /Checkpoint Certification Mode/i);
    assert.match(discoveryRule, /Pre-Flight Data Check/i);
    assert.match(discoveryRule, /--prompt-file/);
    assert.match(discoveryRule, /git diff/i);
    assert.match(discoveryRule, />=\s*12 fps/i);

    const globalGemini = fs.readFileSync(path.join(realRepoRoot, 'config', 'global-gemini.md'), 'utf8');
    assert.match(globalGemini, /Live Discovery Mode/i);
    assert.match(globalGemini, /Checkpoint Certification Mode/i);
    assert.match(globalGemini, /D:\/dev\/yrelica/);
    assert.match(globalGemini, /imaerafukien\/yrelica-godot/);
    assert.match(globalGemini, /--prompt-file/);

    // 4. game-dev-worker.md
    const workerMd = fs.readFileSync(path.join(realRepoRoot, 'agents', 'game-dev-worker.md'), 'utf8');
    assert.match(workerMd, /2-Minute Upward-Bounce Rule/i);
    assert.match(workerMd, /FPS:\s*12\.\.16/);
    assert.match(workerMd, /Studio Video-to-Rig Motion Synthesis/i);

    // 5. lessons/GAME.md (§4, §5, §7)
    const gameLessons = fs.readFileSync(path.join(realRepoRoot, 'lessons', 'GAME.md'), 'utf8');
    assert.match(gameLessons, /Studio Video-to-Rig Motion Synthesis/i);
    assert.match(gameLessons, /Live Discovery Mode/i);
    assert.match(gameLessons, /Checkpoint Certification Mode/i);
    assert.match(gameLessons, /FPS:\s*12\.\.16/);
    assert.match(gameLessons, /## 7\./);
    assert.match(gameLessons, /camera\.intrinsics/);
    assert.match(gameLessons, /--camera-mode static/);
    assert.match(gameLessons, /--postprocess --soma-assets assets\/soma/);
    assert.match(gameLessons, /--snap-end-pose/);
    assert.match(gameLessons, /100STYLE/i);
    assert.match(gameLessons, /\*_FR\.bvh/);
    assert.match(gameLessons, /NVlabs\/nanolize/i);

    // 6. skills/lookdev-rhythm-video/SKILL.md
    const lookdevSkill = fs.readFileSync(
      path.join(realRepoRoot, 'skills', 'lookdev-rhythm-video', 'SKILL.md'),
      'utf8'
    );
    assert.match(lookdevSkill, /Studio Video-to-Rig Motion Synthesis/i);
    assert.match(lookdevSkill, /camera\.intrinsics/);
    assert.match(lookdevSkill, /--camera-mode static/);
    assert.match(lookdevSkill, /--postprocess --soma-assets assets\/soma/);
    assert.match(lookdevSkill, /\$0\.07/);
  });
});

describe('Blood & Bloodshot Ecosystem Radar (lib/radar.mjs + mise radar blood)', () => {
  it('parses blood --version output and compares semver strings deterministically', () => {
    const parsed = parseBloodVersionOutput('blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)\n');
    assert.equal(parsed.version, '0.0.23');
    assert.equal(parsed.tag, 'v0.0.23');
    assert.equal(parsed.commit, '5451f8f8');
    assert.equal(parsed.vintage, 'ce5d0f30');

    assert.equal(normalizeSemver('v0.1.1'), '0.1.1');
    assert.equal(normalizeSemver('0.1.1.md'), '0.1.1');
    assert.equal(normalizeSemver('not-a-version'), null);

    assert.equal(compareSemver('0.0.23', '0.0.23'), 0);
    assert.equal(compareSemver('0.0.23', '0.0.24'), -1);
    assert.equal(compareSemver('0.2.0', '0.1.1'), 1);
    assert.equal(compareSemver(null, '0.1.1'), null);
  });

  it('detects up-to-date local Blood + Bloodshot versions, writes .state/blood-radar.json, and uses zero live network', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-radar-uptodate-'));
    const stateDir = path.join(tempDir, '.state');
    const bloodshotDir = path.join(tempDir, 'bloodshot');
    fs.mkdirSync(path.join(bloodshotDir, 'changelog'), { recursive: true });
    fs.writeFileSync(path.join(bloodshotDir, 'changelog', '0.1.0.md'), '# 0.1.0\n', 'utf8');
    fs.writeFileSync(path.join(bloodshotDir, 'changelog', '0.1.1.md'), '# 0.1.1\n', 'utf8');
    fs.writeFileSync(
      path.join(bloodshotDir, 'workspace.blood'),
      'Workspace {\n    toolchain: "0.0.23"\n}\n',
      'utf8'
    );

    const calls = [];
    const mockExec = (cmd, args) => {
      calls.push([cmd, ...args]);
      if (cmd === 'blood' && args[0] === '--version') {
        return 'blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)\n';
      }
      if (cmd === 'git' && args.includes('describe')) {
        throw new Error('fatal: No names found, cannot describe anything.');
      }
      if (cmd === 'git' && args.includes('rev-parse')) {
        return '315e473\n';
      }
      if (cmd === 'git' && args.includes('log')) {
        return '2026-12-25T16:38:32-08:00\n';
      }
      if (cmd === 'gh' && args[1] === 'repos/anomalyco/blood/releases/latest') {
        return JSON.stringify({
          tag_name: 'v0.0.23',
          published_at: '2026-12-25T08:48:55Z',
          html_url: 'https://github.com/anomalyco/blood/releases/tag/v0.0.23',
        });
      }
      if (cmd === 'gh' && args[1] === 'repos/anomalyco/bloodshot/releases/latest') {
        return JSON.stringify({
          tag_name: 'v0.1.1',
          published_at: '2026-12-25T23:58:42Z',
          html_url: 'https://github.com/anomalyco/bloodshot/releases/tag/v0.1.1',
        });
      }
      throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`);
    };

    try {
      const snapshot = collectBloodRadar({
        stateDir,
        bloodshotDir,
        offline: false,
        now: new Date('2026-12-26T01:30:00.000Z'),
        execFn: mockExec,
      });

      assert.equal(snapshot.target, 'blood');
      assert.equal(snapshot.checkedAt, '2026-12-26T01:30:00.000Z');
      assert.equal(snapshot.offline, false);
      assert.equal(snapshot.updateAvailable, false);
      assert.equal(snapshot.repos.blood.installedVersion, '0.0.23');
      assert.equal(snapshot.repos.blood.latestVersion, '0.0.23');
      assert.equal(snapshot.repos.blood.status, 'up-to-date');
      assert.equal(snapshot.repos.bloodshot.installedVersion, '0.1.1');
      assert.equal(snapshot.repos.bloodshot.installedCommit, '315e473');
      assert.equal(snapshot.repos.bloodshot.toolchain, '0.0.23');
      assert.equal(snapshot.repos.bloodshot.latestVersion, '0.1.1');
      assert.equal(snapshot.repos.bloodshot.status, 'up-to-date');
      assert.deepEqual(snapshot.xWatchlist, BLOOD_X_WATCHLIST);
      assert.deepEqual(snapshot.windowsWatchItems, BLOOD_WINDOWS_WATCH_ITEMS);
      assert.equal(BLOOD_RADAR_REPOS.length, 2);

      const persistedPath = path.join(stateDir, 'blood-radar.json');
      assert.equal(fs.existsSync(persistedPath), true);
      const persisted = JSON.parse(fs.readFileSync(persistedPath, 'utf8'));
      assert.equal(persisted.checkedAt, '2026-12-26T01:30:00.000Z');
      assert.equal(persisted.updateAvailable, false);

      const report = formatBloodRadarReport(snapshot);
      assert.match(report, /anomalyco\/blood/);
      assert.match(report, /anomalyco\/bloodshot/);
      assert.match(report, /up-to-date/i);
      assert.match(report, /@kitlangton/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('flags updateAvailable when newer GitHub releases exist and falls back to LOCALAPPDATA blood.exe', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-radar-update-'));
    const stateDir = path.join(tempDir, '.state');
    const bloodshotDir = path.join(tempDir, 'bloodshot');
    const localAppData = path.join(tempDir, 'LocalAppData');
    const fallbackBloodExe = path.join(localAppData, 'Programs', 'Blood', 'bin', 'blood.exe');
    fs.mkdirSync(path.dirname(fallbackBloodExe), { recursive: true });
    fs.writeFileSync(fallbackBloodExe, '', 'utf8');
    fs.mkdirSync(bloodshotDir, { recursive: true });

    const mockExec = (cmd, args) => {
      if (cmd === 'blood') {
        throw new Error('ENOENT: blood not on PATH');
      }
      if (cmd === fallbackBloodExe && args[0] === '--version') {
        return 'blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)\n';
      }
      if (cmd === 'git' && args.includes('describe')) {
        return 'v0.1.1\n';
      }
      if (cmd === 'git' && args.includes('rev-parse')) {
        return '315e473\n';
      }
      if (cmd === 'git' && args.includes('log')) {
        return '2026-12-25T16:38:32-08:00\n';
      }
      if (cmd === 'gh' && args[1] === 'repos/anomalyco/blood/releases/latest') {
        return JSON.stringify({
          tag_name: 'v0.0.24',
          published_at: '2026-12-27T10:00:00Z',
          html_url: 'https://github.com/anomalyco/blood/releases/tag/v0.0.24',
        });
      }
      if (cmd === 'gh' && args[1] === 'repos/anomalyco/bloodshot/releases/latest') {
        return JSON.stringify({
          tag_name: 'v0.2.0',
          published_at: '2026-12-27T12:00:00Z',
          html_url: 'https://github.com/anomalyco/bloodshot/releases/tag/v0.2.0',
        });
      }
      throw new Error(`Unexpected command: ${cmd} ${args.join(' ')}`);
    };

    try {
      const snapshot = collectBloodRadar({
        stateDir,
        bloodshotDir,
        offline: false,
        env: { LOCALAPPDATA: localAppData },
        execFn: mockExec,
      });

      assert.equal(snapshot.updateAvailable, true);
      assert.equal(snapshot.repos.blood.binaryPath, fallbackBloodExe);
      assert.equal(snapshot.repos.blood.updateAvailable, true);
      assert.equal(snapshot.repos.blood.status, 'update-available');
      assert.equal(snapshot.repos.bloodshot.updateAvailable, true);
      assert.equal(snapshot.repos.bloodshot.status, 'update-available');

      const report = formatBloodRadarReport(snapshot);
      assert.match(report, /update-available/i);
      assert.match(report, /v0\.0\.24/);
      assert.match(report, /v0\.2\.0/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('supports --offline mode without calling gh and degrades gracefully on gh auth errors', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-radar-offline-'));
    const stateDir = path.join(tempDir, '.state');
    const bloodshotDir = path.join(tempDir, 'bloodshot');
    fs.mkdirSync(path.join(bloodshotDir, 'changelog'), { recursive: true });
    fs.writeFileSync(path.join(bloodshotDir, 'changelog', '0.1.1.md'), '# 0.1.1\n', 'utf8');

    let ghCalls = 0;
    const offlineExec = (cmd, args) => {
      if (cmd === 'gh') {
        ghCalls += 1;
        throw new Error('gh must not be called in offline mode');
      }
      if (cmd === 'blood') return 'blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)\n';
      if (cmd === 'git' && args.includes('rev-parse')) return '315e473\n';
      if (cmd === 'git' && args.includes('log')) return '2026-12-25T16:38:32-08:00\n';
      throw new Error('no git tag');
    };

    const failingGhExec = (cmd, args) => {
      if (cmd === 'gh') throw new Error('HTTP 401: gh auth login required');
      if (cmd === 'blood') throw new Error('ENOENT');
      throw new Error('missing');
    };

    try {
      const offlineSnap = collectBloodRadar({
        stateDir,
        bloodshotDir,
        offline: true,
        execFn: offlineExec,
      });
      assert.equal(ghCalls, 0);
      assert.equal(offlineSnap.offline, true);
      assert.equal(offlineSnap.updateAvailable, false);
      assert.equal(offlineSnap.repos.blood.status, 'offline');
      assert.equal(offlineSnap.repos.bloodshot.status, 'offline');

      const degradedSnap = collectBloodRadar({
        stateDir,
        bloodshotDir: path.join(tempDir, 'missing-bloodshot'),
        offline: false,
        env: { LOCALAPPDATA: path.join(tempDir, 'empty-localappdata') },
        execFn: failingGhExec,
      });
      assert.equal(degradedSnap.updateAvailable, false);
      assert.equal(degradedSnap.repos.blood.installedVersion, null);
      assert.equal(degradedSnap.repos.blood.status, 'error');
      assert.match(degradedSnap.repos.blood.error, /401|gh auth/i);
      assert.equal(degradedSnap.repos.bloodshot.installedVersion, null);
      assert.equal(degradedSnap.repos.bloodshot.status, 'error');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('wires mise radar blood CLI flags (--offline, --json, --bloodshot-dir, --help) and rejects unknown radar targets', async () => {
    const parsed = parseArgs([
      'radar',
      'blood',
      '--offline',
      '--json',
      '--bloodshot-dir',
      'C:/tmp/bloodshot',
    ]);
    assert.equal(parsed.command, 'radar');
    assert.deepEqual(parsed.positionals, ['blood']);
    assert.equal(parsed.flags.offline, true);
    assert.equal(parsed.flags.json, true);
    assert.equal(parsed.values['bloodshot-dir'], 'C:/tmp/bloodshot');

    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-radar-cli-'));
    const tempBloodshot = path.join(tempRepo, 'fake-bloodshot');
    fs.mkdirSync(path.join(tempBloodshot, 'changelog'), { recursive: true });
    fs.writeFileSync(path.join(tempBloodshot, 'changelog', '0.1.1.md'), '# 0.1.1\n', 'utf8');

    const stdoutChunks = [];
    const stderrChunks = [];
    const origLog = console.log;
    const origErr = console.error;
    console.log = (...a) => stdoutChunks.push(a.join(' '));
    console.error = (...a) => stderrChunks.push(a.join(' '));
    try {
      const code = await runCli([
        'radar',
        'blood',
        '--offline',
        '--json',
        '--bloodshot-dir',
        tempBloodshot,
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(code, 0);
      const jsonOut = JSON.parse(stdoutChunks.join('\n'));
      assert.equal(jsonOut.target, 'blood');
      assert.equal(jsonOut.offline, true);
      assert.equal(jsonOut.repos.bloodshot.installedVersion, '0.1.1');
      assert.equal(fs.existsSync(path.join(tempRepo, '.state', 'blood-radar.json')), true);

      stdoutChunks.length = 0;
      const helpCode = await runCli(['radar', '--help']);
      assert.equal(helpCode, 0);
      assert.match(stdoutChunks.join('\n'), /radar blood/i);

      stderrChunks.length = 0;
      const badCode = await runCli(['radar', 'unknown-target']);
      assert.equal(badCode, 1);
      assert.match(stderrChunks.join('\n'), /Unknown radar target/i);
    } finally {
      console.log = origLog;
      console.error = origErr;
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('onboards blood-ecosystem skill, game-hillclimb 4-pillar skill, and docs/blood-ecosystem.md with required contracts', () => {
    const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
    const bloodSkill = fs.readFileSync(path.join(repoRoot, 'skills', 'blood-ecosystem', 'SKILL.md'), 'utf8');
    validateSkillFrontmatter(bloodSkill, 'skills/blood-ecosystem/SKILL.md');
    assert.match(bloodSkill, /0\.0\.23/);
    assert.match(bloodSkill, /23\.1\.7/);
    assert.match(bloodSkill, /v0\.1\.1/);
    assert.match(bloodSkill, /mise\.mjs radar blood/);
    assert.match(bloodSkill, /@kitlangton/);
    assert.match(bloodSkill, /@AugustoVivaldi/);
    assert.match(bloodSkill, /NEVER touch Auth, Firestore/i);

    const hillclimbSkill = fs.readFileSync(path.join(repoRoot, 'skills', 'game-hillclimb', 'SKILL.md'), 'utf8');
    validateSkillFrontmatter(hillclimbSkill, 'skills/game-hillclimb/SKILL.md');
    assert.match(hillclimbSkill, /Animation Quality/i);
    assert.match(hillclimbSkill, /3D Asset Quality/i);
    assert.match(hillclimbSkill, /Environment & Arenas/i);
    assert.match(hillclimbSkill, /Game Mechanics & Feel/i);
    assert.match(hillclimbSkill, />=\s*3/);
    assert.match(hillclimbSkill, /t_heard/);

    const bloodDoc = fs.readFileSync(path.join(repoRoot, 'docs', 'blood-ecosystem.md'), 'utf8');
    assert.match(bloodDoc, /```mermaid/);
    assert.match(bloodDoc, /124 fps/i);
    assert.match(bloodDoc, /121 ms/i);
    assert.match(bloodDoc, /96 KB/i);
    assert.match(bloodDoc, /godot_check\.blood/);
  });
});

describe('Priority 1 OS: GAME_STUDIO Lane, Mechanical Locks, Live Heartbeat, gameplay-critic & --slug/--effort Guard', () => {
  const realRepoRoot = path.resolve(
    path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
    '..'
  );

  it('routes GAME_STUDIO domains to GAME_STUDIO_LOOP, resolves multi-workspace sub-projects by longest prefix, and preserves DISCOVERY for throwaway spikes', async () => {
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.id, 'GAME_STUDIO');
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.requiresSpecCeremony, false);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.requiresReviews, true);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.requiresLinearBranch, false);
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.commitCeremony, 'lightweight-checkpoint-main');
    assert.equal(WORKFLOW_LANES.GAME_STUDIO.allowInlineImplementation, false);
    assert.equal(
      WORKFLOW_LANES.GAME_STUDIO.verificationGate,
      'independent-critic-and-workspace-verify'
    );
    assert.equal(WORKFLOW_LANES.DISCOVERY.allowInlineImplementation, false);
    assert.equal(normalizeWorkflowLane('game_studio'), 'GAME_STUDIO');
    assert.equal(normalizeWorkflowLane('game-studio'), 'GAME_STUDIO');
    assert.equal(normalizeWorkflowLane('unknown'), 'FUNNEL');

    // Multi-workspace longest-prefix matching against real .state/projects.json
    const realStateDir = path.join(realRepoRoot, '.state');
    const poc25dRoot = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/yrelica/poc-25d-metroidvania',
      stateDir: realStateDir,
    });
    assert.equal(poc25dRoot.id, 'poc-25d-metroidvania');
    assert.equal(poc25dRoot.role, 'archived-poc-experiment');
    assert.equal(
      poc25dRoot.verifyCommand,
      'npm --prefix viewer-threejs test && npm --prefix viewer-threejs run build'
    );

    const poc25d = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:\\dev\\yrelica\\poc-25d-metroidvania\\viewer-threejs\\src\\combat',
      stateDir: realStateDir,
    });
    assert.equal(poc25d.id, 'poc-25d-metroidvania');
    assert.equal(
      poc25d.verifyCommand,
      'npm --prefix viewer-threejs test && npm --prefix viewer-threejs run build'
    );
    assert.deepEqual(poc25d.criticWorkers, ['gameplay-critic', 'outcome-reviewer']);
    assert.equal(
      poc25d.priorArt.includes('C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab'),
      true
    );
    assert.equal(poc25d.priorArt.includes('D:/dev/yrelica/poc-combat-qa'), true);

    const pocRhythm = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/yrelica/poc-rhythm-combat',
      stateDir: realStateDir,
    });
    assert.equal(pocRhythm.id, 'poc-rhythm-combat');
    assert.equal(pocRhythm.verifyCommand, 'npm --prefix viewer-threejs run build');

    const pocAnime = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/yrelica/poc-anime-physics',
      stateDir: realStateDir,
    });
    assert.equal(pocAnime.id, 'poc-anime-physics');
    assert.equal(pocAnime.verifyCommand, 'npm --prefix viewer-threejs run build');

    const godotRoot = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/yrelica/scripts/combat',
      stateDir: realStateDir,
    });
    assert.equal(godotRoot.id, 'godot-core');
    assert.equal(godotRoot.verifyCommand, 'node tools/run_evalset.mjs --suite all');
    assert.deepEqual(godotRoot.criticWorkers, ['visual-critic', 'outcome-reviewer']);

    const combatQa = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/yrelica/poc-combat-qa',
      stateDir: realStateDir,
    });
    assert.equal(combatQa.id, 'poc-combat-qa');
    assert.equal(combatQa.verifyCommand, 'node runner/run_fairness_qa.mjs');

    const refCore = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab',
      stateDir: realStateDir,
    });
    assert.equal(refCore.id, 'rhythm-relic-lab');
    assert.equal(refCore.role, 'primary-playable-base');
    assert.equal(refCore.verifyCommand, 'npm test && npm run build');
    assert.deepEqual(refCore.criticWorkers, ['gameplay-critic', 'outcome-reviewer']);
    assert.equal(
      refCore.timingFloorReferenceVideo,
      'C:/Users/marve/.antigravity/projects/personal-os/.state/calibration/game/floor_nov2026_lab_timing_only.mp4'
    );
    assert.match(
      refCore.shippedQualityBenchmark,
      /Hollow Knight.*Nine Sols.*Hi-Fi Rush.*>=\s*7\.0\/10/
    );
    // Backward compatibility when a legacy workspace still specifies goldReferenceVideo
    const legacyRef = resolveWorkspaceProfile({
      domainId: 'GAME',
      workspaceDir: 'D:/dev/legacy-game-ws',
      projectOverrides: {
        GAME: {
          workspaces: [
            {
              id: 'legacy-ws',
              path: 'D:/dev/legacy-game-ws',
              goldReferenceVideo: 'D:/dev/legacy-game-ws/ref.mp4',
            },
          ],
        },
      },
    });
    assert.equal(legacyRef.timingFloorReferenceVideo, 'D:/dev/legacy-game-ws/ref.mp4');
    assert.equal(legacyRef.goldReferenceVideo, 'D:/dev/legacy-game-ws/ref.mp4');
    assert.equal(
      inferDomainFromPath('C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab', {
        stateDir: realStateDir,
      }),
      'GAME'
    );

    // Queue & briefing rendering for GAME_STUDIO
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-gamestudio-repo-'));
    const tempWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-gamestudio-ws-'));
    const stateDir = path.join(tempRepo, '.state');
    try {
      const code = await runCli([
        'onboard',
        '--domain',
        'GAME',
        '--lane',
        'game_studio',
        '--path',
        tempWorkspace,
        '--verify',
        'node tools/run_evalset.mjs --suite all',
        '--repo-root',
        tempRepo,
      ]);
      assert.equal(code, 0);

      const profile = collectProjectProfile(DOMAIN_REGISTRY.GAME, { stateDir, repoRoot: tempRepo });
      assert.equal(profile.workflowLane, 'GAME_STUDIO');

      const queue = buildAutoDispatchQueue({
        domains: [DOMAIN_REGISTRY.GAME],
        githubStatuses: [{ domainId: 'GAME', openPullRequests: [], openIssues: [] }],
        linearIssues: {
          issues: [
            {
              id: 'AGE-42',
              title: '[GAME] Stage 1 rhythm combat checkpoint',
              priority: 2,
              priorityName: 'High',
              status: 'In Progress',
              domainId: 'GAME',
            },
          ],
          byDomain: {},
        },
        projectProfiles: { GAME: profile },
      });
      assert.equal(queue.length, 1);
      assert.equal(queue[0].action, 'GAME_STUDIO_LOOP');
      assert.equal(queue[0].workflowLane, 'GAME_STUDIO');

      const briefing = renderBriefingMarkdown(
        reduceStationSnapshot({
          domains: [DOMAIN_REGISTRY.GAME],
          gitStatuses: [{ domainId: 'GAME', exists: true, isClean: true, branch: 'main' }],
          githubStatuses: [{ domainId: 'GAME', openPullRequests: [], openIssues: [] }],
          linearIssues: {
            issues: queue.map((q) => ({ ...q, id: q.ticketId, status: 'In Progress' })),
            byDomain: { GAME: [] },
          },
          projectProfiles: [profile],
        })
      );
      assert.match(briefing, /GAME_STUDIO_LOOP/);
      assert.match(
        briefing,
        /`game-studio-loop` \(lightweight checkpoint on main; mandatory independent critic \+ workspace verify\)/
      );
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
      fs.rmSync(tempWorkspace, { recursive: true, force: true });
    }
  });

  it('enforces mechanical Writer != Verifier lock on recordJobVerdict PASS and 3-way fresh-eyes in pipeline.mjs', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-verdict-lock-'));
    const stateDir = path.join(tempDir, '.state');
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });

    const writeJob = (job) => {
      fs.writeFileSync(path.join(jobsDir, `${job.jobId}.json`), JSON.stringify(job, null, 2), 'utf8');
    };

    try {
      const t0 = '2027-01-01T10:00:00.000Z';
      const t1 = '2027-01-01T10:05:00.000Z';
      const t2 = '2027-01-01T10:08:00.000Z';

      writeJob({
        jobId: 'job-impl-running',
        status: 'RUNNING',
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        stageId: 'STAGE_3_IMPLEMENTATION',
        startedAt: t0,
        completedAt: null,
      });

      writeJob({
        jobId: 'job-impl-ok',
        status: 'COMPLETED',
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        stageId: 'STAGE_3_IMPLEMENTATION',
        startedAt: t0,
        completedAt: t1,
      });

      writeJob({
        jobId: 'job-critic-too-early',
        status: 'COMPLETED',
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        startedAt: t0,
        completedAt: t0, // precedes t1!
        response: 'VERDICT: PASS',
      });

      writeJob({
        jobId: 'job-critic-rejected',
        status: 'COMPLETED',
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        startedAt: t1,
        completedAt: t2,
        response: 'Found J-spam cheese\nVERDICT: REJECT',
      });

      writeJob({
        jobId: 'job-other-impl',
        status: 'COMPLETED',
        workerId: 'neon-low-implementer',
        domainId: 'GAME',
        startedAt: t1,
        completedAt: t2,
        response: 'Looks fine',
      });

      writeJob({
        jobId: 'job-critic-pass',
        status: 'COMPLETED',
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        startedAt: t1,
        completedAt: t2,
        response: 'All 4 axes clean\nVERDICT: PASS',
      });

      // 1. Rejects non-COMPLETED job
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-running',
            verdict: 'PASS',
            notes: 'Trying to stamp running job',
            verifiedByJobId: 'job-critic-pass',
          }),
        /must be 'COMPLETED'/
      );

      // 2. Rejects empty notes & claims
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: '   ',
            claims: [],
            verifiedByJobId: 'job-critic-pass',
          }),
        /non-empty --notes or --claims/
      );

      // 3. Rejects self-stamp without verifiedByJobId or operatorApproved
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: 'Build passed',
          }),
        /WRITER != VERIFIER LOCK/
      );

      // 4. Rejects missing verifier job
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: 'Verified',
            verifiedByJobId: 'job-does-not-exist',
          }),
        /not found/
      );

      // 5. Rejects premature verifier completedAt < impl completedAt
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: 'Verified',
            verifiedByJobId: 'job-critic-too-early',
          }),
        /precedes implementation job/
      );

      // 6. Rejects verifier with VERDICT: REJECT
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: 'Verified',
            verifiedByJobId: 'job-critic-rejected',
          }),
        /did not pass/
      );

      // 7. Rejects another implementer acting as verifier
      assert.throws(
        () =>
          recordJobVerdict({
            stateDir,
            jobId: 'job-impl-ok',
            verdict: 'PASS',
            notes: 'Verified by peer implementer',
            verifiedByJobId: 'job-other-impl',
          }),
        /not an independent non-implementer/
      );

      // 8. Accepts valid independent gameplay-critic PASS with full provenance history
      const stamped = recordJobVerdict({
        stateDir,
        jobId: 'job-impl-ok',
        verdict: 'PASS',
        notes: 'gameplay-critic verified 4 axes + npm test green',
        claims: ['sync verified', 'j-spam blocked'],
        verifiedByJobId: 'job-critic-pass',
      });
      assert.equal(stamped.verdict, 'PASS');
      assert.equal(stamped.verifiedByJobId, 'job-critic-pass');
      assert.equal(stamped.verdictSource, 'INDEPENDENT_JOB');
      assert.equal(typeof stamped.verdictStampedAt, 'string');
      assert.equal(Array.isArray(stamped.verdictHistory), true);
      assert.equal(stamped.verdictHistory.length, 1);

      // 9. Accepts explicit operatorApproved via CLI
      const cliCode = await runCli([
        'job',
        '--id',
        'job-impl-ok',
        '--verdict',
        'PASS',
        '--operator-approved',
        'Operator confirmed Stage 1 feel in live playtest',
        '--notes',
        'Operator approved checkpoint',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(cliCode, 0);
      const reloaded = JSON.parse(fs.readFileSync(path.join(jobsDir, 'job-impl-ok.json'), 'utf8'));
      assert.equal(reloaded.verdictSource, 'OPERATOR');
      assert.equal(reloaded.verdictHistory.length, 2);

      // 10. pipeline.mjs enforces mandatory agentId and 3-way isolation (Stage 4 != Stage 5)
      assert.throws(
        () =>
          advancePipelineStage({
            stateDir,
            ticketId: 'AGE-3WAY',
            stageId: 'STAGE_3_IMPLEMENTATION',
            status: 'COMPLETED',
          }),
        /requires a non-empty agentId/
      );
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-3WAY',
        stageId: 'STAGE_3_IMPLEMENTATION',
        status: 'COMPLETED',
        agentId: 'flash-implementer',
      });
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-3WAY',
        stageId: 'STAGE_4_REVIEW',
        status: 'COMPLETED',
        agentId: 'outcome-reviewer',
      });
      assert.throws(
        () =>
          advancePipelineStage({
            stateDir,
            ticketId: 'AGE-3WAY',
            stageId: 'STAGE_5_VERIFICATION',
            status: 'COMPLETED',
            agentId: 'outcome-reviewer',
          }),
        /cannot match Reviewer agentId/
      );
      const stage5 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-3WAY',
        stageId: 'STAGE_5_VERIFICATION',
        status: 'COMPLETED',
        agentId: 'app-verifier',
      });
      assert.equal(stage5.currentStage, 'STAGE_6_RELEASE');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('auto-injects compact [DOMAIN_INVARIANTS_CONTRACT] into dispatchWorkerJob with lessons path, ## 0. summary, verifyCommand, critics & priorArt', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-domain-contract-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.cpSync(path.join(realRepoRoot, 'lessons'), path.join(tempRepo, 'lessons'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });
    fs.copyFileSync(
      path.join(realRepoRoot, '.state', 'projects.json'),
      path.join(stateDir, 'projects.json')
    );

    try {
      const targetWs = 'D:/dev/yrelica/poc-25d-metroidvania/viewer-threejs';
      const dryJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Fix boss beat phase drift',
        intent: 'Test auto-injected domain invariants contract',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });

      assert.equal(dryJob.domainId, 'GAME');
      assert.equal(typeof dryJob.domainContract, 'string');
      assert.match(dryJob.domainContract, /\[DOMAIN_INVARIANTS_CONTRACT domain="GAME" workspace="poc-25d-metroidvania"\]/);
      assert.match(dryJob.domainContract, /lessons\/GAME\.md/);
      assert.match(
        dryJob.domainContract,
        /VERIFY_COMMAND: npm --prefix viewer-threejs test && npm --prefix viewer-threejs run build/
      );
      assert.match(dryJob.domainContract, /REQUIRED_CRITICS: gameplay-critic, outcome-reviewer/);
      assert.match(dryJob.domainContract, /PRIOR_ART:.*rhythm-relic-lab.*poc-combat-qa/);
      assert.match(dryJob.domainContract, /ROOT_INVARIANTS:/);
      assert.equal(dryJob.domainContract.length <= 2200, true);

      // Verify rhythm-relic-lab primary-playable-base injects TIMING_FLOOR_REFERENCE + SHIPPED_QUALITY_BENCHMARK + npm test && npm run build
      const labDryJob = dispatchWorkerJob({
        workerId: 'gameplay-critic',
        prompt: 'Audit rhythm-relic-lab build',
        intent: 'Verify rhythm-relic-lab timingFloorReferenceVideo and shippedQualityBenchmark contract injection',
        requireIntent: true,
        workspaceDir: 'C:/Users/marve/.gemini/antigravity/scratch/rhythm-relic-lab',
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.equal(labDryJob.domainId, 'GAME');
      assert.match(labDryJob.domainContract, /\[DOMAIN_INVARIANTS_CONTRACT domain="GAME" workspace="rhythm-relic-lab"\]/);
      assert.match(labDryJob.domainContract, /VERIFY_COMMAND: npm test && npm run build/);
      assert.match(labDryJob.domainContract, /REQUIRED_CRITICS: gameplay-critic, outcome-reviewer/);
      assert.match(
        labDryJob.domainContract,
        /TIMING_FLOOR_REFERENCE: C:\/Users\/marve\/\.antigravity\/projects\/personal-os\/\.state\/calibration\/game\/floor_nov2026_lab_timing_only\.mp4/
      );
      assert.match(
        labDryJob.domainContract,
        /SHIPPED_QUALITY_BENCHMARK: Hollow Knight \/ Nine Sols \/ Hi-Fi Rush \/ Katana ZERO/
      );

      // Verify injected into real spawn prompt args
      let capturedPrompt = '';
      const liveSimJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Check prompt injection',
        intent: 'Verify spawn prompt contains domain contract',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_cmd, args) => {
          const pIdx = args.indexOf('--prompt');
          capturedPrompt = args[pIdx + 1];
          return {
            status: 0,
            stdout: JSON.stringify({ conversation_id: 'conv-dc-1', status: 'SUCCESS', usage: { total_tokens: 15 } }),
          };
        },
      });
      assert.equal(liveSimJob.status, 'COMPLETED');
      assert.match(capturedPrompt, /\[DOMAIN_INVARIANTS_CONTRACT domain="GAME" workspace="poc-25d-metroidvania"\]/);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('triggers [RECURRENCE_TRIPWIRE] on 3rd consecutive unreviewed user-facing patch, resets after critic job, and honors --override-tripwire', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-tripwire-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const ws = 'D:/dev/yrelica/poc-25d-metroidvania/viewer-threejs';
    const baseNow = Date.parse('2027-01-01T12:00:00.000Z');
    const mockSuccess = () => ({
      status: 0,
      stdout: JSON.stringify({ conversation_id: 'conv-tw', status: 'SUCCESS', usage: { total_tokens: 10 } }),
    });

    try {
      // Patch 1: beat sync fix
      const j1 = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync clock drift round 1',
        prompt: 'Fix audio clock beat sync bug in CombatEngine',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow,
        spawnFn: mockSuccess,
      });
      assert.equal(j1.status, 'COMPLETED');

      // Patch 2: beat sync fix again without critic
      const j2 = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync clock drift round 2',
        prompt: 'Fix broken BPM beat sync regression in CombatEngine',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 10 * 60 * 1000,
        spawnFn: mockSuccess,
      });
      assert.equal(j2.status, 'COMPLETED');

      // Patch 3 (dryRun surfaces tripwireWarning)
      const j3Dry = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync clock drift round 3',
        prompt: 'Patch beat clock sync bug again',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 20 * 60 * 1000,
        dryRun: true,
      });
      assert.match(j3Dry.tripwireWarning, /\[RECURRENCE_TRIPWIRE\]/);

      // Patch 3 (live throws [RECURRENCE_TRIPWIRE])
      assert.throws(
        () =>
          dispatchWorkerJob({
            workerId: 'neon-medium-implementer',
            domainId: 'GAME',
            workspaceDir: ws,
            intent: 'Fix beat sync clock drift round 3',
            prompt: 'Patch beat clock sync bug again',
            repoRoot: tempRepo,
            stateDir,
            nowFn: () => baseNow + 20 * 60 * 1000,
            spawnFn: mockSuccess,
          }),
        /\[RECURRENCE_TRIPWIRE\]/
      );

      // Override allows dispatch and records tripwireOverride
      const j3Override = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync with operator override',
        prompt: 'Patch beat clock sync bug with operator approval',
        overrideTripwire: 'Operator explicitly requested hotfix before audit',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 25 * 60 * 1000,
        spawnFn: mockSuccess,
      });
      assert.equal(j3Override.status, 'COMPLETED');
      assert.equal(j3Override.tripwireOverride, 'Operator explicitly requested hotfix before audit');

      // Dispatching an independent gameplay-critic clears the tripwire for the next patch
      const criticJob = dispatchWorkerJob({
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Audit Stage 1 sync and combat',
        prompt: 'Run 4-axis hostile gameplay critique',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 30 * 60 * 1000,
        spawnFn: mockSuccess,
      });
      assert.equal(criticJob.status, 'COMPLETED');

      const postCriticPatch = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Apply gameplay-critic fix',
        prompt: 'Fix beat sync issue found by gameplay-critic',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 35 * 60 * 1000,
        spawnFn: mockSuccess,
      });
      assert.equal(postCriticPatch.status, 'COMPLETED');
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('streams live async heartbeats in dispatchWorkerJobLive and salvages partial transcript telemetry on TIMED_OUT', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-heartbeat-'));
    const stateDir = path.join(tempRepo, '.state');
    const brainRoot = path.join(tempRepo, 'cli-brain');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const convId = 'conv-live-timeout-42';
    const transcriptDir = path.join(brainRoot, convId, '.system_generated', 'logs');
    const transcriptPath = path.join(transcriptDir, 'transcript.jsonl');

    const pulseLines = [];
    const pulseStream = { write: (line) => pulseLines.push(String(line)) };

    try {
      const mockAsyncSpawn = () => {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => {
          // Simulate process terminating after SIGTERM
          setTimeout(() => child.emit('close', null, 'SIGTERM'), 10);
          return true;
        };

        // Create new conversation directory and write transcript entries while the worker is "running"
        setTimeout(() => {
          fs.mkdirSync(transcriptDir, { recursive: true });
          const lines = [
            JSON.stringify({ type: 'TOOL_CALL', name: 'view_file', usage: { input_tokens: 500, total_tokens: 600 } }),
            JSON.stringify({ type: 'TOOL_CALL', name: 'run_command' }),
            JSON.stringify({ status: 'ERROR', tool_name: 'run_command', error: 'Timed out waiting on command' }),
          ];
          fs.writeFileSync(transcriptPath, `${lines.join('\n')}\n`, 'utf8');
        }, 15);

        return child;
      };

      const timedOutJob = await dispatchWorkerJobLive({
        workerId: 'neon-low-researcher',
        prompt: 'Long running research',
        intent: 'Test async heartbeat and TIMED_OUT partial transcript salvage',
        requireIntent: true,
        repoRoot: tempRepo,
        stateDir,
        brainDirs: [brainRoot],
        heartbeatIntervalMs: 30,
        timeoutMs: 120,
        pulseStream,
        asyncSpawnFn: mockAsyncSpawn,
      });

      assert.equal(timedOutJob.status, 'TIMED_OUT');
      assert.equal(timedOutJob.conversationId, convId);
      assert.equal(timedOutJob.toolCallCount, 2);
      assert.equal(timedOutJob.errorCount, 1);
      assert.equal(timedOutJob.stepErrors.length, 1);
      assert.equal(timedOutJob.heartbeatCount >= 1, true);
      assert.equal(typeof timedOutJob.lastHeartbeatAt, 'string');
      assert.equal(pulseLines.length >= 1, true);
      assert.match(pulseLines[0], /\[PULSE \+\d+s\] job=.*worker=neon-low-researcher/);
      assert.match(timedOutJob.notes, /Timed out after 120ms.*salvaged 2 tool calls/);

      // Also verify sync ETIMEDOUT detection + salvage
      const syncTimedOut = dispatchWorkerJob({
        workerId: 'neon-low-researcher',
        prompt: 'Sync timeout salvage test',
        intent: 'Verify sync ETIMEDOUT records TIMED_OUT',
        repoRoot: tempRepo,
        stateDir,
        brainDirs: [brainRoot],
        timeoutMs: 500,
        spawnFn: () => ({
          status: null,
          signal: 'SIGTERM',
          error: Object.assign(new Error('ETIMEDOUT'), { code: 'ETIMEDOUT' }),
        }),
      });
      assert.equal(syncTimedOut.status, 'TIMED_OUT');
      assert.equal(syncTimedOut.conversationId, convId);
      assert.equal(syncTimedOut.toolCallCount, 2);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('fixes prop-sous-1798654056730-0: explicit --slug never appends fallback models, gemini-4-flash omits --effort, and unsupported efforts clamp cleanly', () => {
    // 1. Explicit --slug on non-strict worker (flash-implementer) must ONLY include the requested candidate
    const planXhigh = resolveDispatchPlan({
      workerId: 'flash-implementer',
      workerDef: WORKER_REGISTRY['flash-implementer'],
      intent: 'Deep audit on neon xhigh',
      requireIntent: true,
      slug: 'gemini-4-neon-xhigh',
    });
    assert.deepEqual(planXhigh.candidateSlugs, [
      { baseSlug: 'gemini-4-neon', effort: 'xhigh', slug: 'gemini-4-neon-xhigh' },
    ]);

    // 2. MODEL_BASE_EFFORTS['gemini-4-flash'] is empty [] and buildAgyDispatchArgs omits --effort
    assert.deepEqual(MODEL_BASE_EFFORTS['gemini-4-flash'], []);
    const flashArgs = buildAgyDispatchArgs({
      workerId: 'flash-implementer',
      effectivePrompt: 'Run quick task',
      candidate: { baseSlug: 'gemini-4-flash', effort: 'xhigh', slug: 'gemini-4-flash' },
      workspaceDir: realRepoRoot,
    });
    assert.equal(flashArgs.includes('--model'), true);
    assert.equal(flashArgs[flashArgs.indexOf('--model') + 1], 'gemini-4-flash');
    assert.equal(flashArgs.includes('--effort'), false);

    // 3. Non-empty MODEL_BASE_EFFORTS clamps unsupported effort to highest supported
    const carbonArgs = buildAgyDispatchArgs({
      workerId: 'spec-architect',
      effectivePrompt: 'Run carbon task',
      candidate: { baseSlug: 'gemini-4-carbon', effort: 'xhigh', slug: 'gemini-4-carbon-xhigh' },
      workspaceDir: realRepoRoot,
    });
    assert.equal(carbonArgs[carbonArgs.indexOf('--effort') + 1], 'high');

    const gptArgs = buildAgyDispatchArgs({
      workerId: 'flash-scanner',
      effectivePrompt: 'Run gpt task',
      candidate: { baseSlug: 'gpt-oss-120b', effort: 'high', slug: 'gpt-oss-120b-high' },
      workspaceDir: realRepoRoot,
    });
    assert.equal(gptArgs[gptArgs.indexOf('--effort') + 1], 'medium');

    // 4. Dry-run dispatch on non-strict worker with explicit xhigh slug contains ONLY that single candidate
    const dryXhigh = dispatchWorkerJob({
      workerId: 'flash-implementer',
      prompt: 'Verify explicit xhigh dry-run',
      intent: 'Ensure no fallback to gemini-4-flash',
      requireIntent: true,
      slug: 'gemini-4-neon-xhigh',
      repoRoot: realRepoRoot,
      stateDir: path.join(realRepoRoot, '.state'),
      dryRun: true,
    });
    assert.equal(dryXhigh.status, 'DRY_RUN');
    assert.deepEqual(
      dryXhigh.candidateSlugs.map((c) => c.slug),
      ['gemini-4-neon-xhigh']
    );

    // 5. Pending proposal prop-sous-1798654056730-0 is marked PROMOTED
    const reportPath = path.join(
      realRepoRoot,
      '.state',
      'reports',
      'sous',
      'report-1798654056729-3bd6fea3.json'
    );
    const reportJson = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    const prop = reportJson.proposals.find((p) => p.id === 'prop-sous-1798654056730-0');
    assert.equal(prop?.state, 'PROMOTED');
  });

  it('registers read-only hostile gameplay-critic, ships rules/game-studio-loop.md, and eliminates governance drift across sous.md, global-gemini.md & rules/*', () => {
    const gcDef = WORKER_REGISTRY['gameplay-critic'];
    assert.ok(gcDef);
    assert.equal(gcDef.pinnedSlug, 'gemini-4-neon-high');
    assert.equal(gcDef.targetEffort, 'high');
    assert.equal(gcDef.strictPin, true);
    assert.equal(gcDef.rolePool, 'neon');
    assert.deepEqual(gcDef.preloadSkills, ['outcome-review', 'game-hillclimb']);

    const gcMd = fs.readFileSync(path.join(realRepoRoot, 'agents', 'gameplay-critic.md'), 'utf8');
    assert.deepEqual(collectAgentMarkdownErrors('gameplay-critic', gcMd), []);
    assert.equal(/^\s*-\s*(write_file|edit_file)\b/m.test(gcMd), false, 'gameplay-critic must be strictly read-only');
    assert.equal(/^\s*-\s*run_command\b/m.test(gcMd), true);
    assert.equal(/^\s*-\s*view_file\b/m.test(gcMd), true);
    assert.match(gcMd, /t_heard/);
    assert.match(gcMd, /J`-spam|J-spam/i);
    assert.match(gcMd, />=\s*25s/);
    assert.match(gcMd, /rhythm-relic-lab/);
    assert.match(gcMd, /VERDICT:\s*PASS/);
    assert.match(gcMd, /VERDICT:\s*REJECT/);
    assert.match(gcMd, /Axis 5/);
    assert.match(gcMd, /MISSING_LIVE_VIDEO_AUDIO_EVIDENCE/);
    assert.match(gcMd, /Blind Media Calibration Mode/);
    assert.match(gcMd, /floor_nov2026_lab_timing_only\.mp4/);
    assert.match(gcMd, /Shipped-Game Quality Score/i);
    assert.match(gcMd, /Hollow Knight.*Nine Sols.*Hi-Fi Rush/i);
    assert.match(gcMd, /MODE:\s*TIMING_FLOOR_CHECK/);
    assert.match(gcMd, /GRAYBOX — NOT SHIPPED QUALITY/);
    assert.equal(/gold_nov2026_lab\.mp4/.test(gcMd), false, 'gameplay-critic must not cite gold_nov2026_lab.mp4');
    assert.match(gcMd, /Figure-Ground Contrast/i);
    assert.match(gcMd, /Telegraph & Impact Non-Obstruction/i);
    assert.match(gcMd, /Music Energy & Combat SFX Cohesion/i);
    assert.match(gcMd, /HUD Clutter Budget/i);
    assert.equal(
      /whenever media captures exist,\s*OR/i.test(gcMd),
      false,
      'gameplay-critic must close the headless PCM escape hatch'
    );

    const gsRule = fs.readFileSync(path.join(realRepoRoot, 'rules', 'game-studio-loop.md'), 'utf8');
    assert.match(gsRule, /GAME_STUDIO/);
    assert.match(gsRule, /Track A/);
    assert.match(gsRule, /Track B/);
    assert.match(gsRule, /gameplay-critic/);
    assert.match(gsRule, /--verified-by-job/);
    assert.match(gsRule, /floor_nov2026_lab_timing_only\.mp4/);
    assert.match(gsRule, /reject_2027_01_02_poc25d\.mp4/);
    assert.match(gsRule, /Blind Calibration Eval/i);
    assert.match(gsRule, /MODE:\s*TIMING_FLOOR_CHECK/);
    assert.equal(/gold_nov2026_lab\.mp4/.test(gsRule), false);

    // Reconciled browser-only invoke_subagent non-certification across all governance files
    assert.equal(PINNED_AGENT_POLICY.allowOrchestratorBrowserSubagent, true);
    assert.equal(PINNED_AGENT_POLICY.allowOrchestratorDelegationSubagent, false);
    assert.equal(PINNED_AGENT_POLICY.browserSubagentCertifiesQuality, false);

    const reconciledFiles = [
      path.join(realRepoRoot, 'rules', 'pinned-subagent-discipline.md'),
      path.join(realRepoRoot, 'rules', 'personal-os-governance.md'),
      path.join(realRepoRoot, 'rules', 'tool-and-review-hygiene.md'),
      path.join(realRepoRoot, 'config', 'global-gemini.md'),
      path.join(realRepoRoot, 'agents', 'sous.md'),
    ];
    for (const f of reconciledFiles) {
      const content = fs.readFileSync(f, 'utf8');
      assert.match(
        content,
        /NEVER.*gameplay-critic|NEVER.*certification/i,
        `${path.basename(f)} must explicitly state flash browser subagent never satisfies critic/verifier certification`
      );
    }

    const sousMd = fs.readFileSync(path.join(realRepoRoot, 'agents', 'sous.md'), 'utf8');
    const globalGemini = fs.readFileSync(path.join(realRepoRoot, 'config', 'global-gemini.md'), 'utf8');
    assert.match(sousMd, /\| `gameplay-critic`/);
    assert.match(globalGemini, /\| `gameplay-critic`/);
    assert.match(sousMd, /GAME.*Onboarded.*GAME_STUDIO/);
    assert.equal(sousMd.includes('GAME (Game Dev - Next to Onboard)'), false);

    const hillclimbSkill = fs.readFileSync(path.join(realRepoRoot, 'skills', 'game-hillclimb', 'SKILL.md'), 'utf8');
    assert.match(hillclimbSkill, /gameplay-critic/);
    assert.match(hillclimbSkill, /floor_nov2026_lab_timing_only\.mp4/);
    assert.match(hillclimbSkill, /reject_2027_01_02_poc25d\.mp4/);
    assert.match(hillclimbSkill, /Blind Calibration Eval/i);
    assert.match(hillclimbSkill, /MODE:\s*TIMING_FLOOR_CHECK/);
    assert.equal(/gold_nov2026_lab\.mp4/.test(hillclimbSkill), false);

    const gameLesson = fs.readFileSync(path.join(realRepoRoot, 'lessons', 'GAME.md'), 'utf8');
    assert.match(gameLesson, /dec-1798825318-531ae1/);
    assert.match(gameLesson, /floor_nov2026_lab_timing_only\.mp4/);
    assert.match(gameLesson, /primary-playable-base/);
    assert.match(gameLesson, /No-Curve-Grading Shipped-Game Standard/i);
    assert.equal(/gold_nov2026_lab\.mp4/.test(gameLesson), false);
  });

  it('hardens recordJobVerdict (P1-1): strips Markdown emphasis, rejects PARTIAL/zero-verdict/last-REJECT, and allows rubric-quoting PASS', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-p1-1-verdict-'));
    const stateDir = path.join(tempDir, '.state');
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });

    const writeJob = (job) => {
      fs.writeFileSync(path.join(jobsDir, `${job.jobId}.json`), JSON.stringify(job, null, 2), 'utf8');
    };

    try {
      const t0 = '2027-01-01T10:00:00.000Z';
      const t1 = '2027-01-01T10:05:00.000Z';
      const t2 = '2027-01-01T10:08:00.000Z';

      writeJob({
        jobId: 'impl-1',
        status: 'COMPLETED',
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        stageId: 'STAGE_3_IMPLEMENTATION',
        startedAt: t0,
        completedAt: t1,
      });

      const badVerifiers = [
        {
          jobId: 'critic-md-bold-reject',
          workerId: 'visual-critic',
          verdict: null,
          response: 'Found clipping.\nVERDICT: **REJECT**',
        },
        {
          jobId: 'critic-backtick-reject',
          workerId: 'gameplay-critic',
          verdict: null,
          response: 'Hitstop desync.\nVERDICT: `REJECT`',
        },
        {
          jobId: 'critic-bold-key-reject',
          workerId: 'outcome-reviewer',
          verdict: 'PASS', // even if mistakenly stamped PASS on the review job itself!
          response: '2 P1 blockers.\n**VERDICT**: REJECT',
        },
        {
          jobId: 'critic-partial-verdict',
          workerId: 'gameplay-critic',
          verdict: 'PARTIAL',
          response: 'Partial check\nVERDICT: PASS',
        },
        {
          jobId: 'unrelated-zero-verdict',
          workerId: 'maintainer',
          domainId: 'OS',
          verdict: null,
          response: 'Completed routine hygiene check with zero verdict token.',
        },
      ];

      for (const v of badVerifiers) {
        writeJob({
          status: 'COMPLETED',
          domainId: 'GAME',
          startedAt: t1,
          completedAt: t2,
          ...v,
        });
        assert.throws(
          () =>
            recordJobVerdict({
              stateDir,
              jobId: 'impl-1',
              verdict: 'PASS',
              notes: `Attempt bypass with ${v.jobId}`,
              verifiedByJobId: v.jobId,
            }),
          /did not pass/,
          `Expected ${v.jobId} to be rejected by recordJobVerdict`
        );
      }

      // Passing critic that quotes VERDICT: REJECT in rubric earlier, then ends with Markdown VERDICT: **PASS**
      writeJob({
        jobId: 'critic-rubric-then-pass',
        status: 'COMPLETED',
        workerId: 'outcome-reviewer',
        domainId: 'GAME',
        startedAt: t1,
        completedAt: t2,
        verdict: null,
        response:
          'Rule: any P1 BLOCKER forces VERDICT: REJECT.\nAll checks clean (0 blockers).\n**VERDICT**: **PASS**',
      });

      const stamped = recordJobVerdict({
        stateDir,
        jobId: 'impl-1',
        verdict: 'PASS',
        notes: 'Rubric-quoting outcome-reviewer passed',
        verifiedByJobId: 'critic-rubric-then-pass',
      });
      assert.equal(stamped.verdict, 'PASS');
      assert.equal(stamped.verdictSource, 'INDEPENDENT_JOB');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('isolates discoverRecentTranscript and dispatchWorkerJobLive from pre-existing brain sessions (P1-2)', async () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-p1-2-brain-iso-'));
    const stateDir = path.join(tempRepo, '.state');
    const brainRoot = path.join(tempRepo, 'cli-brain');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const preExistingConvId = 'preexisting-parallel-worker-conv';
    const preExistingDir = path.join(brainRoot, preExistingConvId, '.system_generated', 'logs');
    fs.mkdirSync(preExistingDir, { recursive: true });
    const preExistingTranscript = path.join(preExistingDir, 'transcript.jsonl');
    fs.writeFileSync(
      preExistingTranscript,
      `${JSON.stringify({ type: 'TOOL_CALL', name: 'read_file' })}\n`,
      'utf8'
    );

    const newWorkerConvId = 'brand-new-worker-conv-99';
    const newWorkerDir = path.join(brainRoot, newWorkerConvId, '.system_generated', 'logs');
    const newWorkerTranscript = path.join(newWorkerDir, 'transcript.jsonl');

    try {
      // 1. Direct discoverRecentTranscript honors excludeConversationIds
      const skipped = discoverRecentTranscript({
        startedAtMs: Date.now() - 5000,
        brainDirs: [brainRoot],
        excludeConversationIds: new Set([preExistingConvId]),
      });
      assert.equal(skipped, null);

      // 2. Live dispatch snapshots pre-existing dirs before spawn so updates to preExistingConvId never hijack heartbeat/salvage
      const pulseLines = [];
      const pulseStream = { write: (line) => pulseLines.push(String(line)) };

      const mockAsyncSpawn = () => {
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        child.kill = () => {
          setTimeout(() => child.emit('close', null, 'SIGTERM'), 10);
          return true;
        };

        // Sibling worker touches its pre-existing transcript FIRST (before new worker writes)
        setTimeout(() => {
          fs.appendFileSync(
            preExistingTranscript,
            `${JSON.stringify({ type: 'TOOL_CALL', name: 'run_command' })}\n`,
            'utf8'
          );
        }, 5);

        // Actual spawned worker creates its brand-new conversation dir slightly later
        setTimeout(() => {
          fs.mkdirSync(newWorkerDir, { recursive: true });
          const lines = [
            JSON.stringify({ type: 'TOOL_CALL', name: 'read_file', usage: { input_tokens: 100, total_tokens: 150 } }),
            JSON.stringify({ type: 'TOOL_CALL', name: 'edit_file' }),
            JSON.stringify({ type: 'TOOL_CALL', name: 'run_command' }),
          ];
          fs.writeFileSync(newWorkerTranscript, `${lines.join('\n')}\n`, 'utf8');
        }, 40);

        return child;
      };

      const timedOutJob = await dispatchWorkerJobLive({
        workerId: 'neon-low-researcher',
        prompt: 'Isolated live worker',
        intent: 'Verify pre-existing brain sessions cannot hijack live heartbeat or timeout salvage',
        requireIntent: true,
        repoRoot: tempRepo,
        stateDir,
        brainDirs: [brainRoot],
        heartbeatIntervalMs: 25,
        timeoutMs: 130,
        pulseStream,
        asyncSpawnFn: mockAsyncSpawn,
      });

      assert.equal(timedOutJob.status, 'TIMED_OUT');
      assert.equal(timedOutJob.conversationId, newWorkerConvId);
      assert.equal(timedOutJob.liveConversationId, newWorkerConvId);
      assert.equal(timedOutJob.toolCallCount, 3);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('enforces trimmed agentId and Stage-3 re-run 3-way fresh-eyes isolation in pipeline.mjs (P2-1)', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-p2-1-pipeline-'));
    const stateDir = path.join(tempDir, '.state');

    try {
      // 1. Whitespace-padded agentId is persisted trimmed and blocks unpadded match
      const stage3 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-P21',
        stageId: 'STAGE_3_IMPLEMENTATION',
        status: 'COMPLETED',
        agentId: '  flash-implementer  ',
      });
      assert.equal(stage3.stages.STAGE_3_IMPLEMENTATION.agentId, 'flash-implementer');

      assert.throws(
        () =>
          advancePipelineStage({
            stateDir,
            ticketId: 'AGE-P21',
            stageId: 'STAGE_4_REVIEW',
            status: 'COMPLETED',
            agentId: 'flash-implementer',
          }),
        /cannot match Stage 3 Implementer agentId/
      );

      // 2. Advance Stage 4 with BOUNCED_TO_IMPLEMENTER, then attempt Stage 3 re-run as Reviewer -> must block
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-P21',
        stageId: 'STAGE_4_REVIEW',
        status: 'BOUNCED_TO_IMPLEMENTER',
        agentId: '  outcome-reviewer  ',
        bouncedReason: 'Needs P1 fix',
      });

      assert.throws(
        () =>
          advancePipelineStage({
            stateDir,
            ticketId: 'AGE-P21',
            stageId: 'STAGE_3_IMPLEMENTATION',
            status: 'COMPLETED',
            agentId: 'outcome-reviewer',
          }),
        /cannot match Reviewer agentId/
      );

      // Re-running Stage 3 with original implementer succeeds
      const rerunStage3 = advancePipelineStage({
        stateDir,
        ticketId: 'AGE-P21',
        stageId: 'STAGE_3_IMPLEMENTATION',
        status: 'COMPLETED',
        agentId: 'flash-implementer',
      });
      assert.equal(rerunStage3.stages.STAGE_3_IMPLEMENTATION.agentId, 'flash-implementer');

      // Advance Stage 5 as app-verifier, then attempt Stage 3 re-run as app-verifier -> must block
      advancePipelineStage({
        stateDir,
        ticketId: 'AGE-P21',
        stageId: 'STAGE_5_VERIFICATION',
        status: 'COMPLETED',
        agentId: 'app-verifier',
      });

      assert.throws(
        () =>
          advancePipelineStage({
            stateDir,
            ticketId: 'AGE-P21',
            stageId: 'STAGE_3_IMPLEMENTATION',
            status: 'COMPLETED',
            agentId: ' app-verifier ',
          }),
        /cannot match Verifier agentId/
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('rejects invalid CLI --timeout and --heartbeat-ms with exit code 1 in bin/mise.mjs (P2-2)', async () => {
    const baseArgs = [
      'dispatch',
      '--dry-run',
      '--worker',
      'neon-low-researcher',
      '--intent',
      'Validate CLI numeric options',
      '--prompt',
      'ping',
      '--repo-root',
      realRepoRoot,
    ];

    const invalidCases = [
      ['--timeout', 'notanumber'],
      ['--timeout', '0'],
      ['--timeout', '-500'],
      ['--timeout', '12.5'],
      ['--heartbeat-ms', 'notanumber'],
      ['--heartbeat-ms', '0'],
      ['--heartbeat-ms', '-10'],
    ];

    for (const extra of invalidCases) {
      const code = await runCli([...baseArgs, ...extra]);
      assert.equal(code, 1, `Expected exit 1 for ${extra.join(' ')}`);
    }

    const okCode = await runCli([...baseArgs, '--timeout', '60000', '--heartbeat-ms', '5000']);
    assert.equal(okCode, 0);
  });

  it('hardens checkRecurrenceTripwire against researcher interleaving and honors verifiedByJobId / OPERATOR PASS resets (P2-3)', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-p2-3-tripwire-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });

    const ws = 'D:/dev/yrelica/poc-25d-metroidvania';
    const baseNow = Date.parse('2027-01-01T14:00:00.000Z');
    const mockSuccess = () => ({
      status: 0,
      stdout: JSON.stringify({ conversation_id: 'conv-tw-p23', status: 'SUCCESS', usage: { total_tokens: 10 } }),
    });

    try {
      // Patch 1
      dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync clock drift 1',
        prompt: 'Fix audio clock beat sync bug',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow,
        spawnFn: mockSuccess,
      });

      // Interleaved non-verifier helper (researcher) MUST NOT reset the unreviewed patch streak
      dispatchWorkerJob({
        workerId: 'neon-low-researcher',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Inspect timing math',
        prompt: 'Read timing constants',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 5 * 60 * 1000,
        spawnFn: mockSuccess,
      });

      // Patch 2
      const patch2 = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Fix beat sync clock drift 2',
        prompt: 'Fix broken BPM beat sync regression',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 10 * 60 * 1000,
        spawnFn: mockSuccess,
      });

      // Interleaved researcher again after Patch 2 MUST STILL NOT reset the streak
      dispatchWorkerJob({
        workerId: 'neon-low-researcher',
        domainId: 'GAME',
        workspaceDir: ws,
        intent: 'Check another file',
        prompt: 'Read audio driver',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 12 * 60 * 1000,
        spawnFn: mockSuccess,
      });

      // Patch 3 must trigger [RECURRENCE_TRIPWIRE]
      const checkBeforeVerify = checkRecurrenceTripwire({
        stateDir,
        domainId: 'GAME',
        workspaceDir: ws,
        workerId: 'neon-medium-implementer',
        intent: 'Fix beat sync clock drift 3',
        prompt: 'Patch beat sync bug again',
        nowMs: baseNow + 15 * 60 * 1000,
        dryRun: true,
      });
      assert.equal(checkBeforeVerify.triggered, true);
      assert.match(checkBeforeVerify.warning, /\[RECURRENCE_TRIPWIRE\]/);

      // Now run a gameplay-critic at PARENT workspace (D:/dev/yrelica) and stamp patch2 PASS via --verified-by-job
      const parentCritic = dispatchWorkerJob({
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        workspaceDir: 'D:/dev/yrelica',
        intent: 'Audit Stage 1 from parent root',
        prompt: 'Run 4-axis audit',
        repoRoot: tempRepo,
        stateDir,
        nowFn: () => baseNow + 16 * 60 * 1000,
        spawnFn: () => ({
          status: 0,
          stdout: JSON.stringify({
            conversation_id: 'conv-critic-parent',
            status: 'SUCCESS',
            response: 'All checks pass.\nVERDICT: PASS',
            usage: { total_tokens: 10 },
          }),
        }),
      });
      recordJobVerdict({
        stateDir,
        jobId: patch2.jobId,
        verdict: 'PASS',
        notes: 'Verified by parent-root gameplay-critic',
        verifiedByJobId: parentCritic.jobId,
      });

      // Patch 3 must now be UNBLOCKED because patch2 carries verifiedByJobId + PASS
      const checkAfterVerify = checkRecurrenceTripwire({
        stateDir,
        domainId: 'GAME',
        workspaceDir: ws,
        workerId: 'neon-medium-implementer',
        intent: 'Fix beat sync clock drift 3',
        prompt: 'Patch beat sync bug again',
        nowMs: baseNow + 18 * 60 * 1000,
        dryRun: true,
      });
      assert.equal(checkAfterVerify.triggered, false);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});

describe('Tier 1 Playtest Feedback Queue (mise playtest & Auto-Injection)', () => {
  const realRepoRoot = process.cwd();

  it('validates addPlaytestItem inputs, persists atomically, deduplicates active reports with corroborations, and sorts listPlaytestItems P1->P2->P3 newest first', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-add-'));
    const stateDir = path.join(tempDir, '.state');

    try {
      assert.deepEqual([...PLAYTEST_CATEGORIES], [
        'visibility',
        'rhythm-sync',
        'feel',
        'balance',
        'ux',
        'audio',
        'bug',
      ]);
      assert.deepEqual([...PLAYTEST_SEVERITIES], ['P1', 'P2', 'P3']);
      assert.deepEqual([...PLAYTEST_STATUSES], [
        'OPEN',
        'IN_PROGRESS',
        'FIXED',
        'VERIFIED_BY_CRITIC',
        'WONT_FIX',
      ]);

      // Empty queue loads cleanly
      const empty = loadPlaytestQueue({ stateDir });
      assert.deepEqual(empty.items, []);

      // Rejects empty note, invalid category, invalid severity, negative timestamp
      assert.throws(
        () => addPlaytestItem({ stateDir, category: 'visibility', note: '   ' }),
        /note/i
      );
      assert.throws(
        () => addPlaytestItem({ stateDir, category: 'unknown-cat', note: 'Something broke' }),
        /category/i
      );
      assert.throws(
        () => addPlaytestItem({ stateDir, category: 'feel', severity: 'P9', note: 'Input lag' }),
        /severity/i
      );
      assert.throws(
        () =>
          addPlaytestItem({
            stateDir,
            category: 'feel',
            severity: 'P2',
            note: 'Input lag',
            timestampSec: -5,
          }),
        /timestamp/i
      );

      let fakeNow = Date.parse('2027-01-02T01:00:00.000Z');
      const nowFn = () => fakeNow;

      // Add P2 item
      const first = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        reporter: 'operator',
        category: 'visibility',
        severity: 'P2',
        room: 'Persistent Beats / Combat Zones',
        note: 'Persistent Beat visibility is too subtle',
        buildRef: 'poc-25d-2027-01-02',
        nowFn,
      });
      assert.equal(first.corroborated, false);
      assert.match(first.item.id, /^pt-\d+-[a-f0-9]{6}$/);
      assert.equal(first.item.status, 'OPEN');
      assert.equal(first.item.verifiedByJobId, null);
      assert.equal(first.item.corroborationCount, 1);
      assert.deepEqual(first.item.corroborations, []);
      assert.deepEqual(first.item.notesHistory, []);

      // Exact normalized duplicate while OPEN corroborates & escalates P2 -> P1
      fakeNow += 60_000;
      const dup = addPlaytestItem({
        stateDir,
        domainId: 'game',
        reporter: 'playtester-alex',
        category: 'VISIBILITY',
        severity: 'P1',
        room: '  persistent beats /   combat zones ',
        note: 'persistent   beat visibility is too subtle  ',
        videoClipPath: 'captures/clip-01.mp4',
        timestampSec: 12.5,
        buildRef: 'poc-25d-2027-01-02',
        nowFn,
      });
      assert.equal(dup.corroborated, true);
      assert.equal(dup.item.id, first.item.id);
      assert.equal(dup.item.severity, 'P1');
      assert.equal(dup.item.corroborationCount, 2);
      assert.equal(dup.item.corroborations.length, 1);
      assert.equal(dup.item.corroborations[0].reporter, 'playtester-alex');
      assert.equal(dup.item.videoClipPath, 'captures/clip-01.mp4');
      assert.equal(dup.item.timestampSec, 12.5);

      // Add P3, newer P1, and P2 items to verify sorting (P1 -> P2 -> P3, newest first within severity)
      fakeNow += 60_000;
      const p3Item = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        category: 'audio',
        severity: 'P3',
        room: 'Hallway A',
        note: 'Footstep reverb slightly loud',
        nowFn,
      });
      fakeNow += 60_000;
      const newerP1 = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        category: 'rhythm-sync',
        severity: 'P1',
        room: 'Boss Arena',
        note: 'Parry window drifts 40ms after phase 2 loop',
        nowFn,
      });
      fakeNow += 60_000;
      const p2OtherDomain = addPlaytestItem({
        stateDir,
        domainId: 'EXP',
        category: 'ux',
        severity: 'P2',
        room: 'Dashboard',
        note: 'Tooltip clips on narrow viewport',
        nowFn,
      });

      const allSorted = listPlaytestItems({ stateDir });
      assert.deepEqual(
        allSorted.map((i) => i.id),
        [newerP1.item.id, first.item.id, p2OtherDomain.item.id, p3Item.item.id]
      );

      const gameP1 = listPlaytestItems({ stateDir, domainId: 'GAME', severity: 'P1' });
      assert.deepEqual(
        gameP1.map((i) => i.id),
        [newerP1.item.id, first.item.id]
      );

      // Persisted JSON exists at <stateDir>/playtests/queue.json
      const queueFile = path.join(stateDir, 'playtests', 'queue.json');
      assert.equal(fs.existsSync(queueFile), true);
      const rawQueue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
      assert.equal(rawQueue.items.length, 4);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces mechanical VERIFIED_BY_CRITIC lock in updatePlaytestItem (rejects missing/implementer/REJECT/non-COMPLETED jobs; accepts completed gameplay-critic PASS job)', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-lock-'));
    const stateDir = path.join(tempDir, '.state');
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });

    const writeJob = (jobId, data) => {
      fs.writeFileSync(
        path.join(jobsDir, `${jobId}.json`),
        JSON.stringify({ jobId, domainId: 'GAME', ...data }, null, 2),
        'utf8'
      );
    };

    try {
      const { item } = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        category: 'visibility',
        severity: 'P1',
        room: 'Combat Zone',
        note: 'Persistent beat ring blends into dark floor tiles',
      });

      // Normal transitions work without verifiedByJobId
      const inProg = updatePlaytestItem({
        stateDir,
        id: item.id,
        status: 'IN_PROGRESS',
        notes: 'Assigned to neon-medium-implementer',
      });
      assert.equal(inProg.status, 'IN_PROGRESS');
      assert.equal(inProg.notesHistory.length, 1);

      const fixed = updatePlaytestItem({
        stateDir,
        id: item.id,
        status: 'FIXED',
        notes: 'Added emissive rim and beat pulse sound',
      });
      assert.equal(fixed.status, 'FIXED');

      // Prepare verifier job fixtures
      writeJob('job-impl-self', {
        workerId: 'neon-medium-implementer',
        status: 'COMPLETED',
        response: 'Looks great!\nVERDICT: PASS',
      });
      writeJob('job-critic-running', {
        workerId: 'gameplay-critic',
        status: 'RUNNING',
        response: 'VERDICT: PASS',
      });
      writeJob('job-critic-reject', {
        workerId: 'gameplay-critic',
        status: 'COMPLETED',
        response: 'Rubric mentions VERDICT: PASS criteria.\nFinal check: still unreadable.\n**VERDICT: REJECT**',
      });
      writeJob('job-critic-no-verdict', {
        workerId: 'gameplay-critic',
        status: 'COMPLETED',
        response: 'Checked the room and took screenshots.',
      });
      writeJob('job-critic-pass', {
        workerId: 'gameplay-critic',
        status: 'COMPLETED',
        response: 'Verified high-contrast beat ring and audio pulse.\n**VERDICT: PASS**',
      });

      // 1. Rejects missing verifiedByJobId
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            notes: 'Self-closed',
          }),
        /PLAYTEST CRITIC LOCK.*requires --verified-by-job/
      );

      // 2. Rejects nonexistent job
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            verifiedByJobId: 'job-missing-123',
          }),
        /PLAYTEST CRITIC LOCK.*not found/
      );

      // 3. Rejects implementer worker
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            verifiedByJobId: 'job-impl-self',
          }),
        /PLAYTEST CRITIC LOCK.*not in the independent critic\/reviewer pool/
      );

      // 4. Rejects non-COMPLETED critic job
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            verifiedByJobId: 'job-critic-running',
          }),
        /PLAYTEST CRITIC LOCK.*status is 'RUNNING'/
      );

      // 5. Rejects REJECT critic verdict (even when earlier rubric mentions PASS)
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            verifiedByJobId: 'job-critic-reject',
          }),
        /PLAYTEST CRITIC LOCK.*did not pass/
      );

      // 6. Rejects critic job with no PASS verdict
      assert.throws(
        () =>
          updatePlaytestItem({
            stateDir,
            id: item.id,
            status: 'VERIFIED_BY_CRITIC',
            verifiedByJobId: 'job-critic-no-verdict',
          }),
        /PLAYTEST CRITIC LOCK.*did not pass/
      );

      // 7. Accepts COMPLETED gameplay-critic PASS job
      const verified = updatePlaytestItem({
        stateDir,
        id: item.id,
        status: 'VERIFIED_BY_CRITIC',
        verifiedByJobId: 'job-critic-pass',
        notes: 'Confirmed readable across all lighting states',
      });
      assert.equal(verified.status, 'VERIFIED_BY_CRITIC');
      assert.equal(verified.verifiedByJobId, 'job-critic-pass');
      assert.equal(verified.notesHistory.length, 3);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('ingests external JSON bundles via importPlaytestBundle (array and { items } formats) returning { imported, corroborated, skipped }', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-import-'));
    const stateDir = path.join(tempDir, '.state');

    try {
      const arrayBundlePath = path.join(tempDir, 'bundle-array.json');
      fs.writeFileSync(
        arrayBundlePath,
        JSON.stringify([
          {
            domainId: 'GAME',
            reporter: 'tester-1',
            category: 'feel',
            severity: 'P2',
            room: 'Intro Room',
            note: 'Jump coyote time feels 1 frame too short',
            buildRef: 'build-42',
          },
          {
            domainId: 'GAME',
            reporter: 'tester-2',
            category: 'feel',
            severity: 'P1',
            room: 'intro room',
            note: 'Jump coyote time feels 1 frame too short',
          },
          {
            domainId: 'GAME',
            category: 'invalid-cat',
            note: 'Should be skipped',
          },
        ]),
        'utf8'
      );

      const res1 = importPlaytestBundle({ stateDir, filePath: arrayBundlePath });
      assert.equal(res1.imported, 1);
      assert.equal(res1.corroborated, 1);
      assert.equal(res1.skipped, 1);

      const objBundlePath = path.join(tempDir, 'bundle-obj.json');
      fs.writeFileSync(
        objBundlePath,
        JSON.stringify({
          domainId: 'GAME',
          reporter: 'external-qa',
          buildRef: 'build-43',
          items: [
            {
              category: 'audio',
              severity: 'P3',
              room: 'Boss Gate',
              note: 'Bass synth clicks on loop boundary',
              clip: 'clips/boss-loop.mp4',
              timestamp: 4.2,
            },
            {
              category: 'bug',
              note: '',
            },
          ],
        }),
        'utf8'
      );

      const res2 = importPlaytestBundle({ stateDir, filePath: objBundlePath });
      assert.equal(res2.imported, 1);
      assert.equal(res2.corroborated, 0);
      assert.equal(res2.skipped, 1);

      const listed = listPlaytestItems({ stateDir, domainId: 'GAME' });
      assert.equal(listed.length, 2);
      assert.equal(listed[0].severity, 'P1');
      assert.equal(listed[0].corroborationCount, 2);
      assert.equal(listed[1].videoClipPath, 'clips/boss-loop.mp4');
      assert.equal(listed[1].timestampSec, 4.2);
      assert.equal(listed[1].buildRef, 'build-43');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('auto-injects OPEN_PLAYTEST_FEEDBACK into [DOMAIN_INVARIANTS_CONTRACT] for both implementers and gameplay-critic on dispatch --dry-run', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-inject-'));
    const stateDir = path.join(tempRepo, '.state');
    fs.cpSync(path.join(realRepoRoot, 'agents'), path.join(tempRepo, 'agents'), { recursive: true });
    fs.cpSync(path.join(realRepoRoot, 'lessons'), path.join(tempRepo, 'lessons'), { recursive: true });
    fs.mkdirSync(stateDir, { recursive: true });
    fs.copyFileSync(
      path.join(realRepoRoot, '.state', 'projects.json'),
      path.join(stateDir, 'projects.json')
    );

    try {
      const added = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        reporter: 'operator',
        category: 'visibility',
        severity: 'P1',
        room: 'Persistent Beats / Combat Zones',
        note: 'Persistent Beat visibility is too subtle for new players',
      });

      const contract = formatOpenPlaytestContract({ stateDir, domainId: 'GAME', maxChars: 900 });
      assert.match(contract, /^OPEN_PLAYTEST_FEEDBACK:/);
      assert.match(contract, new RegExp(added.item.id));
      assert.equal(contract.length <= 900, true);

      const targetWs = 'D:/dev/yrelica/poc-25d-metroidvania/viewer-threejs';

      // Implementer receives OPEN_PLAYTEST_FEEDBACK inside [DOMAIN_INVARIANTS_CONTRACT]
      const implDryJob = dispatchWorkerJob({
        workerId: 'neon-medium-implementer',
        prompt: 'Improve persistent beat ring visuals',
        intent: 'Verify playtest contract auto-injection into implementer',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.match(implDryJob.domainContract, /OPEN_PLAYTEST_FEEDBACK:/);
      assert.match(implDryJob.domainContract, /Persistent Beat visibility is too subtle/);

      // gameplay-critic ALSO receives OPEN_PLAYTEST_FEEDBACK inside [DOMAIN_INVARIANTS_CONTRACT]
      const criticDryJob = dispatchWorkerJob({
        workerId: 'gameplay-critic',
        prompt: 'Audit persistent beat visibility and combat readability',
        intent: 'Verify playtest contract auto-injection into gameplay-critic',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.match(criticDryJob.domainContract, /OPEN_PLAYTEST_FEEDBACK:/);
      assert.match(criticDryJob.domainContract, new RegExp(added.item.id));

      // Non-dry-run spawn receives OPEN_PLAYTEST_FEEDBACK in the spawned prompt args
      let capturedArgs = null;
      dispatchWorkerJob({
        workerId: 'gameplay-critic',
        prompt: 'Audit persistent beat visibility',
        intent: 'Verify spawned prompt contains OPEN_PLAYTEST_FEEDBACK',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        spawnFn: (_bin, args) => {
          capturedArgs = args;
          return {
            status: 0,
            stdout: JSON.stringify({
              conversation_id: 'conv-pt-inject-1',
              status: 'SUCCESS',
              response: 'Checked.\nVERDICT: PASS',
              usage: { total_tokens: 10 },
            }),
          };
        },
      });
      assert.ok(Array.isArray(capturedArgs));
      assert.match(capturedArgs.join(' '), /OPEN_PLAYTEST_FEEDBACK:/);

      // Once marked WONT_FIX, no OPEN_PLAYTEST_FEEDBACK is injected
      updatePlaytestItem({ stateDir, id: added.item.id, status: 'WONT_FIX', notes: 'Deferred' });
      const afterCloseJob = dispatchWorkerJob({
        workerId: 'gameplay-critic',
        prompt: 'Audit room',
        intent: 'Confirm closed playtest items are not injected',
        requireIntent: true,
        workspaceDir: targetWs,
        repoRoot: tempRepo,
        stateDir,
        dryRun: true,
      });
      assert.doesNotMatch(afterCloseJob.domainContract, /OPEN_PLAYTEST_FEEDBACK:/);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('surfaces playtestQueue { openCount, items } in buildStationSnapshot and renders ## Playtest Feedback Queue in renderBriefingMarkdown when open items exist', () => {
    const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-snap-'));
    const stateDir = path.join(tempRepo, '.state');
    const globalConfigDir = path.join(tempRepo, 'global-config');
    const globalGeminiPath = path.join(tempRepo, 'GEMINI.md');
    const brainDir = path.join(tempRepo, 'brain');
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(brainDir, { recursive: true });

    const mockExec = () => ({ status: 1, stdout: '', stderr: '' });

    try {
      // 0 open items -> openCount 0 and no Playtest Feedback Queue section
      const snapEmpty = buildStationSnapshot({
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir,
        globalGeminiPath,
        brainDir,
        dryRun: true,
        autoPromote: false,
        execFn: mockExec,
      });
      assert.deepEqual(snapEmpty.playtestQueue, { openCount: 0, items: [] });
      const mdEmpty = renderBriefingMarkdown(snapEmpty);
      assert.doesNotMatch(mdEmpty, /## Playtest Feedback Queue/);

      // Add an open P1 item -> surfaces in snapshot and briefing table
      const { item } = addPlaytestItem({
        stateDir,
        domainId: 'GAME',
        reporter: 'operator',
        category: 'visibility',
        severity: 'P1',
        room: 'Persistent Beats / Combat Zones',
        note: 'Persistent Beat visibility is too subtle | hard to spot',
      });

      const snapOpen = buildStationSnapshot({
        repoRoot: tempRepo,
        stateDir,
        globalConfigDir,
        globalGeminiPath,
        brainDir,
        dryRun: true,
        autoPromote: false,
        execFn: mockExec,
      });
      assert.equal(snapOpen.playtestQueue.openCount, 1);
      assert.equal(snapOpen.playtestQueue.items.length, 1);
      assert.equal(snapOpen.playtestQueue.items[0].id, item.id);

      const mdOpen = renderBriefingMarkdown(snapOpen);
      assert.match(mdOpen, /## Playtest Feedback Queue/);
      assert.match(mdOpen, new RegExp(item.id));
      assert.match(mdOpen, /\| GAME \| P1 \| visibility \| `OPEN` \|/);
    } finally {
      fs.rmSync(tempRepo, { recursive: true, force: true });
    }
  });

  it('supports mise playtest <add|list|update|import> CLI end-to-end', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-playtest-cli-'));
    const stateDir = path.join(tempDir, '.state');
    const jobsDir = path.join(stateDir, 'jobs');
    fs.mkdirSync(jobsDir, { recursive: true });
    fs.writeFileSync(
      path.join(jobsDir, 'job-gc-pass-1.json'),
      JSON.stringify({
        jobId: 'job-gc-pass-1',
        workerId: 'gameplay-critic',
        domainId: 'GAME',
        status: 'COMPLETED',
        response: 'Verified.\nVERDICT: PASS',
      }),
      'utf8'
    );

    try {
      const addCode = await runCli([
        'playtest',
        'add',
        '--domain',
        'GAME',
        '--reporter',
        'operator',
        '--category',
        'visibility',
        '--severity',
        'P1',
        '--room',
        'Combat Zone',
        '--note',
        'Beat ring needs stronger glow',
        '--clip',
        'clips/beat.mp4',
        '--timestamp',
        '9.5',
        '--build',
        'poc-v1',
        '--json',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(addCode, 0);

      const items = listPlaytestItems({ stateDir });
      assert.equal(items.length, 1);
      assert.equal(items[0].videoClipPath, 'clips/beat.mp4');
      assert.equal(items[0].timestampSec, 9.5);
      assert.equal(items[0].buildRef, 'poc-v1');

      const listCode = await runCli([
        'playtest',
        'list',
        '--domain',
        'GAME',
        '--status',
        'OPEN',
        '--severity',
        'P1',
        '--limit',
        '10',
        '--json',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(listCode, 0);

      // Update without verifier fails
      const badUpdateCode = await runCli([
        'playtest',
        'update',
        '--id',
        items[0].id,
        '--status',
        'VERIFIED_BY_CRITIC',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(badUpdateCode, 1);

      // Update with valid gameplay-critic PASS job succeeds
      const goodUpdateCode = await runCli([
        'playtest',
        'update',
        '--id',
        items[0].id,
        '--status',
        'VERIFIED_BY_CRITIC',
        '--verified-by-job',
        'job-gc-pass-1',
        '--notes',
        'Verified in live capture',
        '--json',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(goodUpdateCode, 0);

      const updated = listPlaytestItems({ stateDir, status: 'VERIFIED_BY_CRITIC' });
      assert.equal(updated.length, 1);
      assert.equal(updated[0].verifiedByJobId, 'job-gc-pass-1');

      // Import bundle via CLI
      const bundlePath = path.join(tempDir, 'ext.json');
      fs.writeFileSync(
        bundlePath,
        JSON.stringify({
          items: [
            {
              domainId: 'GAME',
              reporter: 'guest-1',
              category: 'balance',
              severity: 'P2',
              room: 'Boss Arena',
              note: 'Boss stagger bar drains slightly too fast',
            },
          ],
        }),
        'utf8'
      );
      const importCode = await runCli([
        'playtest',
        'import',
        '--file',
        bundlePath,
        '--json',
        '--repo-root',
        tempDir,
      ]);
      assert.equal(importCode, 0);

      const openAfterImport = listPlaytestItems({ stateDir, status: 'OPEN' });
      assert.equal(openAfterImport.length, 1);
      assert.equal(openAfterImport[0].category, 'balance');
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
