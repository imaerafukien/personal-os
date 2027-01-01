import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  EFFORT_LADDER,
  DEFAULT_MODEL_FAMILIES,
  WORKER_REGISTRY,
  DEFAULT_ROLE_POOLS,
  MODEL_BASE_EFFORTS,
  DEFAULT_COOLDOWN_TTL_MS,
  getMergedWorkerRegistry,
} from '../domain/registry.mjs';

const UNIT_MS = Object.freeze({
  days: 24 * 60 * 60 * 1000,
  day: 24 * 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  hours: 60 * 60 * 1000,
  hour: 60 * 60 * 1000,
  hrs: 60 * 60 * 1000,
  hr: 60 * 60 * 1000,
  h: 60 * 60 * 1000,
  minutes: 60 * 1000,
  minute: 60 * 1000,
  mins: 60 * 1000,
  min: 60 * 1000,
  m: 60 * 1000,
  seconds: 1000,
  second: 1000,
  secs: 1000,
  sec: 1000,
  s: 1000,
});

const STRICT_DURATION_RE =
  /^(?:\s*\d+(?:\.\d+)?\s*(?:days?|hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec|d|h|m|s)(?![a-z]))+\s*$/i;

const TOKEN_PATTERN =
  /(\d+(?:\.\d+)?)\s*(days?|hours?|hrs?|hr|minutes?|mins?|min|seconds?|secs?|sec|d|h|m|s)(?![a-z])/gi;

/**
 * Parses a cooldown duration string into milliseconds.
 * Supports 'Xd Yh Zm', '5h', '30m', 'resets in 2h 15m', compound '3h20m', '1d2h30m',
 * ISO dates, and defaults untimed / invalid values to DEFAULT_COOLDOWN_TTL_MS (5h = 18000000 ms).
 *
 * When options.strict === true, returns null if unparseable, invalid, or non-positive.
 *
 * @param {string} [durationStr]
 * @param {object} [options]
 * @param {boolean} [options.strict=false]
 * @param {number} [options.now=Date.now()]
 * @returns {number|null} duration in milliseconds or null if strict and invalid
 */
export function parseCooldownDuration(durationStr, { strict = false, now = Date.now() } = {}) {
  if (!durationStr || typeof durationStr !== 'string') {
    return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
  }
  const trimmed = durationStr.trim();
  if (!trimmed) {
    return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
  }

  // 1. ISO-8601 future timestamp check
  if (/^\d{4}-\d{2}-\d{2}T/i.test(trimmed)) {
    const targetTime = new Date(trimmed).getTime();
    if (!Number.isNaN(targetTime)) {
      const diff = targetTime - now;
      if (diff > 0) return diff;
      return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
    }
    return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
  }

  // 2. Positive integer milliseconds check
  if (/^\d+$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    if (num > 0) return num;
    return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
  }

  // 3. Strict mode validation: entire string must match valid duration tokens
  if (strict) {
    if (!STRICT_DURATION_RE.test(trimmed)) {
      return null;
    }
  }

  // 4. Token parsing
  let totalMs = 0;
  let matchedAny = false;
  let match;
  const tokenRegex = new RegExp(TOKEN_PATTERN.source, TOKEN_PATTERN.flags);

  while ((match = tokenRegex.exec(trimmed)) !== null) {
    matchedAny = true;
    const val = parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    const mult = UNIT_MS[unit];
    if (mult) {
      totalMs += val * mult;
    }
  }

  if (matchedAny && totalMs > 0) {
    return Math.round(totalMs);
  }

  return strict ? null : DEFAULT_COOLDOWN_TTL_MS;
}

/**
 * Mines quota failure signals (429 / RESOURCE_EXHAUSTED / quota exceeded)
 * and returns telemetry containing model slug and retry information.
 *
 * @param {string} [errorText]
 * @returns {{ isQuota: boolean, baseSlug: string|null, retryAfterMs: number|null, reason: string|null }}
 */
