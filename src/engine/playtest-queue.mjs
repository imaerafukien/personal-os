/**
 * @purpose Local-first Tier 1 Playtest Feedback Queue engine persisting atomic playtester reports to .state/playtests/queue.json, enforcing mechanical VERIFIED_BY_CRITIC independent job locks, ingesting external JSON playtest bundles, and formatting compact OPEN_PLAYTEST_FEEDBACK blocks for [DOMAIN_INVARIANTS_CONTRACT].
 * @primitive PlaytestItem, PlaytestQueue, PlaytestContract
 * @invariant Writes to <stateDir>/playtests/queue.json are atomic (temp file + rename); exact normalized (domainId, room, category, note) duplicates while OPEN/IN_PROGRESS corroborate rather than duplicate; VERIFIED_BY_CRITIC requires a COMPLETED independent critic/reviewer job with positive PASS verdict; formatOpenPlaytestContract never exceeds maxChars.
 * @sideEffects Reads and writes <stateDir>/playtests/queue.json; reads <stateDir>/jobs/<verifiedByJobId>.json during VERIFIED_BY_CRITIC transitions; reads external JSON bundle files during importPlaytestBundle.
 * @whyNot Tracking playtest feedback in ad-hoc chat notes causes recurring visual/feel pain points to be forgotten across worker sessions and allows implementers to self-close fixes without independent critic verification.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * @purpose Allowed playtest feedback categories for structured triage and critic routing.
 */
export const PLAYTEST_CATEGORIES = Object.freeze([
  'visibility',
  'rhythm-sync',
  'feel',
  'balance',
  'ux',
  'audio',
  'bug',
]);

/**
 * @purpose Allowed playtest severity ranks ordered from highest urgency (P1) to lowest (P3).
 */
export const PLAYTEST_SEVERITIES = Object.freeze(['P1', 'P2', 'P3']);

/**
 * @purpose Allowed lifecycle statuses for playtest feedback items.
 */
export const PLAYTEST_STATUSES = Object.freeze([
  'OPEN',
  'IN_PROGRESS',
  'FIXED',
  'VERIFIED_BY_CRITIC',
  'WONT_FIX',
]);

/**
 * @purpose Independent critic and reviewer worker pool permitted to satisfy the mechanical VERIFIED_BY_CRITIC lock.
 */
export const PLAYTEST_VERIFIER_WORKERS = Object.freeze([
  'gameplay-critic',
  'visual-critic',
  'outcome-reviewer',
  'app-verifier',
  'self-healer',
]);

const ACTIVE_STATUSES = new Set(['OPEN', 'IN_PROGRESS']);
const SEVERITY_RANK = Object.freeze({ P1: 0, P2: 1, P3: 2 });
const PLAYTEST_VERIFIER_WORKERS_SET = new Set(PLAYTEST_VERIFIER_WORKERS);
const SAFE_JOB_ID_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_DOMAIN_ID_RE = /^[A-Z0-9_-]+$/;

/**
 * @purpose Resolves the canonical queue file path under <stateDir>/playtests/queue.json.
 */
function resolveQueuePath(stateDir) {
  return path.join(stateDir, 'playtests', 'queue.json');
}

/**
 * @purpose Atomically writes JSON content via uniquely named temp file + rename to prevent torn reads.
 * @sideEffects Creates parent directory if missing, writes temporary file, and renames over filePath.
 */
function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Normalizes a string field for case- and whitespace-insensitive deduplication matching.
 */
