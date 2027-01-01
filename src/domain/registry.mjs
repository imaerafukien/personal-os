import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PROJECTS_ROOT = path.posix.join(
  os.homedir().replace(/\\/g, '/'),
  '.antigravity',
  'projects'
);

export const PINNED_AGENT_POLICY = Object.freeze({
  allowRuntimeAdHoc: false,
  allowTierOverrideOnInvoke: false,
  // Legacy alias for allowOrchestratorDelegationSubagent (retained for backward compatibility)
  allowOrchestratorInvokeSubagent: false,
  allowOrchestratorBrowserSubagent: true,
  allowOrchestratorDelegationSubagent: false,
  browserSubagentCertifiesQuality: false,
  enforceStrictPin: true,
  requireDispatchIntent: true,
  askOperatorWhenUnsure: true,
});

export const PROPOSAL_KINDS = Object.freeze(['rule', 'skill', 'agent', 'code', 'lesson']);

export const WORKFLOW_LANES = Object.freeze({
  FUNNEL: Object.freeze({
    id: 'FUNNEL',
    name: '6-Stage Production Research Funnel',
    requiresSpecCeremony: true,
    requiresReviews: true,
    requiresLinearBranch: true,
    commitCeremony: 'linear-topic-branch-and-pr',
    allowInlineImplementation: false,
    verificationGate: 'project-standards-tests-and-outcome-review',
  }),
  GAME_STUDIO: Object.freeze({
    id: 'GAME_STUDIO',
    name: 'Game Studio Checkpoint Loop (Lightweight Main Checkpoints + Mandatory Independent Critic)',
    requiresSpecCeremony: false,
    requiresReviews: true,
    requiresLinearBranch: false,
    commitCeremony: 'lightweight-checkpoint-main',
    allowInlineImplementation: false,
    verificationGate: 'independent-critic-and-workspace-verify',
  }),
  DISCOVERY: Object.freeze({
    id: 'DISCOVERY',
    name: 'Fast Discovery & Vibe-Coding Lab',
    requiresSpecCeremony: false,
    requiresReviews: false,
    requiresLinearBranch: false,
    commitCeremony: 'direct-sandbox-checkpoint',
    allowInlineImplementation: false,
    verificationGate: 'local-verify-only',
  }),
});

/**
 * @purpose Normalizes a workflow lane identifier against WORKFLOW_LANES with a safe fallback.
 */
export function normalizeWorkflowLane(lane, fallback = 'FUNNEL') {
  if (!lane || typeof lane !== 'string') return fallback;
  const normalized = lane.trim().toUpperCase().replace(/-/g, '_');
  return Object.prototype.hasOwnProperty.call(WORKFLOW_LANES, normalized)
    ? normalized
    : fallback;
}

export const OS_AUTONOMY_POLICY = Object.freeze({
  domainId: 'OS',
  name: 'Personal OS (mise)',
  userFacing: false,
  maxAutoLevel: 'L4',
  autoImprove: true,
  verificationGate: 'unit-tests-and-dream-replay',
});

export const SIGNAL_KINDS = Object.freeze([
  'CORRECTION',
  'PREFERENCE',
  'FRICTION',
  'RECOMMENDATION',
]);

export const AUTONOMY_LADDER = Object.freeze({
  L1: Object.freeze({
    level: 'L1',
    name: 'Auto-Observe & Triage',
    autoExecute: true,
    blastRadius: 'read-only',
    verificationGate: 'none',
  }),
  L2: Object.freeze({
    level: 'L2',
    name: 'Auto-Heal & Sync OS',
    autoExecute: true,
    blastRadius: 'personal-os-config-and-code',
    verificationGate: 'unit-tests-and-dream-replay',
  }),
  L3: Object.freeze({
    level: 'L3',
    name: 'Auto-Branch, Code, Verify & PR',
    autoExecute: true,
    blastRadius: 'isolated-topic-branch',
    verificationGate: 'project-standards-tests-and-outcome-review',
  }),
  L4: Object.freeze({
    level: 'L4',
    name: 'Executive Human Gate',
    autoExecute: false,
    blastRadius: 'production-merge-or-external',
    verificationGate: 'human-approval',
  }),
});

export const MODEL_TIER_REGISTRY = Object.freeze({
  flash: Object.freeze({
    tier: 'flash',
    description: 'High-speed triage, scanning, and runtime failure audits',
    autonomousMaxLevel: 'L2',
  }),
  pro: Object.freeze({
    tier: 'pro',
    description: 'Deep engineering, architecture, and outcome reviews',
    autonomousMaxLevel: 'L3',
  }),
  carbon: Object.freeze({
    tier: 'carbon',
    description: 'Next-gen frontier reasoning for full-autonomy multi-repo orchestration',
    autonomousMaxLevel: 'L3',
  }),
});