export function extractQuotaFailureTelemetry(errorText) {
  if (!errorText || typeof errorText !== 'string') {
    return { isQuota: false, baseSlug: null, retryAfterMs: null, reason: null };
  }

  const isQuota = /\b(429|RESOURCE_EXHAUSTED|Quota exceeded|rate limit|Too Many Requests|exhausted)\b/i.test(
    errorText
  );
  if (!isQuota) {
    return { isQuota: false, baseSlug: null, retryAfterMs: null, reason: null };
  }

  let baseSlug = null;
  const allKnownBases = [
    ...Object.keys(MODEL_BASE_EFFORTS),
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-4-argon',
    'gemini-4-carbon',
    'gemini-4-flash',
    'gemini-3.8-flash',
    'claude-opus-5-5',
    'claude-sonnet-5-5',
  ];

  for (const base of allKnownBases) {
    const reg = new RegExp(`\\b${base}\\b`, 'i');
    if (reg.test(errorText)) {
      baseSlug = base;
      break;
    }
  }

  let retryAfterMs = null;
  const retryMatch = errorText.match(/retry-after:\s*([^\r\n]+)|resets in\s*([^\r\n.]+)/i);
  if (retryMatch) {
    retryAfterMs = parseCooldownDuration(retryMatch[1] || retryMatch[2]);
  }

  return {
    isQuota: true,
    baseSlug,
    retryAfterMs,
    reason: errorText.slice(0, 300),
  };
}

/**
 * Checks if a given model base slug is in an active cooldown window.
 *
 * @param {string} baseSlug
 * @param {object} [cooldownLedger={}]
 * @param {number} [now=Date.now()]
 * @returns {{ inCooldown: boolean, retryAfter: string|null, remainingMs: number, reason: string|null }}
 */
export function isModelInCooldown(baseSlug, cooldownLedger = {}, now = Date.now()) {
  if (!baseSlug || !cooldownLedger || !cooldownLedger[baseSlug]) {
    return { inCooldown: false, retryAfter: null, remainingMs: 0, reason: null };
  }
  const entry = cooldownLedger[baseSlug];
  const retryTime = new Date(entry.retryAfter).getTime();
  if (Number.isNaN(retryTime) || retryTime <= now) {
    return { inCooldown: false, retryAfter: entry.retryAfter, remainingMs: 0, reason: entry.reason || null };
  }
  return {
    inCooldown: true,
    retryAfter: entry.retryAfter,
    remainingMs: retryTime - now,
    reason: entry.reason || 'Quota cooldown',
  };
}

/**
 * Removes expired cooldown entries from the ledger.
 *
 * @param {object} [cooldownLedger={}]
 * @param {number} [now=Date.now()]
 * @returns {object} cleaned ledger
 */
export function cleanExpiredCooldowns(cooldownLedger = {}, now = Date.now()) {
  if (!cooldownLedger || typeof cooldownLedger !== 'object') return {};
  const cleaned = {};
  for (const [slug, entry] of Object.entries(cooldownLedger)) {
    if (entry && entry.retryAfter) {
      const retryTime = new Date(entry.retryAfter).getTime();
      if (!Number.isNaN(retryTime) && retryTime > now) {
        cleaned[slug] = entry;
      }
    }
  }
  return cleaned;
}

/**
 * Normalizes raw models.json configuration by supplying baseline rolePools,
 * catalog, and cooldownLedger defaults without mutating raw input.
 *
 * @param {object} [rawConfig={}]
 * @returns {object} normalized configuration
 */
export function normalizeModelConfig(rawConfig = {}) {
  return {
    version: rawConfig.version || 2,
    rolePools: rawConfig.rolePools
      ? { ...DEFAULT_ROLE_POOLS, ...rawConfig.rolePools }
      : { ...DEFAULT_ROLE_POOLS },
    catalog: rawConfig.catalog || {},
    families: rawConfig.families || {},
    workers: rawConfig.workers || {},
    cooldownLedger: rawConfig.cooldownLedger || {},
  };
}

/**
 * Loads raw model configuration from .state/models.json.
 * MUST return EXACTLY { families: {}, workers: {} } if models.json is missing on disk
 * to satisfy test/mise.test.mjs line 2105.
 *
 * @param {string} stateDir
 * @returns {object} raw or loaded configuration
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
      ...(parsed.rolePools ? { rolePools: parsed.rolePools } : {}),
      ...(parsed.catalog ? { catalog: parsed.catalog } : {}),
      ...(parsed.cooldownLedger ? { cooldownLedger: parsed.cooldownLedger } : {}),
      ...(parsed.version ? { version: parsed.version } : {}),
    };
  } catch {
    return { families: {}, workers: {} };
  }
}

/**
 * Helper to load and normalize model configuration.
 *
 * @param {string} stateDir
 * @returns {object} normalized config
 */
export function loadExtendedModelConfig(stateDir) {
  return normalizeModelConfig(loadModelConfig(stateDir));
}

/**
 * Save model configuration to .state/models.json atomically.
 *
 * @param {string} stateDir
 * @param {object} [configUpdate={}]
 * @returns {object} updated config
 */
