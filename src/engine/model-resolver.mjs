import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  EFFORT_LADDER,
  DEFAULT_MODEL_FAMILIES,
  WORKER_REGISTRY,
} from '../domain/registry.mjs';

/**
 * Parses the stdout of `agy models`.
 * Lines like: `gemini-3.8-flash-high\tGemini 3.8 Flash (High)`
 * Ignores headers like `Fetching available models...` and empty lines.
 * Returns: { slugs: string[], byBaseSlug: Record<string, string[]> }
 */
export function parseAgyModelsOutput(rawOutput) {
  const slugs = [];
  const byBaseSlug = {};

  if (!rawOutput || typeof rawOutput !== 'string') {
    return { slugs, byBaseSlug };
  }

  const lines = rawOutput.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Fetching')) continue;

    const token = line.split(/\s+/)[0];
    if (!token) continue;

    // Check for effort suffix: -(max|xhigh|high|medium|low)
    const match = token.match(/^(.*?)-(max|xhigh|high|medium|low)$/);
    if (match) {
      const baseSlug = match[1];
      const effort = match[2];
      if (!slugs.includes(token)) slugs.push(token);
      if (!byBaseSlug[baseSlug]) byBaseSlug[baseSlug] = [];
      if (!byBaseSlug[baseSlug].includes(effort)) byBaseSlug[baseSlug].push(effort);
    } else {
      // Slug without effort
      if (!slugs.includes(token)) slugs.push(token);
      if (!byBaseSlug[token]) byBaseSlug[token] = [];
    }
  }

  return { slugs, byBaseSlug };
}

/**
 * Detects available models by running `agy models` via `execFn`
 * or falls back gracefully to DEFAULT_MODEL_FAMILIES catalog.
 */
export function detectAvailableModels({ execFn } = {}) {
  try {
    const run =
      execFn ||
      (() =>
        execSync('agy models', {
          encoding: 'utf8',
          timeout: 8000,
          stdio: ['pipe', 'pipe', 'pipe'],
        }));
    const stdout = run();
    const parsed = parseAgyModelsOutput(stdout);
    if (parsed.slugs && parsed.slugs.length > 0) {
      return parsed;
    }
  } catch {
    // Graceful fallback to default catalog
  }

  const slugs = [];
  const byBaseSlug = {};
  for (const family of Object.values(DEFAULT_MODEL_FAMILIES)) {
    const base = family.defaultBaseSlug;
    byBaseSlug[base] = [...family.supportedEfforts];
    for (const effort of family.supportedEfforts) {
      const full = `${base}-${effort}`;
      if (!slugs.includes(full)) slugs.push(full);
    }
  }

  return { slugs, byBaseSlug };
}

/**
 * Resolves best effort slug for a family / target effort given available slugs.
 */
export function resolveBestEffortSlug({
  family,
  targetEffort,
  availableSlugs = [],
  familyOverrides = {},
}) {
  const parsed = parseAgyModelsOutput(availableSlugs.join('\n'));

  // Step 1: Candidate base prefixes
  const defaultFamily = DEFAULT_MODEL_FAMILIES[family];
  const candidatePrefixes = [];

  if (familyOverrides && familyOverrides[family]) {
    candidatePrefixes.push(familyOverrides[family]);
  }

  if (defaultFamily && Array.isArray(defaultFamily.preferredPrefixes)) {
    for (const prefix of defaultFamily.preferredPrefixes) {
      if (!candidatePrefixes.includes(prefix)) {
        candidatePrefixes.push(prefix);
      }
    }
  } else if (!candidatePrefixes.includes(family)) {
    candidatePrefixes.push(family);
  }

  // Step 2: Highest priority candidate prefix matching available slugs
  let resolvedBaseSlug = null;
  let availableEfforts = null;

  for (const prefix of candidatePrefixes) {
    if (parsed.byBaseSlug[prefix] && parsed.byBaseSlug[prefix].length > 0) {
      resolvedBaseSlug = prefix;
      availableEfforts = parsed.byBaseSlug[prefix];
      break;
    }
  }

  if (!resolvedBaseSlug) {
    // Fallback if availableSlugs is empty or none matched
    resolvedBaseSlug =
      candidatePrefixes[0] || (defaultFamily ? defaultFamily.defaultBaseSlug : family);
    availableEfforts = defaultFamily
      ? [...defaultFamily.supportedEfforts]
      : ['high', 'medium', 'low'];
  }

  // Step 3: Effort Ladder Fallback
  // EFFORT_LADDER: ['max', 'xhigh', 'high', 'medium', 'low']
  const ladderIndex = EFFORT_LADDER.indexOf(targetEffort);
  const startIndex = ladderIndex >= 0 ? ladderIndex : 2; // default high

  let resolvedEffort = null;
  // Walk down the ladder
  for (let i = startIndex; i < EFFORT_LADDER.length; i++) {
    const candidateEffort = EFFORT_LADDER[i];
    if (availableEfforts.includes(candidateEffort)) {
      resolvedEffort = candidateEffort;
      break;
    }
  }

  // If none below exist, pick highest available effort for that base slug
  if (!resolvedEffort) {
    for (let i = 0; i < EFFORT_LADDER.length; i++) {
      const candidateEffort = EFFORT_LADDER[i];
      if (availableEfforts.includes(candidateEffort)) {
        resolvedEffort = candidateEffort;
        break;
      }
    }
  }

  if (!resolvedEffort) {
    resolvedEffort = targetEffort;
  }

  const resolvedSlug = `${resolvedBaseSlug}-${resolvedEffort}`;
  const downgraded = resolvedEffort !== targetEffort;

  return {
    resolvedSlug,
    resolvedBaseSlug,
    targetEffort,
    resolvedEffort,
    downgraded,
  };
}

