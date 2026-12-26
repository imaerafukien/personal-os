/**
 * @purpose Ecosystem frontier radar collector and formatter for local Blood (v0.0.23+) and Bloodshot (v0.1.1+)
 *          toolchains against GitHub releases (`anomalyco/blood`, `anomalyco/bloodshot`), persisting deterministic
 *          snapshots to `.state/blood-radar.json`.
 *
 * @primitive BloodRadarSnapshot (Domain: OS)
 *
 * @invariant 1. Never performs live network I/O when `offline: true` or when a custom `execFn` adapter is injected.
 * @invariant 2. Missing local binaries, missing Bloodshot checkouts, or failed/unauthenticated `gh` API calls degrade
 *               gracefully with structured error fields instead of crashing the CLI.
 * @invariant 3. Snapshot persistence writes atomically via temp-file rename so concurrent readers never observe partial JSON.
 *
 * @sideEffects Invokes `blood`, `git`, and (unless offline) `gh` subprocesses via injectable `execFn`, reads local
 *              Bloodshot metadata files, and optionally writes `.state/blood-radar.json`.
 *
 * @whyNot Putting radar subprocess parsing inline inside `bin/mise.mjs`: isolating the collector and pure formatter
 *         in `lib/radar.mjs` creates a clean seam for deterministic mocked unit tests without spawning real network calls.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * @purpose Canonical upstream GitHub repositories tracked by the Blood ecosystem radar.
 */
export const BLOOD_RADAR_REPOS = Object.freeze([
  Object.freeze({ id: 'blood', repo: 'anomalyco/blood', label: 'Blood Toolchain' }),
  Object.freeze({ id: 'bloodshot', repo: 'anomalyco/bloodshot', label: 'Bloodshot Studio' }),
]);

/**
 * @purpose Curated X.com frontier accounts to scout via browser subagent for Blood/Bloodshot 3D & Windows updates.
 */
export const BLOOD_X_WATCHLIST = Object.freeze([
  '@kitlangton',
  '@thdxr',
  '@Gsimone',
  '@ryanvogel',
  '@orcdev',
  '@BenGFly_',
  '@kmdrfx',
  '@AugustoVivaldi',
]);

/**
 * @purpose Windows-specific ecosystem milestones tracked across Blood and Bloodshot releases.
 */
export const BLOOD_WINDOWS_WATCH_ITEMS = Object.freeze([
  'Bloodshot Windows path tracer support (linux/trace/* or native DX12/Vulkan GPU trace linked in src/package.blood)',
  'Prebuilt Windows Bloodshot dev libs (wgpu_native + FFmpeg 8.1 + MSVC zlib) eliminating manual target/win staging',
  'Blood pkg/ upgrades, WASM codegen maturity (for isolated EXP pkg/decimal spikes), and --emit cdylib ergonomics',
]);

/**
 * @purpose Default subprocess runner invoking external binaries without shell interpolation.
 */
function defaultExecFn(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    ...options,
  });
}

/**
 * @purpose Atomically write a UTF-8 file using a sibling temporary file and rename.
 * @sideEffects Creates parent directories and atomically replaces `filePath`.
 */
function writeFileAtomically(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, content, 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Extract and normalize a `major.minor.patch` semver triple from tags, CLI banners, or changelog filenames.
 */
export function normalizeSemver(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/\bv?(\d+\.\d+\.\d+)\b/);
  return match ? match[1] : null;
}

/**
 * @purpose Compare two semver strings numerically, returning -1 (a < b), 0 (equal), 1 (a > b), or null if unparseable.
 */