export function saveModelConfig(stateDir, configUpdate = {}) {
  if (!stateDir) return { families: {}, workers: {} };
  fs.mkdirSync(stateDir, { recursive: true });
  const existing = loadModelConfig(stateDir);

  const updated = {
    version: configUpdate.version || existing.version || 2,
    rolePools: configUpdate.rolePools || existing.rolePools || { ...DEFAULT_ROLE_POOLS },
    catalog: {
      ...(existing.catalog || {}),
      ...(configUpdate.catalog || {}),
    },
    families: {
      ...existing.families,
      ...(configUpdate.families || {}),
    },
    workers: {
      ...existing.workers,
      ...(configUpdate.workers || {}),
    },
    cooldownLedger:
      configUpdate.cooldownLedger !== undefined
        ? configUpdate.cooldownLedger
        : (existing.cooldownLedger || {}),
  };

  const configPath = path.join(stateDir, 'models.json');
  const tempPath = `${configPath}.tmp.${Date.now()}`;
  fs.writeFileSync(tempPath, JSON.stringify(updated, null, 2), 'utf8');
  fs.renameSync(tempPath, configPath);

  return updated;
}

/**
 * Records a model cooldown in the persistent cooldown ledger.
 *
 * @param {object} params
 * @param {string} [params.stateDir]
 * @param {string} params.baseSlug
 * @param {string} [params.duration='5h']
 * @param {string} [params.reason='Quota exhaustion']
 * @param {number} [params.now=Date.now()]
 * @returns {object} updated cooldown ledger
 */
export function recordModelCooldown({
  stateDir,
  baseSlug,
  duration = '5h',
  reason = 'Quota exhaustion',
  now = Date.now(),
}) {
  if (!baseSlug) throw new Error('recordModelCooldown requires baseSlug');
  const isIsoDate = typeof duration === 'string' && /^\d{4}-\d{2}-\d{2}T/i.test(duration.trim());
  const ttlMs = parseCooldownDuration(duration, { now });
  const throttledAt = new Date(now).toISOString();
  const retryAfter = isIsoDate
    ? new Date(duration.trim()).toISOString()
    : new Date(now + ttlMs).toISOString();

  const currentConfig = stateDir ? loadModelConfig(stateDir) : {};
  const currentLedger = currentConfig.cooldownLedger || {};
  const existingEntry = currentLedger[baseSlug] || {};

  const updatedLedger = {
    ...currentLedger,
    [baseSlug]: {
      throttledAt,
      retryAfter,
      reason,
      failureCount: (existingEntry.failureCount || 0) + 1,
    },
  };

  if (stateDir) {
    saveModelConfig(stateDir, { cooldownLedger: updatedLedger });
  }
  return updatedLedger;
}

/**
 * Clears a specific model cooldown or all cooldowns from the ledger.
 *
 * @param {object} params
 * @param {string} [params.stateDir]
 * @param {string} params.baseSlug - model slug or 'all'
 * @returns {object} updated cooldown ledger
 */
export function clearModelCooldown({ stateDir, baseSlug }) {
  if (!baseSlug) throw new Error('clearModelCooldown requires baseSlug or "all"');
  const currentConfig = stateDir ? loadModelConfig(stateDir) : {};
  let updatedLedger = { ...(currentConfig.cooldownLedger || {}) };

  if (baseSlug === 'all') {
    updatedLedger = {};
  } else {
    delete updatedLedger[baseSlug];
  }

  if (stateDir) {
    saveModelConfig(stateDir, { cooldownLedger: updatedLedger });
  }
  return updatedLedger;
}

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
      if (!slugs.includes(token)) slugs.push(token);
      if (!byBaseSlug[token]) byBaseSlug[token] = [];
    }
  }

  return { slugs, byBaseSlug };
}

/**
 * Maps quota group names and bucket IDs to model base slugs.
 * - Group "Gemini 4 Argon" (or bucket id containing argon) -> ['gemini-4-argon']
 * - Group "Claude and GPT models" (or bucket id starting with 3p-) -> ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-oss-120b']
 * - Group "Gemini Models" (or bucket id starting with gemini- excluding argon) -> ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-4-hydrogen', 'gemini-4-flash', 'gemini-3.8-flash']
 *
 * @param {string} [groupName='']
 * @param {string} [bucketId='']
 * @returns {string[]} model base slugs
 */
