import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DOMAIN_REGISTRY, LINEAR_BASELINE_ISSUES } from '../domain/registry.mjs';

function detectDomain(title = '') {
  for (const domainId of Object.keys(DOMAIN_REGISTRY)) {
    if (title.startsWith(`[${domainId}]`)) return domainId;
  }
  return 'OS';
}

export function collectLinearStatus({
  stateDir = path.join(process.cwd(), '.state'),
  teamKey = 'AGE',
} = {}) {
  const cachePath = path.join(stateDir, 'linear-cache.json');
  let cachedIssues = [];
  let cachedAt = null;

  if (fs.existsSync(cachePath)) {
    try {
      const content = fs.readFileSync(cachePath, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed)) {
        cachedIssues = parsed;
      } else if (parsed && Array.isArray(parsed.issues)) {
        cachedIssues = parsed.issues;
        cachedAt = parsed.cachedAt || null;
      }
    } catch {
      cachedIssues = [];
    }
  }

  const issueMap = new Map();
  for (const issue of LINEAR_BASELINE_ISSUES) {
    issueMap.set(issue.id, { ...issue });
  }
  for (const issue of cachedIssues) {
    if (issue && issue.id) {
      issueMap.set(issue.id, { ...issueMap.get(issue.id), ...issue });
    }
  }

  const merged = Array.from(issueMap.values());

  const byDomain = { OS: [] };
  for (const domainId of Object.keys(DOMAIN_REGISTRY)) {
    byDomain[domainId] = [];
  }

  for (const issue of merged) {
    const domain = issue.domainId || detectDomain(issue.title);
    if (byDomain[domain]) {
      byDomain[domain].push(issue);
    } else {
      byDomain.OS.push(issue);
    }
  }

  return {
    teamKey,
    cachedAt,
    totalIssues: merged.length,
    issues: merged,
    byDomain,
  };
}

export function updateLinearCache(stateDir, issues) {
  if (!stateDir) throw new Error('stateDir is required');
  fs.mkdirSync(stateDir, { recursive: true });

  const cachePath = path.join(stateDir, 'linear-cache.json');
  const tempPath = `${cachePath}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const payload = {
    cachedAt: new Date().toISOString(),
    issues: Array.isArray(issues) ? issues : [],
  };

  fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tempPath, cachePath);
  return cachePath;
}
