import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DOMAIN_REGISTRY,
  WORKER_REGISTRY,
  PINNED_AGENT_POLICY,
  PROPOSAL_KINDS,
  WORKFLOW_LANES,
  SIGNAL_KINDS,
  LINEAR_BASELINE_ISSUES,
  AUTONOMY_LADDER,
  MODEL_TIER_REGISTRY,
  OS_AUTONOMY_POLICY,
  PIPELINE_STAGES,
  EFFORT_LADDER,
  DEFAULT_MODEL_FAMILIES,
  DEFAULT_COOLDOWN_TTL_MS,
  DEFAULT_ROLE_POOLS,
  MODEL_BASE_EFFORTS,
  WORKER_POOL,
  ROLE_MODEL_POOLS,
  MAINTAINABILITY_RULES,
  canAutoExecute,
  getDomainConfig,
  inferDomainFromPath,
  normalizeWorkflowLane,
  resolveWorkspaceProfile,
  loadCustomAgents,
  getMergedWorkerRegistry,
} from './domain/registry.mjs';
import {
  POLICY_LOCK_REL_PATH,
  buildPolicySnapshot,
  readPolicyLock,
  validatePolicyLock,
  approvePolicyLock,
} from './engine/policy-lock.mjs';
import {
  computeDecisionSha256,
  parseAskQuestionAnswers,
  matchQuestionAnswer,
  captureAskQuestionDecision,
  verifyDecisionRecord,
  formatOperatorDecisionContract,
  listDecisionRecords,
} from './engine/decision-ledger.mjs';
import {
  parsePinnedSlug,
  saveCustomAgents,
  renderAgentMarkdown,
  definePinnedAgent,
  listPinnedAgents,
  validateAgentRegistry,
  collectAgentMarkdownErrors,
  resolveDispatchPlan,
} from './engine/agent-registry.mjs';
import {
  isTestFile,
  scanArchSunsetBranches,
  lintLegacyMigrationTestFile,
  countFileLinesAndDocstrings,
  auditProjectMaintainability,
  sliceMaintainabilityTickets,
  formatMaintainabilityReport,
} from './engine/maintainer.mjs';
import {
  GLOBAL_GEMINI_REL_PATH,
  resolveGlobalGeminiPath,
  parseYamlFrontmatter,
  syncAssetsToGlobal,
  validateSkillFrontmatter,
} from './sync/asset-syncer.mjs';
import { collectGitStatus } from './collectors/git-collector.mjs';
import {
  BLOOD_RADAR_REPOS,
  BLOOD_X_WATCHLIST,
  BLOOD_WINDOWS_WATCH_ITEMS,
  normalizeSemver,
  compareSemver,
  parseBloodVersionOutput,
  detectLocalBlood,
  detectLocalBloodshot,
  fetchLatestGithubRelease,
  collectBloodRadar,
  formatBloodRadarReport,
} from '../lib/radar.mjs';
import { collectGitHubStatus } from './collectors/gh-collector.mjs';
import { collectLinearStatus, updateLinearCache } from './collectors/linear-collector.mjs';
import {
  collectProjectProfile,
  saveProjectOverride,
  loadProjectOverrides,
  graduateLesson,
} from './collectors/project-collector.mjs';
import {
  validateProposalTarget,
  writeWorkerReport,
  ingestWorkerReports,
} from './collectors/report-collector.mjs';
import {
  stripPromptEnvelopes,
  classifyUserSignal,
  collectSessionRetrospect,
  resolveMistakes,
} from './collectors/retrospect-collector.mjs';
import {
  promoteProposal,
  autoPromotePendingProposals,
  resolveMarkdownPromotionContent,
  resolveLessonPromotionContent,
} from './sync/promoter.mjs';
import {
  reduceStationSnapshot,
  renderBriefingMarkdown,
  buildAutoDispatchQueue,
} from './engine/snapshot.mjs';
import { buildSousPrompt, launchSousSession, buildSousLaunchArgs } from './engine/launcher.mjs';
import {
  GOLDEN_REPLAY_WORLDS,
  buildReplayWorldPool,
  evaluatePolicyReplay,
  comparePoliciesOnReplay,
} from './engine/dream-replay.mjs';
import {
  BUG_SIGNAL_PATTERN,
  getPipelineManifest,
  advancePipelineStage,
  recordExecutiveDecision,
  listPipelineManifests,
  checkProofPublishingGate,
  evaluatePostMortemTrigger,
} from './engine/pipeline.mjs';
import {
  parseAgyModelsOutput,
  detectAvailableModels,
  resolveBestEffortSlug,
  loadModelConfig,
  saveModelConfig,
  resolveAllWorkerModels,
  applyPinnedModelsToAgents,
  parseCooldownDuration,
  isModelInCooldown,
  cleanExpiredCooldowns,
  recordModelCooldown,
  clearModelCooldown,
  extractQuotaFailureTelemetry,
  resolveModelWithFallback,
  normalizeModelConfig,
  loadExtendedModelConfig,
  parseAgyUsageOutput,
  probeAgyUsageQuota,
  mapQuotaBucketToModels,
} from './engine/model-resolver.mjs';
import {
  collectProofImages,
  formatProofMarkdown,
  publishVerificationProof,
  recordProofPublishedManifest,
  validateProofImages,
  postOrUpdateComment,
  toHumanTitle,
} from './engine/proof-publisher.mjs';
import {
  isImplementationJob,
  buildAgyDispatchArgs,
  buildDomainInvariantsContract,
  checkRecurrenceTripwire,
  discoverRecentTranscript,
  mineConversationTranscript,
  dispatchWorkerJob,
  dispatchWorkerJobLive,
  recordJobVerdict,
  listJobs,
  computeJobStats,
} from './engine/job-dispatcher.mjs';
import {
  PLAYTEST_CATEGORIES,
  PLAYTEST_SEVERITIES,
  PLAYTEST_STATUSES,
  PLAYTEST_VERIFIER_WORKERS,
  loadPlaytestQueue,
  addPlaytestItem,
  listPlaytestItems,
  updatePlaytestItem,
  importPlaytestBundle,
  formatOpenPlaytestContract,
} from './engine/playtest-queue.mjs';