function normalizeKeyPart(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * @purpose Builds the normalized deduplication tuple key for (domainId, room, category, note).
 */
function buildDedupeKey({ domainId, room, category, note }) {
  return [
    normalizeKeyPart(domainId),
    normalizeKeyPart(room),
    normalizeKeyPart(category),
    normalizeKeyPart(note),
  ].join('\u001f');
}

/**
 * @purpose Extracts the final VERDICT token (PASS, FAIL, or REJECT) from a critic/verifier job response after stripping Markdown emphasis characters.
 * @invariant Mirrors job-dispatcher extractLastResponseVerdict discipline so rubric quotes earlier in a report never override the final verdict.
 */
function extractLastResponseVerdict(response) {
  if (typeof response !== 'string' || !response) return null;
  const cleaned = response.replace(/[*`_]/g, '');
  const matches = [...cleaned.matchAll(/\bVERDICT\s*:\s*(PASS|FAIL|REJECT)\b/gi)];
  if (matches.length === 0) return null;
  return matches[matches.length - 1][1].toUpperCase();
}

/**
 * @purpose Parses and validates an optional numeric timestamp in seconds.
 */
function normalizeTimestampSec(timestampSec) {
  if (timestampSec === null || timestampSec === undefined || timestampSec === '') {
    return null;
  }
  const parsed = Number(timestampSec);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(
      `Invalid timestampSec '${timestampSec}'. Expected a non-negative finite number of seconds.`
    );
  }
  return parsed;
}

/**
 * @purpose Compares two playtest items by severity (P1 -> P2 -> P3), then newest createdAt first.
 */
function comparePlaytestItems(a, b) {
  const rankA = SEVERITY_RANK[a?.severity] ?? 99;
  const rankB = SEVERITY_RANK[b?.severity] ?? 99;
  if (rankA !== rankB) return rankA - rankB;

  const createdA = Date.parse(a?.createdAt || '');
  const createdB = Date.parse(b?.createdAt || '');
  if (Number.isFinite(createdA) && Number.isFinite(createdB) && createdA !== createdB) {
    return createdB - createdA;
  }
  const createdCmp = String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
  if (createdCmp !== 0) return createdCmp;

  const updatedCmp = String(b?.updatedAt || '').localeCompare(String(a?.updatedAt || ''));
  if (updatedCmp !== 0) return updatedCmp;

  return String(b?.id || '').localeCompare(String(a?.id || ''));
}

/**
 * @purpose Mechanically verifies that a critic/reviewer job exists, completed, belongs to the independent critic/reviewer pool, and passed without rejection.
 * @invariant Rejects missing manifests, non-COMPLETED jobs, implementer workers, and FAIL/REJECT/PARTIAL/missing PASS verdicts.
 * @sideEffects Reads <stateDir>/jobs/<verifiedByJobId>.json from disk.
 */
function assertIndependentCriticPassJob({ stateDir, verifiedByJobId }) {
  const trimmedJobId =
    typeof verifiedByJobId === 'string' && verifiedByJobId.trim() ? verifiedByJobId.trim() : null;
  if (!trimmedJobId) {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Transition to 'VERIFIED_BY_CRITIC' requires --verified-by-job <jobId> referencing a COMPLETED independent critic/reviewer PASS job.`
    );
  }
  if (!SAFE_JOB_ID_RE.test(trimmedJobId)) {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Invalid verifiedByJobId '${trimmedJobId}'.`
    );
  }

  const jobPath = path.join(stateDir, 'jobs', `${trimmedJobId}.json`);
  if (!fs.existsSync(jobPath)) {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Verifier job manifest '${trimmedJobId}' not found at ${jobPath}.`
    );
  }

  let verifierJob;
  try {
    verifierJob = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  } catch (err) {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Verifier job manifest '${trimmedJobId}' contains invalid JSON: ${err.message}`
    );
  }

  if (verifierJob.status !== 'COMPLETED') {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Verifier job '${trimmedJobId}' status is '${verifierJob.status}' (must be 'COMPLETED').`
    );
  }

  if (!PLAYTEST_VERIFIER_WORKERS_SET.has(verifierJob.workerId)) {
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Verifier job '${trimmedJobId}' worker '${verifierJob.workerId}' is not in the independent critic/reviewer pool (${PLAYTEST_VERIFIER_WORKERS.join(', ')}).`
    );
  }

  const lastResponseVerdict = extractLastResponseVerdict(verifierJob.response);
  const hasFailedJobVerdict = ['FAIL', 'BOUNCED', 'PARTIAL'].includes(verifierJob.verdict);
  const hasRejectedResponse =
    lastResponseVerdict === 'FAIL' || lastResponseVerdict === 'REJECT';
  const hasPositivePassEvidence =
    lastResponseVerdict === 'PASS' || verifierJob.verdict === 'PASS';

  if (hasFailedJobVerdict || hasRejectedResponse || !hasPositivePassEvidence) {
    const effectiveVerdict = hasRejectedResponse
      ? lastResponseVerdict
      : verifierJob.verdict || 'NONE';
    throw new Error(
      `[PLAYTEST CRITIC LOCK] Verifier job '${trimmedJobId}' did not pass (verdict=${effectiveVerdict}; requires explicit VERDICT: PASS or verifierJob.verdict === 'PASS').`
    );
  }

  return trimmedJobId;
}

/**
 * @purpose Loads the playtest feedback queue from <stateDir>/playtests/queue.json, returning an empty queue when missing or unreadable.
 * @sideEffects Reads <stateDir>/playtests/queue.json if present.
 */
export function loadPlaytestQueue({ stateDir } = {}) {
  if (!stateDir || typeof stateDir !== 'string') {
    return { version: 1, updatedAt: null, items: [] };
  }
  const queuePath = resolveQueuePath(stateDir);
  if (!fs.existsSync(queuePath)) {
    return { version: 1, updatedAt: null, items: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(queuePath, 'utf8'));
    if (Array.isArray(parsed)) {
      return { version: 1, updatedAt: null, items: parsed };
    }
    return {
      version: Number(parsed?.version) || 1,
      updatedAt: parsed?.updatedAt || null,
      items: Array.isArray(parsed?.items) ? parsed.items : [],
    };
  } catch {
    return { version: 1, updatedAt: null, items: [] };
  }
}

/**
 * @purpose Validates and adds a playtest feedback item to <stateDir>/playtests/queue.json, corroborating an existing OPEN/IN_PROGRESS exact normalized duplicate instead of duplicating it.
 * @primitive PlaytestItem
 * @invariant Non-empty note, valid category and severity; active duplicate (domainId, room, category, note) increments corroborationCount, appends corroborations[], and escalates severity if stricter.
 * @sideEffects Atomically writes <stateDir>/playtests/queue.json.
 */
export function addPlaytestItem({
  stateDir,
  domainId = 'GAME',
  reporter = 'operator',
  category,
  severity = 'P2',
  room = '',
  note,
  videoClipPath = null,
  timestampSec = null,
  buildRef = null,
  nowFn = Date.now,
} = {}) {
  if (!stateDir || typeof stateDir !== 'string') {
    throw new Error('addPlaytestItem requires stateDir.');
  }

  const cleanDomainId = String(domainId || 'GAME').trim().toUpperCase();
  if (!cleanDomainId || !SAFE_DOMAIN_ID_RE.test(cleanDomainId)) {
    throw new Error(`Invalid domainId '${domainId}'.`);
  }

  const cleanCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';
  if (!PLAYTEST_CATEGORIES.includes(cleanCategory)) {
    throw new Error(
      `Invalid playtest category '${category ?? ''}'. Allowed: ${PLAYTEST_CATEGORIES.join(', ')}`
    );
  }

  const cleanSeverity = typeof severity === 'string' ? severity.trim().toUpperCase() : '';
  if (!PLAYTEST_SEVERITIES.includes(cleanSeverity)) {
    throw new Error(
      `Invalid playtest severity '${severity ?? ''}'. Allowed: ${PLAYTEST_SEVERITIES.join(', ')}`
    );
  }

  const cleanNote = typeof note === 'string' ? note.trim() : '';
  if (!cleanNote) {
    throw new Error('Playtest feedback item requires a non-empty note.');
  }

  const cleanReporter =
    typeof reporter === 'string' && reporter.trim() ? reporter.trim() : 'operator';
  const cleanRoom = typeof room === 'string' ? room.trim() : String(room ?? '').trim();
  const cleanVideoClipPath =
    typeof videoClipPath === 'string' && videoClipPath.trim() ? videoClipPath.trim() : null;
  const cleanTimestampSec = normalizeTimestampSec(timestampSec);
  const cleanBuildRef =
    typeof buildRef === 'string' && buildRef.trim() ? buildRef.trim() : null;

  const nowMs = Number(nowFn());
  const nowIso = new Date(nowMs).toISOString();
  const tsSec = Math.floor(nowMs / 1000);

  const queue = loadPlaytestQueue({ stateDir });
  const queuePath = resolveQueuePath(stateDir);
  const candidateKey = buildDedupeKey({
    domainId: cleanDomainId,
    room: cleanRoom,
    category: cleanCategory,
    note: cleanNote,
  });

  const existing = queue.items.find(
    (entry) =>
      entry &&
      ACTIVE_STATUSES.has(entry.status) &&
      buildDedupeKey(entry) === candidateKey
  );

  if (existing) {
    existing.corroborationCount = (Number(existing.corroborationCount) || 1) + 1;
    if (!Array.isArray(existing.corroborations)) {
      existing.corroborations = [];
    }
    existing.corroborations.push({
      reporter: cleanReporter,
      buildRef: cleanBuildRef,
      videoClipPath: cleanVideoClipPath,
      timestampSec: cleanTimestampSec,
      severity: cleanSeverity,
      reportedAt: nowIso,
    });
    if ((SEVERITY_RANK[cleanSeverity] ?? 99) < (SEVERITY_RANK[existing.severity] ?? 99)) {
      existing.severity = cleanSeverity;
    }
    if (!existing.videoClipPath && cleanVideoClipPath) {
      existing.videoClipPath = cleanVideoClipPath;
    }
    if (existing.timestampSec === null && cleanTimestampSec !== null) {
      existing.timestampSec = cleanTimestampSec;
    }
    if (!existing.buildRef && cleanBuildRef) {
      existing.buildRef = cleanBuildRef;
    }
    existing.updatedAt = nowIso;
    queue.updatedAt = nowIso;
    writeJsonAtomically(queuePath, queue);
    return { item: existing, corroborated: true, queuePath };
  }

  const existingIds = new Set(queue.items.map((i) => i?.id).filter(Boolean));
  let id = `pt-${tsSec}-${crypto.randomBytes(3).toString('hex')}`;
  while (existingIds.has(id)) {
    id = `pt-${tsSec}-${crypto.randomBytes(3).toString('hex')}`;
  }

  const item = {
    id,
    domainId: cleanDomainId,
    reporter: cleanReporter,
    buildRef: cleanBuildRef,
    room: cleanRoom,
    category: cleanCategory,
    severity: cleanSeverity,
    note: cleanNote,
    videoClipPath: cleanVideoClipPath,
    timestampSec: cleanTimestampSec,
    status: 'OPEN',
    verifiedByJobId: null,
    corroborationCount: 1,
    corroborations: [],
    notesHistory: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  queue.items.push(item);
  queue.updatedAt = nowIso;
  writeJsonAtomically(queuePath, queue);
  return { item, corroborated: false, queuePath };
}

/**
 * @purpose Lists playtest feedback items filtered by domain, status, and severity, sorted P1 -> P2 -> P3 then newest first.
 */
export function listPlaytestItems({
  stateDir,
  domainId = null,
  status = null,
  severity = null,
  limit = 50,
} = {}) {
  const queue = loadPlaytestQueue({ stateDir });
  const cleanDomain =
    typeof domainId === 'string' && domainId.trim() ? domainId.trim().toUpperCase() : null;
  const cleanSeverity =
    typeof severity === 'string' && severity.trim() ? severity.trim().toUpperCase() : null;

  let statusFilterSet = null;
  if (Array.isArray(status) && status.length > 0) {
    statusFilterSet = new Set(
      status.map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)
    );
  } else if (typeof status === 'string' && status.trim()) {
    const tokens = status
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (tokens.length > 0 && !tokens.includes('ALL')) {
      statusFilterSet = new Set(tokens);
    }
  }

  const filtered = queue.items.filter((item) => {
    if (!item || typeof item !== 'object') return false;
    if (cleanDomain && String(item.domainId || '').toUpperCase() !== cleanDomain) return false;
    if (statusFilterSet && !statusFilterSet.has(String(item.status || '').toUpperCase())) {
      return false;
    }
    if (cleanSeverity && String(item.severity || '').toUpperCase() !== cleanSeverity) return false;
    return true;
  });

  filtered.sort(comparePlaytestItems);

  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return filtered.slice(0, limit);
  }
  return filtered;
}

/**
 * @purpose Updates a playtest item's status and audit notes, mechanically verifying independent critic PASS proof when transitioning to VERIFIED_BY_CRITIC.
 * @invariant VERIFIED_BY_CRITIC cannot be set without a COMPLETED PASS job from PLAYTEST_VERIFIER_WORKERS.
 * @sideEffects Reads verifier job manifest if VERIFIED_BY_CRITIC; atomically updates <stateDir>/playtests/queue.json.
 */
export function updatePlaytestItem({
  stateDir,
  id,
  status,
  notes = '',
  verifiedByJobId = null,
  nowFn = Date.now,
} = {}) {
  if (!stateDir || typeof stateDir !== 'string') {
    throw new Error('updatePlaytestItem requires stateDir.');
  }
  const cleanId = typeof id === 'string' ? id.trim() : '';
  if (!cleanId) {
    throw new Error('updatePlaytestItem requires a non-empty id.');
  }
  const cleanStatus = typeof status === 'string' ? status.trim().toUpperCase() : '';
  if (!PLAYTEST_STATUSES.includes(cleanStatus)) {
    throw new Error(
      `Invalid playtest status '${status ?? ''}'. Allowed: ${PLAYTEST_STATUSES.join(', ')}`
    );
  }

  const queue = loadPlaytestQueue({ stateDir });
  const item = queue.items.find((entry) => entry && entry.id === cleanId);
  if (!item) {
    throw new Error(`Playtest item '${cleanId}' not found in queue.`);
  }

  let resolvedVerifiedByJobId = item.verifiedByJobId ?? null;
  if (cleanStatus === 'VERIFIED_BY_CRITIC') {
    resolvedVerifiedByJobId = assertIndependentCriticPassJob({
      stateDir,
      verifiedByJobId,
    });
  } else if (ACTIVE_STATUSES.has(cleanStatus)) {
    resolvedVerifiedByJobId = null;
  } else if (typeof verifiedByJobId === 'string' && verifiedByJobId.trim()) {
    resolvedVerifiedByJobId = verifiedByJobId.trim();
  }

  const trimmedNotes = typeof notes === 'string' ? notes.trim() : '';
  const nowIso = new Date(Number(nowFn())).toISOString();

  item.status = cleanStatus;
  item.verifiedByJobId = resolvedVerifiedByJobId;
  item.updatedAt = nowIso;
  if (!Array.isArray(item.notesHistory)) {
    item.notesHistory = [];
  }
  item.notesHistory.push({
    status: cleanStatus,
    notes: trimmedNotes,
    verifiedByJobId: resolvedVerifiedByJobId,
    updatedAt: nowIso,
  });

  queue.updatedAt = nowIso;
  const queuePath = resolveQueuePath(stateDir);
  writeJsonAtomically(queuePath, queue);
  return item;
}

/**
 * @purpose Imports a JSON array or { items: [...] } external playtester feedback bundle into the local queue via addPlaytestItem.
 * @sideEffects Reads filePath and atomically updates <stateDir>/playtests/queue.json.
 */
export function importPlaytestBundle({ stateDir, filePath, nowFn = Date.now } = {}) {
  if (!stateDir || typeof stateDir !== 'string') {
    throw new Error('importPlaytestBundle requires stateDir.');
  }
  if (!filePath || typeof filePath !== 'string' || !filePath.trim()) {
    throw new Error('importPlaytestBundle requires filePath.');
  }
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Playtest bundle file not found at ${resolvedPath}.`);
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  } catch (err) {
    throw new Error(`Playtest bundle at ${resolvedPath} is not valid JSON: ${err.message}`);
  }

  let rawItems = null;
  let defaults = {};
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray(parsed.items)) {
    rawItems = parsed.items;
    defaults = {
      domainId: parsed.domainId,
      reporter: parsed.reporter,
      buildRef: parsed.buildRef,
    };
  } else {
    throw new Error(
      `Playtest bundle at ${resolvedPath} must be a JSON array or an object containing an 'items' array.`
    );
  }

  let imported = 0;
  let corroborated = 0;
  let skipped = 0;
  const items = [];
  const errors = [];

  for (let index = 0; index < rawItems.length; index += 1) {
    const entry = rawItems[index];
    if (!entry || typeof entry !== 'object') {
      skipped += 1;
      errors.push({ index, error: 'Bundle entry is not an object.' });
      continue;
    }

    try {
      const result = addPlaytestItem({
        stateDir,
        domainId: entry.domainId ?? defaults.domainId ?? 'GAME',
        reporter: entry.reporter ?? defaults.reporter ?? 'playtester',
        category: entry.category,
        severity: entry.severity ?? 'P2',
        room: entry.room ?? '',
        note: entry.note,
        videoClipPath: entry.videoClipPath ?? entry.clip ?? null,
        timestampSec: entry.timestampSec ?? entry.timestamp ?? null,
        buildRef: entry.buildRef ?? defaults.buildRef ?? null,
        nowFn,
      });
      if (result.corroborated) {
        corroborated += 1;
      } else {
        imported += 1;
      }
      items.push(result.item);
    } catch (err) {
      skipped += 1;
      errors.push({ index, error: err.message });
    }
  }

  return { imported, corroborated, skipped, items, errors };
}