export const EFFORT_LADDER = Object.freeze(['max', 'xhigh', 'high', 'medium', 'low']);

export const DEFAULT_MODEL_FAMILIES = Object.freeze({
  flash: Object.freeze({
    familyId: 'flash',
    preferredPrefixes: Object.freeze(['gemini-4-hydrogen', 'gemini-4-flash', 'gemini-3.8-flash', 'gemini-3-flash']),
    defaultBaseSlug: 'gemini-4-hydrogen',
    supportedEfforts: Object.freeze(['xhigh', 'high', 'medium', 'low']),
  }),
  pro: Object.freeze({
    familyId: 'pro',
    preferredPrefixes: Object.freeze(['gemini-4-neon', 'gemini-4-pro', 'claude-opus-5-5']),
    defaultBaseSlug: 'gemini-4-neon',
    supportedEfforts: Object.freeze(['xhigh', 'high', 'medium', 'low']),
  }),
  carbon: Object.freeze({
    familyId: 'carbon',
    preferredPrefixes: Object.freeze(['gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen']),
    defaultBaseSlug: 'gemini-4-carbon',
    supportedEfforts: Object.freeze(['high', 'medium', 'low']),
  }),
});

/** Default 5-hour cooldown TTL matching Google AI Pro rolling lockout window */
export const DEFAULT_COOLDOWN_TTL_MS = 5 * 60 * 60 * 1000;

/** Default Priority Role Pools */
export const DEFAULT_ROLE_POOLS = Object.freeze({
  breadth: Object.freeze(['gemini-4-neon', 'gemini-4-hydrogen', 'claude-opus-5-5']),
  depth: Object.freeze(['claude-opus-5-5', 'gemini-4-neon', 'gemini-4-hydrogen']),
  orchestrator: Object.freeze(['gemini-4-neon', 'gemini-4-hydrogen']),
  flash: Object.freeze(['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-4-flash', 'gemini-3.8-flash']),
  hydrogen: Object.freeze(['gemini-4-hydrogen']),
  neon: Object.freeze(['gemini-4-neon']),
  maintainer: Object.freeze(['claude-opus-5-5', 'gemini-4-neon', 'gemini-4-hydrogen']),
});

/** Supported reasoning efforts per model base prefix */
export const MODEL_BASE_EFFORTS = Object.freeze({
  'gemini-4-neon': Object.freeze(['xhigh', 'high', 'medium', 'low']),
  'gemini-4-hydrogen': Object.freeze(['xhigh', 'high', 'medium', 'low']),
  'gemini-4-carbon': Object.freeze(['high', 'medium', 'low']),
  'gemini-4-argon': Object.freeze(['high', 'medium', 'low']),
  'gemini-4-flash': Object.freeze([]),
  'gemini-3.8-flash': Object.freeze(['high', 'medium', 'low']),
  'claude-opus-5-5': Object.freeze(['high', 'medium', 'low']),
  'claude-sonnet-5-5': Object.freeze(['high', 'medium', 'low']),
  'gpt-oss-120b': Object.freeze(['medium']),
});