export {
  DOMAIN_REGISTRY,
  WORKER_REGISTRY,
  PINNED_AGENT_POLICY,
  PROPOSAL_KINDS,
  WORKFLOW_LANES,
  loadCustomAgents,
  getMergedWorkerRegistry,
  parsePinnedSlug,
  saveCustomAgents,
  renderAgentMarkdown,
  definePinnedAgent,
  listPinnedAgents,
  validateAgentRegistry,
  collectAgentMarkdownErrors,
  resolveDispatchPlan,
  SIGNAL_KINDS,
  LINEAR_BASELINE_ISSUES,
  AUTONOMY_LADDER,
  MODEL_TIER_REGISTRY,
  OS_AUTONOMY_POLICY,
  PIPELINE_STAGES,
  EFFORT_LADDER,
  DEFAULT_MODEL_FAMILIES,
  DEFAULT_COOLDOWN_TTL_MS,
  DEFAULT_ROLE_POOLS,
  MODEL_BASE_EFFORTS,
  canAutoExecute,
  getDomainConfig,
  inferDomainFromPath,
  normalizeWorkflowLane,
  resolveWorkspaceProfile,
  POLICY_LOCK_REL_PATH,
  buildPolicySnapshot,
  readPolicyLock,
  validatePolicyLock,
  approvePolicyLock,
  computeDecisionSha256,
  parseAskQuestionAnswers,
  matchQuestionAnswer,
  captureAskQuestionDecision,
  verifyDecisionRecord,
  formatOperatorDecisionContract,
  listDecisionRecords,
  GLOBAL_GEMINI_REL_PATH,
  resolveGlobalGeminiPath,
  parseYamlFrontmatter,
  syncAssetsToGlobal,
  validateSkillFrontmatter,
  collectGitStatus,
  collectGitHubStatus,
  collectLinearStatus,
  updateLinearCache,
  collectProjectProfile,
  saveProjectOverride,
  loadProjectOverrides,
  graduateLesson,
  validateProposalTarget,
  writeWorkerReport,
  ingestWorkerReports,
  stripPromptEnvelopes,
  classifyUserSignal,
  collectSessionRetrospect,
  resolveMistakes,
  promoteProposal,
  autoPromotePendingProposals,
  resolveMarkdownPromotionContent,
  resolveLessonPromotionContent,
  reduceStationSnapshot,
  renderBriefingMarkdown,
  buildAutoDispatchQueue,
  buildSousPrompt,
  launchSousSession,
  buildSousLaunchArgs,
  GOLDEN_REPLAY_WORLDS,
  buildReplayWorldPool,
  evaluatePolicyReplay,
  comparePoliciesOnReplay,
  BUG_SIGNAL_PATTERN,
  getPipelineManifest,
  advancePipelineStage,
  recordExecutiveDecision,
  listPipelineManifests,
  checkProofPublishingGate,
  evaluatePostMortemTrigger,
  parseAgyModelsOutput,
  detectAvailableModels,
  resolveBestEffortSlug,
  loadModelConfig,
  saveModelConfig,
  resolveAllWorkerModels,
  applyPinnedModelsToAgents,
  parseCooldownDuration,
  isModelInCooldown,
  cleanExpiredCooldowns,
  recordModelCooldown,
  clearModelCooldown,
  extractQuotaFailureTelemetry,
  resolveModelWithFallback,
  normalizeModelConfig,
  loadExtendedModelConfig,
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
  WORKER_POOL,
  ROLE_MODEL_POOLS,
  MAINTAINABILITY_RULES,
  isTestFile,
  scanArchSunsetBranches,
  lintLegacyMigrationTestFile,
  countFileLinesAndDocstrings,
  auditProjectMaintainability,
  sliceMaintainabilityTickets,
  formatMaintainabilityReport,
  isImplementationJob,
  buildAgyDispatchArgs,
  buildDomainInvariantsContract,
  checkRecurrenceTripwire,
  discoverRecentTranscript,
  mineConversationTranscript,
  dispatchWorkerJob,
  dispatchWorkerJobLive,
  recordJobVerdict,
  listJobs,
  computeJobStats,
  BLOOD_RADAR_REPOS,
  BLOOD_X_WATCHLIST,
  BLOOD_WINDOWS_WATCH_ITEMS,
  normalizeSemver,
  compareSemver,
  parseBloodVersionOutput,
  detectLocalBlood,
  detectLocalBloodshot,
  fetchLatestGithubRelease,
  collectBloodRadar,
  formatBloodRadarReport,
  PLAYTEST_CATEGORIES,
  PLAYTEST_SEVERITIES,
  PLAYTEST_STATUSES,
  PLAYTEST_VERIFIER_WORKERS,
  loadPlaytestQueue,
  addPlaytestItem,
  listPlaytestItems,
  updatePlaytestItem,
  importPlaytestBundle,
  formatOpenPlaytestContract,
};