export function mapQuotaBucketToModels(groupName = '', bucketId = '') {
  const gName = (groupName || '').toLowerCase();
  const bId = (bucketId || '').toLowerCase();

  if (gName.includes('argon') || bId.includes('argon')) {
    return ['gemini-4-argon'];
  }
  if (gName.includes('claude') || gName.includes('gpt') || bId.startsWith('3p-')) {
    return ['claude-opus-5-5', 'claude-sonnet-5-5', 'gpt-oss-120b'];
  }
  if (
    gName.includes('gemini') ||
    (bId.startsWith('gemini-') && !bId.includes('argon'))
  ) {
    return [
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-4-argon',
      'gemini-4-hydrogen',
      'gemini-4-flash',
      'gemini-3.8-flash',
    ];
  }
  return [];
}

/**
 * Parses the raw JSON output of `agy -p "/usage" --output-format json`.
 * Maps groups and buckets to affected model base slugs.
 *
 * @param {string|object} rawJson
 * @returns {{ ok: boolean, groups: Array<object>, status: string, error?: string }}
 */
export function parseAgyUsageOutput(rawJson) {
  if (!rawJson) {
    return { ok: false, groups: [], error: 'Empty usage output' };
  }
  try {
    const data = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    const rawGroups = data?.command?.data?.groups || [];
    const groups = rawGroups.map((g) => {
      const buckets = (g.buckets || []).map((b) => ({
        id: b.id,
        name: b.name,
        window: b.window,
        remaining_fraction:
          typeof b.remaining_fraction === 'number' ? b.remaining_fraction : 1.0,
        reset_time: b.reset_time || null,
        models: mapQuotaBucketToModels(g.name, b.id),
      }));
      return {
        name: g.name,
        description: g.description || '',
        models: mapQuotaBucketToModels(g.name, ''),
        buckets,
      };
    });
    return {
      ok: data?.status === 'SUCCESS' || groups.length > 0,
      status: data?.status || 'UNKNOWN',
      groups,
    };
  } catch (err) {
    return {
      ok: false,
      groups: [],
      error: `Failed to parse agy /usage JSON: ${err.message}`,
    };
  }
}

/**
 * Probes live agy quota using `agy -p "/usage" --output-format json`.
 * Enforces automated cooldown recording for exhausted buckets and automated
 * cooldown clearing when live quota recovers.
 *
 * @param {object} params
 * @param {string} [params.stateDir]
 * @param {Function} [params.execFn]
 * @param {number} [params.reserveThreshold=0.0]
 * @param {number} [params.now=Date.now()]
 * @param {boolean} [params.dryRun=false]
 * @returns {{
 *   ok: boolean,
 *   groups: Array<object>,
 *   triggeredCooldowns: Array<object>,
 *   clearedCooldowns: Array<object>,
 *   error?: string
 * }}
 */