export const PIPELINE_STAGES = Object.freeze({
  STAGE_1_CONTEXT: Object.freeze({
    id: 'STAGE_1_CONTEXT',
    order: 1,
    name: 'Context Enrichment',
    worker: 'context-enricher',
    modelTier: 'pro',
    preferredModelSeries: 'neon',
    thinkingEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    skill: 'context-enrichment',
    artifactFile: '01-context-enrichment.md',
    requiresExecutiveGateAfter: true,
    gateName: 'GATE_1_EXECUTIVE_ALIGNMENT',
  }),
  STAGE_2_SPEC: Object.freeze({
    id: 'STAGE_2_SPEC',
    order: 2,
    name: 'Proposal Enrichment (Flash-Ready Spec)',
    worker: 'spec-architect',
    modelTier: 'pro',
    preferredModelSeries: 'neon-or-opus',
    thinkingEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    skill: 'proposal-enrichment',
    artifactFile: '02-proposal-spec.md',
    requiresExecutiveGateAfter: 'conditional-on-tradeoffs',
    gateName: 'GATE_2_TRADEOFF_SELECTION',
  }),
  STAGE_3_IMPLEMENTATION: Object.freeze({
    id: 'STAGE_3_IMPLEMENTATION',
    order: 3,
    name: 'Spec Implementation',
    worker: 'flash-implementer',
    modelTier: 'pro',
    preferredModelSeries: 'neon',
    thinkingEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    skill: 'spec-implementation',
    artifactFile: '03-implementation-log.md',
    requiresFreshAgent: true,
    upwardBounceTo: 'STAGE_2_SPEC',
  }),
  STAGE_4_REVIEW: Object.freeze({
    id: 'STAGE_4_REVIEW',
    order: 4,
    name: 'Multi-Axis Code & Outcome Review',
    worker: 'outcome-reviewer',
    modelTier: 'pro',
    preferredModelSeries: 'neon-or-opus',
    thinkingEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    skill: 'outcome-review',
    artifactFile: '04-review-report.md',
    requiresFreshAgent: true,
    mustDifferFromStage: 'STAGE_3_IMPLEMENTATION',
  }),
  STAGE_5_VERIFICATION: Object.freeze({
    id: 'STAGE_5_VERIFICATION',
    order: 5,
    name: 'Multi-Source Live Verification',
    worker: 'app-verifier',
    modelTier: 'pro',
    preferredModelSeries: 'neon',
    thinkingEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    skill: 'app-verification',
    artifactFile: '05-verification-evidence.md',
    requiresFreshAgent: true,
    mustDifferFromStage: 'STAGE_3_IMPLEMENTATION',
  }),
  STAGE_6_RELEASE: Object.freeze({
    id: 'STAGE_6_RELEASE',
    order: 6,
    name: 'Progressive Safe Release',
    worker: 'neon-high-implementer',
    modelTier: 'pro',
    preferredModelSeries: 'neon',
    thinkingEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    skill: 'progressive-release',
    artifactFile: '06-release-checklist.md',
    requiresExecutiveGateAfter: true,
    gateName: 'L4_PRODUCTION_RELEASE_GATE',
  }),
});

const AUTONOMY_RANKS = Object.freeze({
  L1: 1,
  L2: 2,
  L3: 3,
  L4: 4,
});

export function canAutoExecute(actionLevel, maxAutoLevel = 'L3') {
  const actionRank = AUTONOMY_RANKS[actionLevel];
  const maxRank = AUTONOMY_RANKS[maxAutoLevel];
  if (!actionRank || !maxRank) return false;
  const ladderItem = AUTONOMY_LADDER[actionLevel];
  if (!ladderItem || !ladderItem.autoExecute) return false;
  return actionRank <= maxRank;
}