export function compareSemver(a, b) {
  const na = normalizeSemver(a);
  const nb = normalizeSemver(b);
  if (!na || !nb) return null;
  const pa = na.split('.').map((n) => Number.parseInt(n, 10));
  const pb = nb.split('.').map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < 3; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/**
 * @purpose Parse `blood --version` stdout (e.g. `blood 0.0.23 (#5451f8f8, store vintage #ce5d0f30)`) into structured metadata.
 */
export function parseBloodVersionOutput(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const version = normalizeSemver(text);
  const commitMatch = text.match(/\(#([0-9a-fA-F]+)/);
  const vintageMatch = text.match(/store vintage #([0-9a-fA-F]+)/i);
  return {
    version,
    tag: version ? `v${version}` : null,
    commit: commitMatch ? commitMatch[1] : null,
    vintage: vintageMatch ? vintageMatch[1] : null,
    raw: text || null,
  };
}

/**
 * @purpose Resolve the default Windows local Blood binary path under `%LOCALAPPDATA%\Programs\Blood\bin\blood.exe`.
 */
function resolveFallbackBloodBinary(env = process.env) {
  const localAppData = env?.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(localAppData, 'Programs', 'Blood', 'bin', 'blood.exe');
}

/**
 * @purpose Resolve the default local Bloodshot repository path.
 */
function resolveDefaultBloodshotDir() {
  return path.join(os.homedir(), '.gemini', 'antigravity', 'scratch', 'bloodshot');
}

/**
 * @purpose Detect the locally installed Blood CLI version via `PATH` or the standard Windows `%LOCALAPPDATA%` install path.
 */
export function detectLocalBlood({ execFn = defaultExecFn, env = process.env, existsSync = fs.existsSync } = {}) {
  const fallbackBin = resolveFallbackBloodBinary(env);
  const candidates = ['blood'];
  if (existsSync(fallbackBin)) {
    candidates.push(fallbackBin);
  }

  let lastError = null;
  for (const bin of candidates) {
    try {
      const stdout = execFn(bin, ['--version']);
      const parsed = parseBloodVersionOutput(stdout);
      if (parsed.version) {
        return {
          installed: true,
          binaryPath: bin,
          ...parsed,
          error: null,
        };
      }
      lastError = `Unrecognized blood --version output: ${String(stdout).trim()}`;
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }

  return {
    installed: false,
    binaryPath: null,
    version: null,
    tag: null,
    commit: null,
    vintage: null,
    raw: null,
    error: lastError || 'blood executable not found on PATH or %LOCALAPPDATA%\\Programs\\Blood\\bin\\blood.exe',
  };
}

/**
 * @purpose Find the highest semver release version documented in a Bloodshot checkout's `changelog/*.md` directory.
 */
function detectHighestChangelogVersion(bloodshotDir, { existsSync = fs.existsSync, readdirSync = fs.readdirSync } = {}) {
  const changelogDir = path.join(bloodshotDir, 'changelog');
  if (!existsSync(changelogDir)) return null;
  try {
    const entries = readdirSync(changelogDir);
    let highest = null;
    for (const entry of entries) {
      const name = typeof entry === 'string' ? entry : entry.name;
      const ver = normalizeSemver(name);
      if (!ver) continue;
      if (!highest || compareSemver(ver, highest) > 0) {
        highest = ver;
      }
    }
    return highest;
  } catch {
    return null;
  }
}

/**
 * @purpose Extract the pinned `toolchain: "x.y.z"` field from Bloodshot's `workspace.blood` manifest when present.
 */
function readWorkspaceToolchain(bloodshotDir, { existsSync = fs.existsSync, readFileSync = fs.readFileSync } = {}) {
  const wsPath = path.join(bloodshotDir, 'workspace.blood');
  if (!existsSync(wsPath)) return null;
  try {
    const content = readFileSync(wsPath, 'utf8');
    const match = content.match(/toolchain\s*:\s*"([^"]+)"/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * @purpose Detect local Bloodshot version, git commit, commit date, and pinned Blood toolchain version.
 */
export function detectLocalBloodshot({
  bloodshotDir = resolveDefaultBloodshotDir(),
  execFn = defaultExecFn,
  existsSync = fs.existsSync,
  readdirSync = fs.readdirSync,
  readFileSync = fs.readFileSync,
} = {}) {
  const resolvedDir = path.resolve(bloodshotDir);
  if (!existsSync(resolvedDir)) {
    return {
      installed: false,
      localPath: resolvedDir,
      version: null,
      tag: null,
      commit: null,
      commitDate: null,
      toolchain: null,
      source: null,
      error: `Bloodshot checkout not found at ${resolvedDir}`,
    };
  }

  let version = null;
  let source = null;
  try {
    const described = execFn('git', ['-C', resolvedDir, 'describe', '--tags', '--abbrev=0']);
    version = normalizeSemver(described);
    if (version) source = 'git-tag';
  } catch {
    // Shallow clones often omit tags; fall back to changelog/*.md below.
  }

  if (!version) {
    version = detectHighestChangelogVersion(resolvedDir, { existsSync, readdirSync });
    if (version) source = 'changelog';
  }

  let commit = null;
  try {
    commit = String(execFn('git', ['-C', resolvedDir, 'rev-parse', '--short', 'HEAD'])).trim() || null;
  } catch {
    commit = null;
  }

  let commitDate = null;
  try {
    commitDate = String(execFn('git', ['-C', resolvedDir, 'log', '-1', '--format=%cI'])).trim() || null;
  } catch {
    commitDate = null;
  }

  const toolchain = readWorkspaceToolchain(resolvedDir, { existsSync, readFileSync });

  return {
    installed: Boolean(version || commit),
    localPath: resolvedDir,
    version,
    tag: version ? `v${version}` : null,
    commit,
    commitDate,
    toolchain,
    source,
    error: version || commit ? null : `Unable to determine Bloodshot version or commit in ${resolvedDir}`,
  };
}

/**
 * @purpose Query the latest GitHub release for `repoSlug` via `gh api`, returning a structured fallback object on errors.
 */
export function fetchLatestGithubRelease(repoSlug, { execFn = defaultExecFn } = {}) {
  try {
    const raw = execFn('gh', ['api', `repos/${repoSlug}/releases/latest`]);
    const payload = JSON.parse(String(raw || '{}').trim() || '{}');
    const tag = typeof payload.tag_name === 'string' ? payload.tag_name : null;
    const version = normalizeSemver(tag);
    return {
      ok: Boolean(tag),
      tag,
      version,
      publishedAt: payload.published_at || null,
      url: payload.html_url || null,
      error: tag ? null : `Release payload missing tag_name for ${repoSlug}`,
    };
  } catch (err) {
    return {
      ok: false,
      tag: null,
      version: null,
      publishedAt: null,
      url: null,
      error: err?.message || String(err),
    };
  }
}

/**
 * @purpose Derive normalized status and updateAvailable flag from local vs latest remote release versions.
 */
function classifyRepoStatus({ installedVersion, latestVersion, offline, remoteError }) {
  if (offline) {
    return {
      status: installedVersion ? 'offline' : 'not-installed',
      updateAvailable: false,
    };
  }
  if (remoteError) {
    return { status: 'error', updateAvailable: false };
  }
  if (!installedVersion) {
    return {
      status: 'not-installed',
      updateAvailable: Boolean(latestVersion),
    };
  }
  if (!latestVersion) {
    return { status: 'unknown', updateAvailable: false };
  }
  const cmp = compareSemver(installedVersion, latestVersion);
  if (cmp === null) return { status: 'unknown', updateAvailable: false };
  if (cmp < 0) return { status: 'update-available', updateAvailable: true };
  if (cmp === 0) return { status: 'up-to-date', updateAvailable: false };
  return { status: 'ahead-local', updateAvailable: false };
}

/**
 * @purpose Collect local Blood & Bloodshot versions, compare against upstream GitHub releases (unless offline),
 *          and optionally persist `.state/blood-radar.json`.
 */
export function collectBloodRadar({
  stateDir = null,
  bloodshotDir = resolveDefaultBloodshotDir(),
  offline = false,
  writeSnapshot = true,
  now = new Date(),
  execFn = defaultExecFn,
  env = process.env,
  fsImpl = fs,
} = {}) {
  const localBlood = detectLocalBlood({
    execFn,
    env,
    existsSync: fsImpl.existsSync,
  });
  const localBloodshot = detectLocalBloodshot({
    bloodshotDir,
    execFn,
    existsSync: fsImpl.existsSync,
    readdirSync: fsImpl.readdirSync,
    readFileSync: fsImpl.readFileSync,
  });

  const remoteBlood = offline
    ? { ok: false, tag: null, version: null, publishedAt: null, url: null, error: null }
    : fetchLatestGithubRelease('anomalyco/blood', { execFn });
  const remoteBloodshot = offline
    ? { ok: false, tag: null, version: null, publishedAt: null, url: null, error: null }
    : fetchLatestGithubRelease('anomalyco/bloodshot', { execFn });

  const bloodStatus = classifyRepoStatus({
    installedVersion: localBlood.version,
    latestVersion: remoteBlood.version,
    offline,
    remoteError: remoteBlood.error,
  });
  const bloodshotStatus = classifyRepoStatus({
    installedVersion: localBloodshot.version,
    latestVersion: remoteBloodshot.version,
    offline,
    remoteError: remoteBloodshot.error,
  });

  const snapshot = {
    target: 'blood',
    checkedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
    offline: Boolean(offline),
    updateAvailable: Boolean(bloodStatus.updateAvailable || bloodshotStatus.updateAvailable),
    repos: {
      blood: {
        repo: 'anomalyco/blood',
        label: 'Blood Toolchain',
        installedVersion: localBlood.version,
        installedTag: localBlood.tag,
        installedCommit: localBlood.commit,
        binaryPath: localBlood.binaryPath,
        latestVersion: remoteBlood.version,
        latestTag: remoteBlood.tag,
        publishedAt: remoteBlood.publishedAt,
        releaseUrl: remoteBlood.url,
        status: bloodStatus.status,
        updateAvailable: bloodStatus.updateAvailable,
        error: remoteBlood.error || localBlood.error || null,
      },
      bloodshot: {
        repo: 'anomalyco/bloodshot',
        label: 'Bloodshot Studio',
        localPath: localBloodshot.localPath,
        installedVersion: localBloodshot.version,
        installedTag: localBloodshot.tag,
        installedCommit: localBloodshot.commit,
        commitDate: localBloodshot.commitDate,
        toolchain: localBloodshot.toolchain,
        latestVersion: remoteBloodshot.version,
        latestTag: remoteBloodshot.tag,
        publishedAt: remoteBloodshot.publishedAt,
        releaseUrl: remoteBloodshot.url,
        status: bloodshotStatus.status,
        updateAvailable: bloodshotStatus.updateAvailable,
        error: remoteBloodshot.error || localBloodshot.error || null,
      },
    },
    windowsWatchItems: [...BLOOD_WINDOWS_WATCH_ITEMS],
    xWatchlist: [...BLOOD_X_WATCHLIST],
  };

  if (writeSnapshot && stateDir) {
    writeFileAtomically(
      path.join(stateDir, 'blood-radar.json'),
      JSON.stringify(snapshot, null, 2)
    );
  }

  return snapshot;
}

/**
 * @purpose Pad a table cell to a fixed column width for readable terminal output.
 */
function padCell(value, width) {
  const s = String(value ?? '');
  return s.length >= width ? s : s + ' '.repeat(width - s.length);
}

/**
 * @purpose Format a `BloodRadarSnapshot` into a concise human-readable terminal table with update status and next actions.
 */
export function formatBloodRadarReport(snapshot) {
  const lines = [];
  const modeLabel = snapshot.offline ? 'OFFLINE' : snapshot.updateAvailable ? 'UPDATE AVAILABLE' : 'UP TO DATE';
  lines.push(`=== Blood + Bloodshot Ecosystem Radar [${modeLabel}] ===`);
  lines.push(`Checked At: ${snapshot.checkedAt}`);
  lines.push('');

  const headers = ['Repository', 'Installed', 'Latest', 'Status'];
  const rows = [snapshot.repos.blood, snapshot.repos.bloodshot].map((entry) => {
    const installed = entry.installedTag
      ? entry.installedCommit
        ? `${entry.installedTag} (${entry.installedCommit})`
        : entry.installedTag
      : 'not-installed';
    const latest = snapshot.offline
      ? '(offline)'
      : entry.latestTag
        ? entry.publishedAt
          ? `${entry.latestTag} (${entry.publishedAt.slice(0, 10)})`
          : entry.latestTag
        : '(unavailable)';
    return [entry.repo, installed, latest, entry.status];
  });

  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i].length))
  );

  lines.push(headers.map((h, i) => padCell(h, widths[i])).join(' | '));
  lines.push(widths.map((w) => '-'.repeat(w)).join('-+-'));
  for (const row of rows) {
    lines.push(row.map((cell, i) => padCell(cell, widths[i])).join(' | '));
  }

  const errors = [snapshot.repos.blood, snapshot.repos.bloodshot].filter((r) => r.error);
  if (errors.length > 0) {
    lines.push('');
    lines.push('Diagnostics:');
    for (const r of errors) {
      lines.push(`  - ${r.repo}: ${r.error}`);
    }
  }

  lines.push('');
  lines.push('Next Actions:');
  if (snapshot.repos.blood.updateAvailable) {
    lines.push(
      `  - Blood update available (${snapshot.repos.blood.installedTag || 'none'} -> ${snapshot.repos.blood.latestTag}): review ${snapshot.repos.blood.releaseUrl || 'https://github.com/anomalyco/blood/releases'} and re-run zero-UAC install.ps1.`
    );
  }
  if (snapshot.repos.bloodshot.updateAvailable) {
    lines.push(
      `  - Bloodshot update available (${snapshot.repos.bloodshot.installedTag || 'none'} -> ${snapshot.repos.bloodshot.latestTag}): git -C "${snapshot.repos.bloodshot.localPath}" pull && check src/package.blood windows: Link.`
    );
  }
  if (!snapshot.updateAvailable) {
    lines.push('  - Local Blood + Bloodshot checkouts match tracked releases (or offline check only).');
  }
  lines.push(
    `  - Frontier X.com Scout: delegate browser subagent (flash) on watchlist: ${snapshot.xWatchlist.join(', ')}`
  );

  return lines.join('\n');
}