function writeFileAtomically(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function buildStationSnapshot({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir,
  globalGeminiPath,
  brainDir,
  dryRun = false,
  autoPromote = true,
  execFn,
  verifyFn,
  replayCheckFn,
} = {}) {
  let autoPromoted = [];
  if (!dryRun && autoPromote) {
    const autoResult = autoPromotePendingProposals({
      repoRoot,
      stateDir,
      globalConfigDir,
      dryRun: false,
      includeCode: true,
      verifyFn,
      replayCheckFn,
      execFn,
    });
    autoPromoted = autoResult.promoted;
  }

  const syncResult = syncAssetsToGlobal({
    repoRoot,
    globalConfigDir,
    globalGeminiPath,
    dryRun,
  });

  const domains = Object.values(DOMAIN_REGISTRY);
  const projectOverrides = loadProjectOverrides(stateDir);
  const effectiveDomains = domains.map((d) => {
    const ov = projectOverrides[d.id];
    return ov ? { ...d, ...ov } : d;
  });

  const gitStatuses = effectiveDomains.map((d) => collectGitStatus(d, execFn));
  const githubStatuses = effectiveDomains.map((d) => collectGitHubStatus(d, execFn));
  const projectProfiles = domains.map((d) =>
    collectProjectProfile(d, { stateDir, repoRoot })
  );
  const linearIssues = collectLinearStatus({ stateDir });
  const reportData = ingestWorkerReports(stateDir);
  const retrospectData = collectSessionRetrospect({ brainDir, stateDir, persistAck: !dryRun });

  // Auto-persist unacknowledged isQuota errors into cooldown ledger
  if (retrospectData?.recentErrors && Array.isArray(retrospectData.recentErrors)) {
    const now = Date.now();
    for (const err of retrospectData.recentErrors) {
      if (err.isQuota && !err.acknowledged && err.quotaModel) {
        const errCreatedAtMs = err.createdAt ? Date.parse(err.createdAt) : now;
        const ttlMs = err.retryAfterMs || DEFAULT_COOLDOWN_TTL_MS;
        const expiryMs = (Number.isNaN(errCreatedAtMs) ? now : errCreatedAtMs) + ttlMs;
        if (expiryMs > now && !dryRun && stateDir) {
          const convoShort = (err.conversationId || 'unknown').slice(0, 8);
          recordModelCooldown({
            stateDir,
            baseSlug: err.quotaModel,
            duration: new Date(expiryMs).toISOString(),
            reason: `Auto-detected 429 in session ${convoShort}`,
            now,
          });
        }
      }
    }
  }

  const pipelineManifests = listPipelineManifests(stateDir);
  const allOpenPlaytestItems = listPlaytestItems({
    stateDir,
    status: ['OPEN', 'IN_PROGRESS'],
    limit: 0,
  });
  const playtestQueue = {
    openCount: allOpenPlaytestItems.length,
    items: allOpenPlaytestItems.slice(0, 50),
  };

  const snapshot = reduceStationSnapshot({
    timestamp: new Date().toISOString(),
    domains,
    gitStatuses,
    githubStatuses,
    linearIssues,
    projectProfiles,
    reportData,
    retrospectData,
    autoPromoted,
    syncResult,
    pipelineManifests,
    modelConfig: loadExtendedModelConfig(stateDir),
    playtestQueue,
  });

  if (!dryRun) {
    writeFileAtomically(
      path.join(stateDir, 'retrospect.json'),
      JSON.stringify(retrospectData, null, 2)
    );
    writeFileAtomically(
      path.join(stateDir, 'station.json'),
      JSON.stringify(snapshot, null, 2)
    );
    const briefing = renderBriefingMarkdown(snapshot);
    writeFileAtomically(path.join(stateDir, 'briefing.md'), briefing);
  }

  return snapshot;
}
