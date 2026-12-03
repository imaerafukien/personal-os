/**
 * @purpose Protected-Policy Lock engine (AGE-12 Layer A).
 *          Snapshots the 4 critical policy surfaces (workers, stages, domains, pinnedAgentPolicy),
 *          detects silent drift against config/policy-lock.json, and seals operator-approved
 *          lock updates tied to verified decision IDs.
 * @primitive PolicyLock, PolicySnapshot, PolicyDiff
 * @invariant Only the 4 security/intelligence policy surfaces are locked; normal code fixes,
 *            tests, rules, and lessons never trigger lock drift.
 * @sideEffects Reads/writes config/policy-lock.json, reads agents/*.md, .state/models.json, and .state/projects.json.
 * @whyNot Prose guardrails failed to prevent silent model/effort/tool downgrades; a deterministic snapshot lock enforces hard failure at sync, check, and test seams.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  DOMAIN_REGISTRY,
  PIPELINE_STAGES,
  PINNED_AGENT_POLICY,
  DEFAULT_ROLE_POOLS,
  OS_AUTONOMY_POLICY,
  getMergedWorkerRegistry,
} from '../domain/registry.mjs';
import { loadModelConfig } from './model-resolver.mjs';
import { loadProjectOverrides } from '../collectors/project-collector.mjs';
import { verifyDecisionRecord } from './decision-ledger.mjs';

/**
 * @purpose Canonical relative path to the protected policy lock file within a personal-os repository.
 */
export const POLICY_LOCK_REL_PATH = path.posix.join('config', 'policy-lock.json');

/**
 * @purpose Atomically writes JSON content via temp file + rename.
 * @sideEffects Writes temp file and renames to target filePath.
 */
function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Returns a shallow object with keys sorted alphabetically for deterministic snapshots.
 */
function sortObjectKeys(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
  const sorted = {};
  for (const key of Object.keys(obj).sort()) {
    sorted[key] = obj[key];
  }
  return sorted;
}

/**
 * @purpose Parses policy-relevant frontmatter and header comments from an agents/<id>.md file.
 */