/**
 * @purpose Formats open and in-progress playtest feedback items for a domain into a compact OPEN_PLAYTEST_FEEDBACK block for [DOMAIN_INVARIANTS_CONTRACT].
 * @invariant Returns empty string when no OPEN/IN_PROGRESS items exist for domainId; output strictly stays within maxChars.
 */
export function formatOpenPlaytestContract({
  stateDir,
  domainId,
  maxItems = 8,
  maxChars = 900,
} = {}) {
  if (!stateDir || !domainId) return '';

  const openItems = listPlaytestItems({
    stateDir,
    domainId,
    status: ['OPEN', 'IN_PROGRESS'],
    limit: maxItems,
  });
  if (openItems.length === 0) return '';

  const header = 'OPEN_PLAYTEST_FEEDBACK:';
  const budget = Math.max(header.length, Number(maxChars) || 900);
  const lines = [header];
  let currentLength = header.length;

  for (const item of openItems) {
    const metaParts = [];
    if (item.room) metaParts.push(item.room);
    const reports = Number(item.corroborationCount) || 1;
    if (reports > 1) metaParts.push(`x${reports}`);
    if (item.videoClipPath) {
      const tsSuffix = item.timestampSec !== null && item.timestampSec !== undefined ? `@${item.timestampSec}s` : '';
      metaParts.push(`clip:${item.videoClipPath}${tsSuffix}`);
    }
    const metaText = metaParts.length > 0 ? ` (${metaParts.join(', ')})` : '';
    const cleanNote = String(item.note || '').replace(/\s+/g, ' ').trim();
    const fullLine = `- [${item.severity}|${item.category}|${item.status}] ${item.id}${metaText}: ${cleanNote}`;

    if (currentLength + 1 + fullLine.length <= budget) {
      lines.push(fullLine);
      currentLength += 1 + fullLine.length;
    } else {
      const remaining = budget - currentLength - 1;
      if (lines.length === 1 && remaining > 12) {
        lines.push(`${fullLine.slice(0, remaining - 3).trimEnd()}...`);
      } else if (remaining >= 18) {
        lines.push(`${fullLine.slice(0, remaining - 3).trimEnd()}...`);
      }
      break;
    }
  }

  const joined = lines.join('\n');
  if (joined.length > budget) {
    return `${joined.slice(0, Math.max(0, budget - 3)).trimEnd()}...`;
  }
  return joined;
}