export const WORKER_REGISTRY = Object.freeze({
  sous: Object.freeze({
    id: 'sous',
    role: 'Chief of Staff and Proactive Maintainer',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'orchestrator',
    stageId: null,
    isBackground: false,
    preloadSkills: Object.freeze([]),
  }),
  'context-enricher': Object.freeze({
    id: 'context-enricher',
    role: 'Stage 1 Broad Context Scoping, Codebase & External Docs Researcher',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'breadth',
    stageId: 'STAGE_1_CONTEXT',
    isBackground: true,
    preloadSkills: Object.freeze(['context-enrichment']),
  }),
  'spec-architect': Object.freeze({
    id: 'spec-architect',
    role: 'Stage 2 Proposal Enrichment & Flash-Ready Technical Spec Architect',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'depth',
    stageId: 'STAGE_2_SPEC',
    isBackground: true,
    preloadSkills: Object.freeze(['proposal-enrichment', 'codebase-design']),
  }),
  'flash-implementer': Object.freeze({
    id: 'flash-implementer',
    role: 'Stage 3 Narrow Spec Implementer (TDD & Upward Bounce Enforcement)',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'flash',
    stageId: 'STAGE_3_IMPLEMENTATION',
    isBackground: true,
    preloadSkills: Object.freeze(['spec-implementation']),
  }),
  'outcome-reviewer': Object.freeze({
    id: 'outcome-reviewer',
    role: 'Stage 4 Fresh-Eyes Multi-Axis Code & Outcome Reviewer',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'depth',
    stageId: 'STAGE_4_REVIEW',
    isBackground: true,
    preloadSkills: Object.freeze(['outcome-review']),
  }),
  'app-verifier': Object.freeze({
    id: 'app-verifier',
    role: 'Stage 5 Fresh-Eyes Multi-Source Live Verifier (Browser + DB + Logs)',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'breadth',
    stageId: 'STAGE_5_VERIFICATION',
    isBackground: true,
    preloadSkills: Object.freeze(['app-verification']),
  }),
  'neon-high-implementer': Object.freeze({
    id: 'neon-high-implementer',
    role: 'Dedicated Neon High Implementer for complex features, OS upgrades, domain bootstrapping, and Stage 6 release',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_6_RELEASE',
    isBackground: true,
    preloadSkills: Object.freeze(['spec-implementation', 'tdd', 'codebase-design']),
  }),
  'neon-medium-implementer': Object.freeze({
    id: 'neon-medium-implementer',
    role: 'Dedicated Neon Medium Implementer for balanced quality feature engineering and prototyping',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'medium',
    pinnedSlug: 'gemini-4-neon-medium',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_3_IMPLEMENTATION',
    isBackground: true,
    preloadSkills: Object.freeze(['spec-implementation', 'tdd', 'codebase-design']),
  }),
  'neon-high-researcher': Object.freeze({
    id: 'neon-high-researcher',
    role: 'Dedicated Neon High Researcher for deep frontier research, architecture, and industry teardowns',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_1_CONTEXT',
    isBackground: true,
    preloadSkills: Object.freeze(['context-enrichment']),
  }),
  'flash-scanner': Object.freeze({
    id: 'flash-scanner',
    role: 'Repository Triage, Backlog Hygiene, and Receipt Scanning',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'flash',
    stageId: null,
    isBackground: true,
    preloadSkills: Object.freeze(['mise-station']),
  }),
  'self-healer': Object.freeze({
    id: 'self-healer',
    role: 'Enforcement-First Post-Mortems, Failure Audits, Tool Friction Detection, and Guardrail Proposals',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'breadth',
    stageId: null,
    isBackground: true,
    preloadSkills: Object.freeze(['self-healing-loop']),
  }),
  retrospect: Object.freeze({
    id: 'retrospect',
    role: 'Session Transcript Mining, Preference Distillation, and OS Evolution',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'flash',
    stageId: null,
    isBackground: true,
    preloadSkills: Object.freeze(['mise-station', 'lesson-graduation']),
  }),
  maintainer: Object.freeze({
    id: 'maintainer',
    role: 'Universal Codebase Maintainer, Deep-Module Architect, and Anti-Spaghetti Auditor',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'medium',
    pinnedSlug: 'claude-opus-5-5-medium',
    rolePool: 'maintainer',
    modelEfforts: Object.freeze({
      'gemini-4-neon': 'high',
      'gemini-4-hydrogen': 'high',
    }),
    stageId: null,
    isBackground: true,
    preloadSkills: Object.freeze([
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]),
  }),
  'neon-low-implementer': Object.freeze({
    id: 'neon-low-implementer',
    role: 'Dedicated Neon Low Implementer for narrow specs and exploratory prototyping',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_3_IMPLEMENTATION',
    isBackground: true,
    preloadSkills: Object.freeze(['spec-implementation', 'tdd']),
  }),
  'neon-low-researcher': Object.freeze({
    id: 'neon-low-researcher',
    role: 'Dedicated Neon Low Researcher for broad context scoping, docs, and feasibility',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'low',
    pinnedSlug: 'gemini-4-neon-low',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_1_CONTEXT',
    isBackground: true,
    preloadSkills: Object.freeze(['context-enrichment']),
  }),
  'gameplay-critic': Object.freeze({
    id: 'gameplay-critic',
    role: 'Hostile Read-Only Gameplay, Rhythm Sync, and Combat Fairness Critic (GAME)',
    modelTier: 'pro',
    modelFamily: 'pro',
    targetEffort: 'high',
    pinnedSlug: 'gemini-4-neon-high',
    rolePool: 'neon',
    strictPin: true,
    stageId: 'STAGE_4_REVIEW',
    isBackground: true,
    preloadSkills: Object.freeze(['outcome-review', 'game-hillclimb']),
  }),
});