function parseAgentPolicyFrontmatter(content) {
  if (typeof content !== 'string' || !content.trim()) return null;

  const modelMatch = content.match(/^model:\s*(\S+)/m);
  const pinnedSlugMatch = content.match(/^#\s*pinnedSlug:\s*(\S+)/m);
  const targetEffortMatch = content.match(/^#\s*targetEffort:\s*(\S+)/m);
  const inheritMcpMatch = content.match(/^inheritMcp:\s*(true|false)\b/m);
  const inheritCustomMatch = content.match(/^inheritCustomizations:\s*(true|false)\b/m);

  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const fmBlock = fmMatch ? fmMatch[1] : content;

  const parseYamlList = (key) => {
    const inlineEmpty = new RegExp(`^${key}:\\s*\\[\\s*\\]\\s*(?:#.*)?$`, 'm');
    if (inlineEmpty.test(fmBlock)) return [];

    const blockRegex = new RegExp(
      `^${key}:[^\\S\\r\\n]*(?:\\r?\\n((?:[^\\S\\r\\n]+-[^\\r\\n]*(?:\\r?\\n|$))*))?`,
      'm'
    );
    const m = fmBlock.match(blockRegex);
    if (!m || !m[1]) return [];

    return m[1]
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('-'))
      .map((line) => {
        const withoutDash = line.replace(/^-\s*/, '').trim();
        const nameMatch = withoutDash.match(/^name:\s*(.+)$/);
        return (nameMatch ? nameMatch[1] : withoutDash).replace(/^['"]|['"]$/g, '').trim();
      })
      .filter(Boolean);
  };

  return {
    modelTier: modelMatch ? modelMatch[1].trim() : null,
    pinnedSlug: pinnedSlugMatch ? pinnedSlugMatch[1].trim() : null,
    targetEffort: targetEffortMatch ? targetEffortMatch[1].trim() : null,
    inheritMcp: inheritMcpMatch ? inheritMcpMatch[1] === 'true' : false,
    inheritCustomizations: inheritCustomMatch ? inheritCustomMatch[1] === 'true' : false,
    mcpServers: parseYamlList('mcpServers'),
    tools: parseYamlList('tools'),
  };
}

/**
 * @purpose Builds the deterministic canonical snapshot of strictly the 4 protected policy surfaces.
 * @primitive PolicySnapshot
 * @invariant Captures ONLY workers[id], stages[id], domains[id], and pinnedAgentPolicy; excludes volatile runtime state (cooldowns, job logs, transcripts).
 * @sideEffects Reads agents/*.md, .state/models.json, .state/agents.json, and .state/projects.json.
 */
export function buildPolicySnapshot({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  workerRegistry = null,
  pipelineStages = PIPELINE_STAGES,
  domainRegistry = DOMAIN_REGISTRY,
  pinnedAgentPolicy = PINNED_AGENT_POLICY,
  defaultRolePools = DEFAULT_ROLE_POOLS,
  osAutonomyPolicy = OS_AUTONOMY_POLICY,
} = {}) {
  const mergedWorkers = workerRegistry || getMergedWorkerRegistry(stateDir);
  const modelsCfg = stateDir ? loadModelConfig(stateDir) : { workers: {} };
  const projectOverrides = stateDir ? loadProjectOverrides(stateDir) : {};
  const agentsDir = path.join(repoRoot, 'agents');

  const agentFileIds = [];
  if (fs.existsSync(agentsDir)) {
    for (const entry of fs.readdirSync(agentsDir)) {
      if (entry.endsWith('.md')) {
        agentFileIds.push(entry.slice(0, -3));
      }
    }
  }

  const workerIds = [...new Set([...Object.keys(mergedWorkers), ...agentFileIds])].sort();
  const workers = {};

  for (const id of workerIds) {
    const def = mergedWorkers[id] || {};
    const agentPath = path.join(agentsDir, `${id}.md`);
    const agentMd = fs.existsSync(agentPath)
      ? parseAgentPolicyFrontmatter(fs.readFileSync(agentPath, 'utf8'))
      : null;
    const modelOverride = modelsCfg.workers?.[id] || {};

    const rawEfforts = modelOverride.modelEfforts || def.modelEfforts || null;
    const modelEfforts = rawEfforts
      ? sortObjectKeys({ ...(def.modelEfforts || {}), ...(modelOverride.modelEfforts || {}) })
      : null;

    workers[id] = {
      modelTier: modelOverride.modelTier || modelOverride.family || def.modelTier || agentMd?.modelTier || null,
      pinnedSlug: modelOverride.pinnedSlug || def.pinnedSlug || agentMd?.pinnedSlug || null,
      targetEffort: modelOverride.targetEffort || def.targetEffort || agentMd?.targetEffort || null,
      strictPin: Boolean(modelOverride.strictPin ?? def.strictPin ?? false),
      rolePool: modelOverride.rolePool || def.rolePool || null,
      modelEfforts,
      tools: agentMd ? [...agentMd.tools] : (Array.isArray(def.tools) ? [...def.tools] : []),
      inheritMcp: agentMd ? Boolean(agentMd.inheritMcp) : Boolean(def.inheritMcp),
      mcpServers: agentMd
        ? [...agentMd.mcpServers]
        : (Array.isArray(def.mcpServers) ? [...def.mcpServers] : []),
      inheritCustomizations: agentMd
        ? Boolean(agentMd.inheritCustomizations)
        : Boolean(def.inheritCustomizations),
      registry: {
        modelTier: def.modelTier || null,
        pinnedSlug: def.pinnedSlug || null,
        targetEffort: def.targetEffort || null,
      },
      agent: agentMd
        ? {
            modelTier: agentMd.modelTier || null,
            pinnedSlug: agentMd.pinnedSlug || null,
            targetEffort: agentMd.targetEffort || null,
          }
        : null,
    };
  }

  const rawRolePools = {
    ...(defaultRolePools || {}),
    ...(modelsCfg.rolePools || {}),
  };
  const rolePools = {};
  for (const role of Object.keys(rawRolePools).sort()) {
    rolePools[role] = Array.isArray(rawRolePools[role]) ? [...rawRolePools[role]] : [];
  }

  const stages = {};
  for (const id of Object.keys(pipelineStages).sort()) {
    const s = pipelineStages[id] || {};
    stages[id] = {
      thinkingEffort: s.thinkingEffort || null,
      pinnedSlug: s.pinnedSlug || null,
      mustDifferFromStage: s.mustDifferFromStage || null,
      requiresExecutiveGateAfter: s.requiresExecutiveGateAfter ?? false,
    };
  }

  const effectiveDomainRegistry = {
    ...(osAutonomyPolicy
      ? {
          [osAutonomyPolicy.domainId || 'OS']: {
            id: osAutonomyPolicy.domainId || 'OS',
            maxAutoLevel: osAutonomyPolicy.maxAutoLevel || 'L4',
            workflowLane: 'FUNNEL',
            userFacing: Boolean(osAutonomyPolicy.userFacing),
            requiresHumanGateFor: [],
          },
        }
      : {}),
    ...domainRegistry,
  };

  const domains = {};
  const domainIds = [
    ...new Set([...Object.keys(effectiveDomainRegistry), ...Object.keys(projectOverrides)]),
  ].sort();
  for (const id of domainIds) {
    const base = effectiveDomainRegistry[id] || {};
    const ov = projectOverrides[id] || {};
    const merged = { ...base, ...ov };
    domains[id] = {
      maxAutoLevel: merged.maxAutoLevel || 'L3',
      workflowLane:
        String(merged.workflowLane || 'FUNNEL').toUpperCase() === 'DISCOVERY'
          ? 'DISCOVERY'
          : 'FUNNEL',
      userFacing: Boolean(merged.userFacing),
      requiresHumanGateFor: Array.isArray(merged.requiresHumanGateFor)
        ? [...merged.requiresHumanGateFor]
        : [],
    };
  }

  return {
    workers,
    rolePools,
    stages,
    domains,
    pinnedAgentPolicy: sortObjectKeys({ ...pinnedAgentPolicy }),
  };
}

/**
 * @purpose Reads config/policy-lock.json from repoRoot, returning null if absent.
 * @sideEffects Reads config/policy-lock.json from disk.
 */
export function readPolicyLock({ repoRoot = process.cwd(), lockPath = null } = {}) {
  const targetPath = lockPath || path.join(repoRoot, POLICY_LOCK_REL_PATH);
  if (!fs.existsSync(targetPath)) {
    return null;
  }
  const raw = fs.readFileSync(targetPath, 'utf8');
  return JSON.parse(raw);
}

/**
 * @purpose Recursively computes field-level diffs between locked and current policy snapshots.
 */
function collectSnapshotDiffs(lockedVal, currentVal, currentPath, diffs) {
  if (lockedVal === currentVal) return;

  if (Array.isArray(lockedVal) && Array.isArray(currentVal)) {
    if (JSON.stringify(lockedVal) !== JSON.stringify(currentVal)) {
      diffs.push({
        path: currentPath,
        lockedValue: lockedVal,
        currentValue: currentVal,
      });
    }
    return;
  }

  const isPlainObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  if (isPlainObj(lockedVal) && isPlainObj(currentVal)) {
    const keys = [...new Set([...Object.keys(lockedVal), ...Object.keys(currentVal)])].sort();
    for (const key of keys) {
      const nextPath = currentPath ? `${currentPath}.${key}` : key;
      if (!Object.hasOwn(lockedVal, key)) {
        diffs.push({
          path: nextPath,
          lockedValue: undefined,
          currentValue: currentVal[key],
        });
      } else if (!Object.hasOwn(currentVal, key)) {
        diffs.push({
          path: nextPath,
          lockedValue: lockedVal[key],
          currentValue: undefined,
        });
      } else {
        collectSnapshotDiffs(lockedVal[key], currentVal[key], nextPath, diffs);
      }
    }
    return;
  }

  diffs.push({
    path: currentPath,
    lockedValue: lockedVal,
    currentValue: currentVal,
  });
}

/**
 * @purpose Validates live repository and state policy surfaces against config/policy-lock.json.
 * @primitive PolicyDiff
 * @invariant Returns `{ valid: true, diffs: [] }` if and only if all 4 locked policy surfaces match config/policy-lock.json.
 * @sideEffects Reads config/policy-lock.json and live snapshot sources.
 */
export function validatePolicyLock({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  lockPath = null,
  workerRegistry = null,
  pipelineStages = PIPELINE_STAGES,
  domainRegistry = DOMAIN_REGISTRY,
  pinnedAgentPolicy = PINNED_AGENT_POLICY,
} = {}) {
  const current = buildPolicySnapshot({
    repoRoot,
    stateDir,
    workerRegistry,
    pipelineStages,
    domainRegistry,
    pinnedAgentPolicy,
  });

  let lock;
  try {
    lock = readPolicyLock({ repoRoot, lockPath });
  } catch (err) {
    return {
      valid: false,
      lockMissing: false,
      diffs: [
        {
          path: POLICY_LOCK_REL_PATH,
          lockedValue: 'valid-json',
          currentValue: `parse-error: ${err.message}`,
        },
      ],
      lock: null,
      current,
    };
  }

  if (!lock) {
    return {
      valid: false,
      lockMissing: true,
      diffs: [
        {
          path: POLICY_LOCK_REL_PATH,
          lockedValue: 'present',
          currentValue: 'missing',
        },
      ],
      lock: null,
      current,
    };
  }

  const lockedSnapshot = {
    workers: lock.workers || {},
    rolePools: lock.rolePools || {},
    stages: lock.stages || {},
    domains: lock.domains || {},
    pinnedAgentPolicy: lock.pinnedAgentPolicy || {},
  };

  const diffs = [];
  collectSnapshotDiffs(lockedSnapshot, current, '', diffs);

  // Flag registry-vs-agent mismatches even if one side shadows or matches a stale lock
  const modelsCfg = stateDir ? loadModelConfig(stateDir) : { workers: {} };
  for (const [id, w] of Object.entries(current.workers)) {
    const ov = modelsCfg.workers?.[id] || {};
    if (ov.pinnedSlug || ov.targetEffort || ov.modelTier || ov.family) continue;
    if (w.registry && w.agent) {
      if (
        (w.registry.modelTier && w.agent.modelTier && w.registry.modelTier !== w.agent.modelTier) ||
        (w.registry.pinnedSlug && w.agent.pinnedSlug && w.registry.pinnedSlug !== w.agent.pinnedSlug) ||
        (w.registry.targetEffort && w.agent.targetEffort && w.registry.targetEffort !== w.agent.targetEffort)
      ) {
        diffs.push({
          path: `workers.${id}.registryVsAgent`,
          lockedValue: w.registry,
          currentValue: w.agent,
        });
      }
    }
  }

  return {
    valid: diffs.length === 0,
    lockMissing: false,
    diffs,
    lock,
    current,
  };
}

/**
 * @purpose Approves current policy surfaces and writes an updated config/policy-lock.json atomically.
 * @invariant When config/policy-lock.json already exists, requires a verified `decisionId` unless `bootstrapLock: true` is explicitly passed.
 * @sideEffects Writes <repoRoot>/config/policy-lock.json.
 */
export function approvePolicyLock({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  lockPath = null,
  decisionId = null,
  bootstrapLock = false,
  reason = '',
  nowFn = Date.now,
  workerRegistry = null,
  pipelineStages = PIPELINE_STAGES,
  domainRegistry = DOMAIN_REGISTRY,
  pinnedAgentPolicy = PINNED_AGENT_POLICY,
} = {}) {
  const targetPath = lockPath || path.join(repoRoot, POLICY_LOCK_REL_PATH);
  const previous = readPolicyLock({ repoRoot, lockPath: targetPath });

  if (previous !== null && !decisionId && !bootstrapLock) {
    throw new Error(
      `Cannot update existing ${POLICY_LOCK_REL_PATH} without a verified --decision <id> (or explicit --bootstrap-lock in interactive operator approval).`
    );
  }

  if (decisionId) {
    const check = verifyDecisionRecord({ stateDir, decisionId });
    if (!check.valid) {
      throw new Error(`Cannot approve policy lock with invalid decision '${decisionId}': ${check.error}`);
    }
  }

  const current = buildPolicySnapshot({
    repoRoot,
    stateDir,
    workerRegistry,
    pipelineStages,
    domainRegistry,
    pinnedAgentPolicy,
  });

  const diffs = [];
  if (previous) {
    const prevSnapshot = {
      workers: previous.workers || {},
      rolePools: previous.rolePools || {},
      stages: previous.stages || {},
      domains: previous.domains || {},
      pinnedAgentPolicy: previous.pinnedAgentPolicy || {},
    };
    collectSnapshotDiffs(prevSnapshot, current, '', diffs);
  }

  const approvedAt = new Date(Number(nowFn())).toISOString();
  const lockRecord = {
    version: 1,
    approvedAt,
    approvedByDecisionId: decisionId || null,
    reason: reason || (previous ? 'Operator-approved policy lock update' : 'Initial policy lock baseline'),
    ...current,
  };

  writeJsonAtomically(targetPath, lockRecord);

  return {
    lockPath: targetPath,
    lock: lockRecord,
    diffs,
    approvedByDecisionId: decisionId || null,
    approvedAt,
  };
}