/**
 * Load model configuration from .state/models.json
 */
export function loadModelConfig(stateDir) {
  if (!stateDir) return { families: {}, workers: {} };
  const configPath = path.join(stateDir, 'models.json');
  if (!fs.existsSync(configPath)) {
    return { families: {}, workers: {} };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      families: parsed.families || {},
      workers: parsed.workers || {},
    };
  } catch {
    return { families: {}, workers: {} };
  }
}

/**
 * Save model configuration to .state/models.json atomically.
 */
export function saveModelConfig(stateDir, configUpdate = {}) {
  if (!stateDir) return { families: {}, workers: {} };
  fs.mkdirSync(stateDir, { recursive: true });
  const existing = loadModelConfig(stateDir);

  const updated = {
    families: {
      ...existing.families,
      ...(configUpdate.families || {}),
    },
    workers: {
      ...existing.workers,
      ...(configUpdate.workers || {}),
    },
  };

  const configPath = path.join(stateDir, 'models.json');
  const tempPath = `${configPath}.tmp.${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(updated, null, 2), 'utf8');
  fs.renameSync(tempPath, configPath);

  return updated;
}

/**
 * Resolves model and effort for all workers in WORKER_REGISTRY.
 */
export function resolveAllWorkerModels({ stateDir, availableSlugs, execFn } = {}) {
  const config = stateDir ? loadModelConfig(stateDir) : { families: {}, workers: {} };

  let detectedSlugs = availableSlugs;
  if (!detectedSlugs || !Array.isArray(detectedSlugs)) {
    const detected = detectAvailableModels({ execFn });
    detectedSlugs = detected.slugs;
  }

  const workers = {};
  for (const [workerId, workerDef] of Object.entries(WORKER_REGISTRY)) {
    const workerOverride = config.workers?.[workerId] || {};
    const family = workerOverride.family || workerDef.modelFamily || workerDef.modelTier;
    const targetEffort = workerOverride.targetEffort || workerDef.targetEffort || 'high';

    let resolved;
    if (workerOverride.pinnedSlug) {
      const match = workerOverride.pinnedSlug.match(/^(.*?)-(max|xhigh|high|medium|low)$/);
      const resEffort = match ? match[2] : targetEffort;
      const resBase = match ? match[1] : workerOverride.pinnedSlug;
      resolved = {
        resolvedSlug: workerOverride.pinnedSlug,
        resolvedBaseSlug: resBase,
        targetEffort,
        resolvedEffort: resEffort,
        downgraded: resEffort !== targetEffort,
      };
    } else {
      resolved = resolveBestEffortSlug({
        family,
        targetEffort,
        availableSlugs: detectedSlugs,
        familyOverrides: config.families || {},
      });
    }

    workers[workerId] = {
      workerId,
      role: workerDef.role,
      modelTier: workerDef.modelTier,
      stageId: workerDef.stageId || null,
      isBackground: workerDef.isBackground,
      family,
      targetEffort,
      resolvedEffort: resolved.resolvedEffort,
      resolvedBaseSlug: resolved.resolvedBaseSlug,
      resolvedSlug: resolved.resolvedSlug,
      downgraded: resolved.downgraded,
    };
  }

  return {
    detectedSlugs,
    families: config.families || {},
    workers,
  };
}

/**
 * Updates YAML frontmatter in agents/<workerId>.md preserving model: <modelTier>
 * and recording # pinnedSlug: <resolvedSlug> and # targetEffort: <targetEffort>.
 */
export function applyPinnedModelsToAgents({
  repoRoot = process.cwd(),
  stateDir,
  resolvedWorkers,
  dryRun = false,
} = {}) {
  let workers = resolvedWorkers;
  if (!workers) {
    const res = resolveAllWorkerModels({ stateDir, repoRoot });
    workers = res.workers;
  }

  const updatedFiles = [];
  const unchangedFiles = [];

  for (const [workerId, workerInfo] of Object.entries(workers)) {
    const agentPath = path.join(repoRoot, 'agents', `${workerId}.md`);
    if (!fs.existsSync(agentPath)) continue;

    const content = fs.readFileSync(agentPath, 'utf8');
    const slug = workerInfo.resolvedSlug || WORKER_REGISTRY[workerId]?.pinnedSlug;
    if (!slug) continue;

    const modelTier =
      workerInfo.modelTier || WORKER_REGISTRY[workerId]?.modelTier || 'pro';
    const targetEffort =
      workerInfo.targetEffort ||
      workerInfo.resolvedEffort ||
      WORKER_REGISTRY[workerId]?.targetEffort ||
      'high';

    const newline = content.includes('\r\n') ? '\r\n' : '\n';
    const regex = /^model:\s*[^\r\n]+(?:\r?\n#\s*(?:pinnedSlug|targetEffort):\s*[^\r\n]+){0,2}/m;
    const replacement = `model: ${modelTier}${newline}# pinnedSlug: ${slug}${newline}# targetEffort: ${targetEffort}`;
    const updatedContent = content.replace(regex, replacement);
    const relPath = path.posix.join('agents', `${workerId}.md`);

    if (updatedContent !== content) {
      if (!dryRun) {
        fs.writeFileSync(agentPath, updatedContent, 'utf8');
      }
      updatedFiles.push(relPath);
    } else {
      unchangedFiles.push(relPath);
    }
  }

  return { updatedFiles, unchangedFiles };
}