export function loadCustomAgents(stateDir) {
  if (!stateDir) return {};
  const agentsFile = path.join(stateDir, 'agents.json');
  if (!fs.existsSync(agentsFile)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(agentsFile, 'utf8'));
    const rawAgents = parsed && typeof parsed.agents === 'object' && parsed.agents ? parsed.agents : {};
    const sanitized = {};
    for (const [id, def] of Object.entries(rawAgents)) {
      if (def && typeof def === 'object' && typeof def.pinnedSlug === 'string') {
        sanitized[id] = Object.freeze({ ...def, id });
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

export function getMergedWorkerRegistry(stateDir) {
  const custom = loadCustomAgents(stateDir);
  return { ...custom, ...WORKER_REGISTRY };
}

export const WORKER_POOL = WORKER_REGISTRY;
export const ROLE_MODEL_POOLS = DEFAULT_ROLE_POOLS;

export const MAINTAINABILITY_RULES = Object.freeze({
  softCodeLineCap: null,
  designPhilosophy: 'deep-modules-and-seams',
  vocabularySkill: 'codebase-design',
  architectureReviewSkill: 'improve-codebase-architecture',
  tieredDocstrings: Object.freeze({
    mandatory: Object.freeze(['@purpose']),
    conditional: Object.freeze(['@primitive', '@invariant', '@sideEffects', '@whyNot']),
  }),
  prohibitedPatterns: Object.freeze([
    'boolean-mode-flag-proliferation',
    'dual-legacy-modern-drift',
    'silent-error-swallowing',
    'shallow-pass-through-wrappers',
  ]),
});

export const DOMAIN_REGISTRY = Object.freeze({
  EXP: Object.freeze({
    id: 'EXP',
    name: 'Expense Tracker',
    linearProjectId: 'P-AGE-1',
    linearProjectUuid: 'e81154a4-2b98-4ec4-892e-bc71afcf5f5c',
    linearWorkspace: 'agentic-akaera',
    teamKey: 'AGE',
    defaultModelTier: 'pro',
    maxAutoLevel: 'L3',
    userFacing: true,
    requiresHumanGateFor: Object.freeze(['product-scope-decisions', 'production-merge']),
    lessonFile: 'lessons/EXP.md',
    repoOwner: 'imaerafukien',
    repoName: 'expense-tracker',
    localPath: path.posix.join(PROJECTS_ROOT, 'expense-tracker'),
    requiredSkills: Object.freeze([
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'outcome-review',
      'app-verification',
      'progressive-release',
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]),
    standardsFiles: Object.freeze(['CONTRIBUTING.md', 'SPECS.md', 'README.md', 'firestore.rules']),
    externalDocs: Object.freeze(['https://adk.dev', 'https://firebase.google.com/docs']),
    verificationSkill: '.cursor/skills/verify-expense-tracker/SKILL.md',
    verifyCommand: 'npm run check-all && npm run build',
  }),
  GAME: Object.freeze({
    id: 'GAME',
    name: 'Game Dev (Yrelica)',
    linearProjectId: 'P-AGE-2',
    linearProjectUuid: '5f3ab907-79bc-4b58-806b-5ae6e6196ebb',
    linearWorkspace: 'agentic-akaera',
    teamKey: 'AGE',
    defaultModelTier: 'pro',
    maxAutoLevel: 'L3',
    workflowLane: 'GAME_STUDIO',
    userFacing: true,
    requiresHumanGateFor: Object.freeze(['product-scope-decisions', 'production-merge']),
    lessonFile: 'lessons/GAME.md',
    repoOwner: 'imaerafukien',
    repoName: 'yrelica-godot',
    localPath: 'D:/dev/yrelica',
    requiredSkills: Object.freeze([
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'outcome-review',
      'app-verification',
      'progressive-release',
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]),
    standardsFiles: Object.freeze(['README.md']),
    externalDocs: Object.freeze([
      'https://docs.godotengine.org/en/stable/',
      'https://docs.blender.org/manual/en/latest/',
      'https://github.com/NVlabs/GEM-X',
    ]),
    verificationSkill: 'skills/app-verification/SKILL.md',
    verifyCommand: 'node tools/run_evalset.mjs --suite all',
  }),
  JOB: Object.freeze({
    id: 'JOB',
    name: 'Career & Job Search',
    linearProjectId: 'P-AGE-3',
    linearProjectUuid: 'e72273b8-9cc7-4b0c-a605-dec249112458',
    linearWorkspace: 'agentic-akaera',
    teamKey: 'AGE',
    defaultModelTier: 'pro',
    maxAutoLevel: 'L3',
    userFacing: false,
    lessonFile: 'lessons/JOB.md',
    repoOwner: 'imaerafukien',
    repoName: 'career',
    localPath: path.posix.join(PROJECTS_ROOT, 'career'),
    requiredSkills: Object.freeze([
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'outcome-review',
      'app-verification',
      'progressive-release',
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]),
    standardsFiles: Object.freeze(['RUBRIC.md', 'README.md']),
    externalDocs: Object.freeze(['https://levels.fyi']),
    verificationSkill: 'skills/outcome-review/SKILL.md',
    verifyCommand: 'npm test',
  }),
  BIZ: Object.freeze({
    id: 'BIZ',
    name: 'Business & Ventures',
    linearProjectId: 'P-AGE-4',
    linearProjectUuid: 'bb4a5da5-06f6-4cd1-a512-ed37c3ad58ce',
    linearWorkspace: 'agentic-akaera',
    teamKey: 'AGE',
    defaultModelTier: 'pro',
    maxAutoLevel: 'L3',
    userFacing: true,
    requiresHumanGateFor: Object.freeze(['product-scope-decisions', 'production-merge']),
    lessonFile: 'lessons/BIZ.md',
    repoOwner: 'imaerafukien',
    repoName: 'business',
    localPath: path.posix.join(PROJECTS_ROOT, 'business'),
    requiredSkills: Object.freeze([
      'context-enrichment',
      'proposal-enrichment',
      'spec-implementation',
      'outcome-review',
      'app-verification',
      'progressive-release',
      'codebase-design',
      'improve-codebase-architecture',
      'un-spaghetti',
    ]),
    standardsFiles: Object.freeze(['VALIDATION.md', 'README.md']),
    externalDocs: Object.freeze(['https://www.ycombinator.com/library']),
    verificationSkill: 'skills/outcome-review/SKILL.md',
    verifyCommand: 'npm test',
  }),
});

export const LINEAR_BASELINE_ISSUES = Object.freeze([
  Object.freeze({
    id: 'AGE-5',
    uuid: 'c0bce5e1-7a27-4cef-a619-b7fc243b32d9',
    title: '[OS] Bootstrap personal-os mise CLI, sous chief of staff, and self-improving worker loop',
    description: 'Build and verify the git-backed personal-os starter repository with the mise CLI station-prep command, sous Chief of Staff agent, domain worker subagents with pinned models, and per-worker self-improving proposal loop tied to Linear and GitHub.',
    priority: 1,
    priorityName: 'Urgent',
    status: 'Done',
    statusType: 'completed',
    domainId: 'OS',
    projectId: null,
    url: 'https://linear.app/agentic-akaera/issue/AGE-5/os-bootstrap-personal-os-mise-cli-sous-chief-of-staff-and-self',
    gitBranchName: 'marvenpmanzano/age-5-bootstrap-personal-os',
  }),
  Object.freeze({
    id: 'AGE-6',
    uuid: '0d815b06-27a7-48e7-9201-4a6b09cb5385',
    title: '[EXP] Review and ship PR #11: Mobile PWA & 1-tap voice record bar (GitHub #10)',
    description: 'Review and land open PR imaerafukien/expense-tracker#11 on imaerafukien/expense-tracker which closes GitHub Issue #10.',
    priority: 2,
    priorityName: 'High',
    status: 'In Progress',
    statusType: 'started',
    domainId: 'EXP',
    projectId: 'e81154a4-2b98-4ec4-892e-bc71afcf5f5c',
    url: 'https://linear.app/agentic-akaera/issue/AGE-6/exp-review-and-ship-pr-11-mobile-pwa-and-1-tap-voice-record-bar-github',
    gitBranchName: 'marvenpmanzano/age-6-exp-review-and-ship-pr-11-mobile-pwa-1-tap-voice-record-bar',
  }),
  Object.freeze({
    id: 'AGE-7',
    uuid: '6f05bd34-1d8d-4875-ae0b-99c2fdf64f79',
    title: '[EXP] Implement Investment Requests & ROI analytics (GitHub #12 / SPECS F9)',
    description: 'Implement SPECS F9 (Enhanced Investment Analytics) and GitHub Issue #12 (Investment Requests), tracking Pag-IBIG MP2, COL Financial, cost basis, and dividend yield.',
    priority: 3,
    priorityName: 'Medium',
    status: 'Todo',
    statusType: 'unstarted',
    domainId: 'EXP',
    projectId: 'e81154a4-2b98-4ec4-892e-bc71afcf5f5c',
    url: 'https://linear.app/agentic-akaera/issue/AGE-7/exp-implement-investment-requests-and-roi-analytics-github-12-specs-f9',
    gitBranchName: 'marvenpmanzano/age-7-exp-implement-investment-requests-roi-analytics-github-12',
  }),
  Object.freeze({
    id: 'AGE-8',
    uuid: 'ebd0353d-93ac-431e-8bc6-9ab393182e9c',
    title: '[GAME] Author vertical slice GDD and core gameplay loop prototype spec',
    description: 'Scope core game loop, engine selection, and vertical slice milestones in a structured Game Design Document (GDD).',
    priority: 3,
    priorityName: 'Medium',
    status: 'Todo',
    statusType: 'unstarted',
    domainId: 'GAME',
    projectId: '5f3ab907-79bc-4b58-806b-5ae6e6196ebb',
    url: 'https://linear.app/agentic-akaera/issue/AGE-8/game-author-vertical-slice-gdd-and-core-gameplay-loop-prototype-spec',
    gitBranchName: 'marvenpmanzano/age-8-game-author-vertical-slice-gdd-and-core-gameplay-loop',
  }),
  Object.freeze({
    id: 'AGE-9',
    uuid: '3d260d12-2e11-416c-8c0b-fdb21d28b10f',
    title: '[JOB] Define target role rubric and update Staff/Senior AI engineering resume',
    description: 'Build target role rubric, align resume accomplishments with recent AI/agentic engineering work, and track high-fit opportunities.',
    priority: 2,
    priorityName: 'High',
    status: 'Todo',
    statusType: 'unstarted',
    domainId: 'JOB',
    projectId: 'e72273b8-9cc7-4b0c-a605-dec249112458',
    url: 'https://linear.app/agentic-akaera/issue/AGE-9/job-define-target-role-rubric-and-update-staffsenior-ai-engineering',
    gitBranchName: 'marvenpmanzano/age-9-job-define-target-role-rubric-and-update-staffsenior-ai',
  }),
  Object.freeze({
    id: 'AGE-10',
    uuid: 'cc220e2e-992f-436a-a1c4-28a5679b11ca',
    title: '[BIZ] Run problem teardown and validation matrix for 3 candidate ventures',
    description: 'Evaluate 3 candidate micro-SaaS problems with clear willingness-to-pay signals and 1-week MVP validation tests.',
    priority: 3,
    priorityName: 'Medium',
    status: 'Todo',
    statusType: 'unstarted',
    domainId: 'BIZ',
    projectId: 'bb4a5da5-06f6-4cd1-a512-ed37c3ad58ce',
    url: 'https://linear.app/agentic-akaera/issue/AGE-10/biz-run-problem-teardown-and-validation-matrix-for-3-candidate',
    gitBranchName: 'marvenpmanzano/age-10-biz-run-problem-teardown-and-validation-matrix-for-3',
  }),
]);

/**
 * @purpose Retrieves the static domain configuration for a given domain ID.
 */
export function getDomainConfig(domainId) {
  return DOMAIN_REGISTRY[domainId] || null;
}

/**
 * @purpose Infers a domain ID (e.g. EXP, GAME, JOB, BIZ) from a filesystem path by matching DOMAIN_REGISTRY and .state/projects.json localPath entries.
 * @invariant Picks the most specific (longest) matching localPath prefix; falls back cleanly to `fallback` ('OS') when unmatched.
 */
export function inferDomainFromPath(
  targetPath,
  { stateDir = null, domainRegistry = DOMAIN_REGISTRY, fallback = 'OS' } = {}
) {
  if (!targetPath || typeof targetPath !== 'string' || !targetPath.trim()) {
    return fallback;
  }

  const normalize = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const normalizedTarget = normalize(targetPath);

  let overrides = {};
  if (stateDir) {
    const projectsFile = path.join(stateDir, 'projects.json');
    if (fs.existsSync(projectsFile)) {
      try {
        overrides = JSON.parse(fs.readFileSync(projectsFile, 'utf8')) || {};
      } catch {
        overrides = {};
      }
    }
  }

  let bestMatch = null;
  let bestLen = -1;

  const candidateIds = new Set([
    ...Object.keys(domainRegistry || {}),
    ...Object.keys(overrides || {}),
  ]);

  for (const id of candidateIds) {
    const base = domainRegistry?.[id] || {};
    const ov = overrides?.[id] || {};
    const candidatePaths = [];
    const rawLocalPath = ov.localPath || base.localPath;
    if (rawLocalPath && typeof rawLocalPath === 'string') {
      candidatePaths.push(rawLocalPath);
    }
    const workspaces = Array.isArray(ov.workspaces)
      ? ov.workspaces
      : (Array.isArray(base.workspaces) ? base.workspaces : []);
    for (const ws of workspaces) {
      if (ws && typeof ws.path === 'string' && ws.path.trim()) {
        candidatePaths.push(ws.path);
      }
    }

    for (const rawPath of candidatePaths) {
      const normalizedLocal = normalize(rawPath);
      if (
        normalizedTarget === normalizedLocal ||
        normalizedTarget.startsWith(`${normalizedLocal}/`)
      ) {
        if (normalizedLocal.length > bestLen) {
          bestLen = normalizedLocal.length;
          bestMatch = id;
        }
      }
    }
  }

  return bestMatch || fallback;
}

/**
 * @purpose Resolves the most specific sub-workspace profile for a domain and workspaceDir by longest normalized path prefix match against .state/projects.json workspaces[].
 * @invariant Normalizes Windows/POSIX slashes case-insensitively and falls back cleanly to the domain root configuration when no sub-workspace matches.
 */
export function resolveWorkspaceProfile({
  domainId = null,
  workspaceDir = null,
  projectOverrides = null,
  stateDir = null,
  domainRegistry = DOMAIN_REGISTRY,
} = {}) {
  let overrides = projectOverrides && typeof projectOverrides === 'object' ? projectOverrides : null;
  if (!overrides && stateDir) {
    const projectsFile = path.join(stateDir, 'projects.json');
    if (fs.existsSync(projectsFile)) {
      try {
        overrides = JSON.parse(fs.readFileSync(projectsFile, 'utf8')) || {};
      } catch {
        overrides = {};
      }
    }
  }
  overrides = overrides || {};

  const normalize = (p) => path.resolve(p).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const normalizedTarget =
    workspaceDir && typeof workspaceDir === 'string' && workspaceDir.trim()
      ? normalize(workspaceDir)
      : null;

  const effectiveDomainId =
    domainId ||
    (workspaceDir ? inferDomainFromPath(workspaceDir, { stateDir, domainRegistry, fallback: null }) : null);

  const candidateDomainIds = effectiveDomainId
    ? [effectiveDomainId]
    : [...new Set([...Object.keys(domainRegistry || {}), ...Object.keys(overrides || {})])];

  let bestMatch = null;
  let bestLen = -1;

  if (normalizedTarget) {
    for (const id of candidateDomainIds) {
      const base = domainRegistry?.[id] || {};
      const ov = overrides?.[id] || {};
      const merged = { ...base, ...ov };
      const workspaces = Array.isArray(merged.workspaces) ? merged.workspaces : [];
      for (const ws of workspaces) {
        if (!ws || typeof ws.path !== 'string' || !ws.path.trim()) continue;
        const normalizedWs = normalize(ws.path);
        if (
          normalizedTarget === normalizedWs ||
          normalizedTarget.startsWith(`${normalizedWs}/`)
        ) {
          if (normalizedWs.length > bestLen) {
            bestLen = normalizedWs.length;
            bestMatch = {
              domainId: id,
              id: ws.id || id.toLowerCase(),
              path: ws.path,
              role: ws.role || 'workspace',
              verifyCommand: ws.verifyCommand || merged.verifyCommand || null,
              criticWorkers: Array.isArray(ws.criticWorkers) ? [...ws.criticWorkers] : [],
              priorArt: Array.isArray(ws.priorArt) ? [...ws.priorArt] : [],
              timingFloorReferenceVideo:
                ws.timingFloorReferenceVideo ||
                merged.timingFloorReferenceVideo ||
                ws.goldReferenceVideo ||
                merged.goldReferenceVideo ||
                null,
              shippedQualityBenchmark:
                ws.shippedQualityBenchmark || merged.shippedQualityBenchmark || null,
              goldReferenceVideo: ws.goldReferenceVideo || merged.goldReferenceVideo || null,
              matchedSubWorkspace: true,
            };
          }
        }
      }
    }
  }

  if (bestMatch) {
    return bestMatch;
  }

  const rootDomainId = effectiveDomainId || 'OS';
  const base = domainRegistry?.[rootDomainId] || {};
  const ov = overrides?.[rootDomainId] || {};
  const merged = { ...base, ...ov };
  return {
    domainId: rootDomainId,
    id: `${rootDomainId.toLowerCase()}-root`,
    path: merged.localPath || workspaceDir || null,
    role: 'domain-root',
    verifyCommand: merged.verifyCommand || null,
    criticWorkers: [],
    priorArt: [],
    timingFloorReferenceVideo:
      merged.timingFloorReferenceVideo || merged.goldReferenceVideo || null,
    shippedQualityBenchmark: merged.shippedQualityBenchmark || null,
    goldReferenceVideo: merged.goldReferenceVideo || null,
    matchedSubWorkspace: false,
  };
}