export function probeAgyUsageQuota({
  stateDir,
  execFn,
  reserveThreshold = 0.0,
  now = Date.now(),
  dryRun = false,
} = {}) {
  let stdout;
  try {
    const run =
      execFn ||
      (() =>
        execSync('agy -p "/usage" --output-format json', {
          encoding: 'utf8',
          timeout: 10000,
          stdio: ['pipe', 'pipe', 'pipe'],
        }));
    stdout = run();
  } catch (err) {
    return {
      ok: false,
      groups: [],
      triggeredCooldowns: [],
      clearedCooldowns: [],
      error: `Failed to run agy /usage probe: ${err.message}`,
    };
  }

  const parsed = parseAgyUsageOutput(stdout);
  if (!parsed.ok) {
    return {
      ok: false,
      groups: parsed.groups || [],
      triggeredCooldowns: [],
      clearedCooldowns: [],
      error: parsed.error || 'Invalid usage output',
    };
  }

  const triggeredCooldowns = [];
  const clearedCooldowns = [];
  const triggeredByModel = new Map();

  // 1. Check for exhausted buckets exceeding reserve threshold
  for (const group of parsed.groups) {
    for (const bucket of group.buckets) {
      const isExhausted = bucket.remaining_fraction <= reserveThreshold;
      const resetMs = bucket.reset_time ? new Date(bucket.reset_time).getTime() : NaN;
      const isFuture = !Number.isNaN(resetMs) && resetMs > now;

      if (isExhausted && isFuture) {
        for (const baseSlug of bucket.models) {
          const existing = triggeredByModel.get(baseSlug);
          if (!existing || resetMs > existing.resetMs) {
            triggeredByModel.set(baseSlug, {
              baseSlug,
              bucketId: bucket.id,
              remainingFraction: bucket.remaining_fraction,
              resetTime: bucket.reset_time,
              resetMs,
              reason: `Live agy /usage quota exhausted (${bucket.id}: ${Math.round(bucket.remaining_fraction * 100)}%)`,
            });
          }
        }
      }
    }
  }

  for (const tc of triggeredByModel.values()) {
    if (!dryRun && stateDir) {
      recordModelCooldown({
        stateDir,
        baseSlug: tc.baseSlug,
        duration: tc.resetTime,
        reason: tc.reason,
        now,
      });
    }
    triggeredCooldowns.push({
      baseSlug: tc.baseSlug,
      bucketId: tc.bucketId,
      remainingFraction: tc.remainingFraction,
      resetTime: tc.resetTime,
      reason: tc.reason,
    });
  }

  // 2. Check for stale cooldowns to automatically clear when quota recovered
  const currentConfig = stateDir ? loadModelConfig(stateDir) : {};
  const ledger = currentConfig.cooldownLedger || {};

  for (const [baseSlug, entry] of Object.entries(ledger)) {
    if (triggeredByModel.has(baseSlug)) {
      continue;
    }

    const isUsageOr429Reason =
      typeof entry?.reason === 'string' &&
      (/\b429\b/i.test(entry.reason) ||
        /\/usage/i.test(entry.reason) ||
        /live agy/i.test(entry.reason) ||
        /quota/i.test(entry.reason));

    if (isUsageOr429Reason) {
      const mappedBuckets = [];
      for (const group of parsed.groups) {
        for (const bucket of group.buckets) {
          if (bucket.models.includes(baseSlug)) {
            mappedBuckets.push(bucket);
          }
        }
      }

      if (mappedBuckets.length > 0) {
        const allHealthy = mappedBuckets.every((b) => b.remaining_fraction > reserveThreshold);
        if (allHealthy) {
          if (!dryRun && stateDir) {
            clearModelCooldown({ stateDir, baseSlug });
          }
          clearedCooldowns.push({
            baseSlug,
            reason: entry.reason,
          });
        }
      }
    }
  }

  return {
    ok: true,
    groups: parsed.groups,
    triggeredCooldowns,
    clearedCooldowns,
  };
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
 * Resolves best effort slug matching existing test assertions.
 * MUST return EXACTLY { resolvedSlug, resolvedBaseSlug, targetEffort, resolvedEffort, downgraded }
 * with ZERO extra properties to satisfy test/mise.test.mjs lines 2055-2080.
 *
 * @param {object} params
 * @param {string} params.family
 * @param {string} [params.targetEffort='high']
 * @param {string[]} [params.availableSlugs=[]]
 * @param {object} [params.familyOverrides={}]
 * @returns {{ resolvedSlug: string, resolvedBaseSlug: string, targetEffort: string, resolvedEffort: string, downgraded: boolean }}
 */
export function resolveBestEffortSlug({
  family,
  targetEffort = 'high',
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
    resolvedBaseSlug =
      candidatePrefixes[0] || (defaultFamily ? defaultFamily.defaultBaseSlug : family);
    availableEfforts = defaultFamily
      ? [...defaultFamily.supportedEfforts]
      : ['high', 'medium', 'low'];
  }

  // Step 3: Effort Ladder Fallback
  const ladderIndex = EFFORT_LADDER.indexOf(targetEffort);
  const startIndex = ladderIndex >= 0 ? ladderIndex : 2;

  let resolvedEffort = null;
  for (let i = startIndex; i < EFFORT_LADDER.length; i++) {
    const candidateEffort = EFFORT_LADDER[i];
    if (availableEfforts.includes(candidateEffort)) {
      resolvedEffort = candidateEffort;
      break;
    }
  }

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
 * Resolves best model slug using priority role chains, cooldown ledger filtering,
 * available agy models matching, and the Funnel Effort Invariant.
 *
 * @param {object} params
 * @param {string} [params.workerId]
 * @param {string} [params.rolePool]
 * @param {string} [params.family]
 * @param {string} [params.targetEffort='high']
 * @param {string[]} [params.availableSlugs=[]]
 * @param {object} [params.config={}]
 * @param {object} [params.cooldownLedger={}]
 * @param {object} [params.catalog={}]
 * @param {number} [params.now=Date.now()]
 * @returns {{
 *   resolvedSlug: string,
 *   resolvedBaseSlug: string,
 *   targetEffort: string,
 *   resolvedEffort: string,
 *   downgraded: boolean,
 *   activeFallback: boolean,
 *   priorityIndex: number,
 *   chainUsed: string[],
 *   reason: string
 * }}
 */
export function resolveModelWithFallback({
  workerId,
  rolePool,
  family,
  targetEffort = 'high',
  availableSlugs = [],
  config = {},
  cooldownLedger = {},
  catalog = {},
  workerDef: providedWorkerDef = null,
  now = Date.now(),
} = {}) {
  let effectivePool = rolePool;
  const workerDef = providedWorkerDef || (workerId ? WORKER_REGISTRY[workerId] : null);

  if (!effectivePool) {
    if (workerDef && workerDef.rolePool) {
      effectivePool = workerDef.rolePool;
    } else if (family && (DEFAULT_ROLE_POOLS[family] || config.rolePools?.[family])) {
      effectivePool = family;
    } else {
      effectivePool = 'flash';
    }
  }

  let poolChain =
    (config.rolePools && config.rolePools[effectivePool]) ||
    DEFAULT_ROLE_POOLS[effectivePool] ||
    (family && DEFAULT_MODEL_FAMILIES[family]?.preferredPrefixes) ||
    ['gemini-4-hydrogen', 'gemini-4-neon'];

  if (workerDef?.strictPin && workerDef?.pinnedSlug) {
    const strictMatch = workerDef.pinnedSlug.match(/^(.*?)-(max|xhigh|high|medium|low)$/);
    if (strictMatch) {
      poolChain = [strictMatch[1]];
    }
  }

  const candidates = [...poolChain];

  const familyKey = family || (workerDef ? workerDef.modelFamily || workerDef.modelTier : null);
  if (!workerDef?.strictPin && familyKey && config.families && config.families[familyKey]) {
    const familyOverride = config.families[familyKey];
    if (!candidates.includes(familyOverride)) {
      candidates.unshift(familyOverride);
    } else {
      const idx = candidates.indexOf(familyOverride);
      candidates.splice(idx, 1);
      candidates.unshift(familyOverride);
    }
  }

  const hasAvailableSlugs = Array.isArray(availableSlugs) && availableSlugs.length > 0;
  const parsedAgy = hasAvailableSlugs ? parseAgyModelsOutput(availableSlugs.join('\n')) : null;

  const effectiveLedger = cleanExpiredCooldowns(
    cooldownLedger || config.cooldownLedger || {},
    now
  );

  let selectedCandidate = null;
  let selectedIndex = 0;
  let activeFallback = false;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const inCooldown = isModelInCooldown(candidate, effectiveLedger, now).inCooldown;
    if (inCooldown) {
      continue;
    }

    if (hasAvailableSlugs) {
      const isAvailableInAgy = parsedAgy.byBaseSlug[candidate] && parsedAgy.byBaseSlug[candidate].length > 0;
      if (!isAvailableInAgy) {
        continue;
      }
    }

    selectedCandidate = candidate;
    selectedIndex = i;
    activeFallback = i > 0;
    break;
  }

  if (!selectedCandidate) {
    selectedCandidate = candidates[0];
    selectedIndex = 0;
    activeFallback = candidates.length > 1;
  }

  let candidateEfforts = null;
  if (hasAvailableSlugs && parsedAgy.byBaseSlug[selectedCandidate]) {
    candidateEfforts = parsedAgy.byBaseSlug[selectedCandidate];
  } else if (catalog && catalog[selectedCandidate]?.efforts) {
    candidateEfforts = catalog[selectedCandidate].efforts;
  } else if (config.catalog && config.catalog[selectedCandidate]?.efforts) {
    candidateEfforts = config.catalog[selectedCandidate].efforts;
  } else if (MODEL_BASE_EFFORTS[selectedCandidate]) {
    candidateEfforts = [...MODEL_BASE_EFFORTS[selectedCandidate]];
  } else if (DEFAULT_MODEL_FAMILIES[selectedCandidate]?.supportedEfforts) {
    candidateEfforts = [...DEFAULT_MODEL_FAMILIES[selectedCandidate].supportedEfforts];
  } else {
    candidateEfforts = ['high', 'medium', 'low'];
  }

  const effectiveTargetEffort =
    (workerDef?.modelEfforts && workerDef.modelEfforts[selectedCandidate]) || targetEffort;

  const effortUnsupported = Array.isArray(candidateEfforts) && candidateEfforts.length === 0;
  let resolvedEffort = null;
  if (!effortUnsupported) {
    const ladderIndex = EFFORT_LADDER.indexOf(effectiveTargetEffort);
    const startIndex = ladderIndex >= 0 ? ladderIndex : 2;
    for (let i = startIndex; i < EFFORT_LADDER.length; i++) {
      if (candidateEfforts.includes(EFFORT_LADDER[i])) {
        resolvedEffort = EFFORT_LADDER[i];
        break;
      }
    }
    if (!resolvedEffort) {
      for (let i = 0; i < EFFORT_LADDER.length; i++) {
        if (candidateEfforts.includes(EFFORT_LADDER[i])) {
          resolvedEffort = EFFORT_LADDER[i];
          break;
        }
      }
    }
    if (!resolvedEffort) {
      resolvedEffort = effectiveTargetEffort;
    }
  }

  const resolvedSlug = resolvedEffort ? `${selectedCandidate}-${resolvedEffort}` : selectedCandidate;
  const effortAdjusted = resolvedEffort !== targetEffort;
  const targetIndex = EFFORT_LADDER.indexOf(targetEffort);
  const resolvedIndex = EFFORT_LADDER.indexOf(resolvedEffort);
  const effortUpgraded =
    targetIndex >= 0 && resolvedIndex >= 0 ? resolvedIndex < targetIndex : false;
  const downgraded = effortAdjusted;
  const reason = activeFallback
    ? `Fallback to ${selectedCandidate} (priority ${selectedIndex})`
    : 'Primary model resolved';

  return {
    resolvedSlug,
    resolvedBaseSlug: selectedCandidate,
    targetEffort,
    resolvedEffort,
    downgraded,
    effortAdjusted,
    effortUpgraded,
    activeFallback,
    priorityIndex: selectedIndex,
    chainUsed: candidates,
    reason,
  };
}

/**
 * Resolves model assignments for all workers in WORKER_REGISTRY.
 * Uses loadExtendedModelConfig(stateDir) internally to populate pools.
 *
 * @param {object} params
 * @param {string} [params.stateDir]
 * @param {string} [params.repoRoot]
 * @param {string[]} [params.availableSlugs]
 * @param {Function} [params.execFn]
 * @returns {{
 *   detectedSlugs: string[],
 *   families: Record<string, string>,
 *   rolePools: Record<string, string[]>,
 *   catalog: Record<string, object>,
 *   cooldownLedger: Record<string, object>,
 *   workers: Record<string, object>,
 *   timestamp: string
 * }}
 */
export function resolveAllWorkerModels({ stateDir, repoRoot, availableSlugs, execFn } = {}) {
  const config = stateDir ? loadExtendedModelConfig(stateDir) : normalizeModelConfig({});

  let detectedSlugs = availableSlugs;
  if (!detectedSlugs || !Array.isArray(detectedSlugs)) {
    const detected = detectAvailableModels({ execFn });
    detectedSlugs = detected.slugs;
  }

  const workers = {};
  const workerRegistry = getMergedWorkerRegistry(stateDir);
  for (const [workerId, workerDef] of Object.entries(workerRegistry)) {
    const workerOverride = config.workers?.[workerId] || {};
    const family = workerOverride.family || workerDef.modelFamily || workerDef.modelTier;
    const rolePool = workerOverride.rolePool || workerDef.rolePool || 'flash';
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
        activeFallback: false,
        priorityIndex: 0,
        chainUsed: [resBase],
        reason: 'Explicit pinnedSlug override',
      };
    } else {
      resolved = resolveModelWithFallback({
        workerId,
        rolePool,
        family,
        targetEffort,
        availableSlugs: detectedSlugs,
        config,
        cooldownLedger: config.cooldownLedger,
        catalog: config.catalog,
        workerDef,
      });
    }

    workers[workerId] = {
      workerId,
      role: workerDef.role,
      modelTier: workerDef.modelTier,
      stageId: workerDef.stageId || null,
      isBackground: workerDef.isBackground,
      family,
      rolePool,
      targetEffort,
      resolvedEffort: resolved.resolvedEffort,
      resolvedBaseSlug: resolved.resolvedBaseSlug,
      resolvedSlug: resolved.resolvedSlug,
      downgraded: resolved.downgraded,
      effortAdjusted: Boolean(resolved.effortAdjusted),
      effortUpgraded: Boolean(resolved.effortUpgraded),
      activeFallback: Boolean(resolved.activeFallback),
      priorityIndex: resolved.priorityIndex ?? 0,
      chainUsed: resolved.chainUsed || [],
      reason: resolved.reason || '',
    };
  }

  return {
    detectedSlugs,
    families: config.families || {},
    rolePools: config.rolePools || DEFAULT_ROLE_POOLS,
    catalog: config.catalog || {},
    cooldownLedger: config.cooldownLedger || {},
    workers,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Writes resolved models to agents/*.md frontmatter with strict cooldown fallback preservation.
 *
 * COOLDOWN FALLBACK PRESERVATION CONTRACT:
 * 1. If workerInfo.activeFallback === true:
 *    - DO NOT overwrite # pinnedSlug: <baselinePinnedSlug>. Retain baseline!
 *    - Append or update # activeSlug: <resolvedSlug> and # fallbackReason: <reason>.
 * 2. If !workerInfo.activeFallback:
 *    - Update # pinnedSlug: <resolvedSlug>.
 *    - Remove any stale # activeSlug or # fallbackReason lines.
 * 3. Frontmatter model: field MUST ALWAYS be valid (pro, flash, inherit).
 *
 * @param {object} params
 * @param {string} [params.repoRoot=process.cwd()]
 * @param {string} [params.stateDir]
 * @param {Record<string, object>} [params.resolvedWorkers]
 * @param {boolean} [params.dryRun=false]
 * @returns {{ updatedFiles: string[], unchangedFiles: string[] }}
 */
export function applyPinnedModelsToAgents({
  repoRoot = process.cwd(),
  stateDir,
  resolvedWorkers,
  dryRun = false,
} = {}) {
  const hasExplicitWorkers = Boolean(resolvedWorkers);
  let workers = resolvedWorkers;
  if (!workers) {
    const res = resolveAllWorkerModels({ stateDir, repoRoot });
    workers = res.workers;
  }

  const config = !hasExplicitWorkers && stateDir ? loadExtendedModelConfig(stateDir) : {};
  const updatedFiles = [];
  const unchangedFiles = [];

  const workerRegistry = getMergedWorkerRegistry(stateDir);
  for (const [workerId, workerInfo] of Object.entries(workers)) {
    const agentPath = path.join(repoRoot, 'agents', `${workerId}.md`);
    if (!fs.existsSync(agentPath)) continue;

    const content = fs.readFileSync(agentPath, 'utf8');
    const workerDef = workerRegistry[workerId];
    const modelTier = workerInfo.modelTier || workerDef?.modelTier || 'pro';
    const targetEffort =
      workerInfo.targetEffort ||
      workerInfo.resolvedEffort ||
      workerDef?.targetEffort ||
      'high';

    const newline = content.includes('\r\n') ? '\r\n' : '\n';
    const regex = /^model:\s*[^\r\n]+(?:\r?\n#\s*(?:pinnedSlug|targetEffort|activeSlug|fallbackReason):\s*[^\r\n]+)*/m;

    let replacement;
    if (hasExplicitWorkers) {
      if (workerInfo.activeFallback) {
        const baselineSlug = workerDef?.pinnedSlug || workerInfo.resolvedSlug;
        replacement = `model: ${modelTier}${newline}# pinnedSlug: ${baselineSlug}${newline}# targetEffort: ${targetEffort}${newline}# activeSlug: ${workerInfo.resolvedSlug}${newline}# fallbackReason: ${workerInfo.reason || 'Cooldown fallback'}`;
      } else {
        const activeSlug = workerInfo.resolvedSlug || workerDef?.pinnedSlug;
        replacement = `model: ${modelTier}${newline}# pinnedSlug: ${activeSlug}${newline}# targetEffort: ${targetEffort}`;
      }
    } else {
      const hasWorkerPinOverride = Boolean(config.workers?.[workerId]?.pinnedSlug);
      const shouldPreserveBaseline =
        workerDef?.pinnedSlug &&
        workerInfo.resolvedSlug !== workerDef.pinnedSlug &&
        !hasWorkerPinOverride;

      if (workerInfo.activeFallback) {
        const baselineSlug = workerDef?.pinnedSlug || workerInfo.resolvedSlug;
        replacement = `model: ${modelTier}${newline}# pinnedSlug: ${baselineSlug}${newline}# targetEffort: ${targetEffort}${newline}# activeSlug: ${workerInfo.resolvedSlug}${newline}# fallbackReason: ${workerInfo.reason || 'Cooldown fallback'}`;
      } else if (shouldPreserveBaseline) {
        replacement = `model: ${modelTier}${newline}# pinnedSlug: ${workerDef.pinnedSlug}${newline}# targetEffort: ${targetEffort}${newline}# activeSlug: ${workerInfo.resolvedSlug}`;
      } else {
        const activeSlug = workerInfo.resolvedSlug || workerDef?.pinnedSlug;
        replacement = `model: ${modelTier}${newline}# pinnedSlug: ${activeSlug}${newline}# targetEffort: ${targetEffort}`;
      }
    }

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
