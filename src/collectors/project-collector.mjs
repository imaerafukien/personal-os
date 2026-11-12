import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function writeJsonAtomically(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = crypto.randomBytes(4).toString('hex');
  const tempPath = `${filePath}.${Date.now()}.${suffix}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

export function loadProjectOverrides(stateDir = path.join(process.cwd(), '.state')) {
  const projectsFile = path.join(stateDir, 'projects.json');
  if (!fs.existsSync(projectsFile)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(projectsFile, 'utf8');
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function saveProjectOverride(stateDir = path.join(process.cwd(), '.state'), domainId, override = {}) {
  if (!domainId || typeof domainId !== 'string') {
    throw new Error('domainId must be a non-empty string');
  }
  const overrides = loadProjectOverrides(stateDir);
  const existing = overrides[domainId] || {};
  const updated = {
    ...existing,
    ...override,
    updatedAt: new Date().toISOString(),
  };
  overrides[domainId] = updated;
  const projectsFile = path.join(stateDir, 'projects.json');
  writeJsonAtomically(projectsFile, overrides);
  return updated;
}

export function collectProjectProfile(
  domain,
  { stateDir = path.join(process.cwd(), '.state'), repoRoot = process.cwd() } = {}
) {
  const overrides = loadProjectOverrides(stateDir);
  const override = overrides[domain.id] || {};
  const merged = { ...domain, ...override };

  const localPath = merged.localPath ? path.resolve(merged.localPath) : null;
  const exists = Boolean(localPath && fs.existsSync(localPath));

  const configuredStandards = Array.isArray(merged.standardsFiles)
    ? merged.standardsFiles
    : [];

  const lessonRelative = merged.lessonFile || `lessons/${domain.id}.md`;
  const lessonPath = path.resolve(repoRoot, lessonRelative);
  const hasLessonMemory = fs.existsSync(lessonPath);

  let discoveredStandardsFiles = [];
  let packageScripts = null;
  let verifyCommand = merged.verifyCommand || null;

  if (exists) {
    discoveredStandardsFiles = configuredStandards.filter((file) =>
      fs.existsSync(path.join(localPath, file))
    );

    const pkgPath = path.join(localPath, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (pkg && pkg.scripts && typeof pkg.scripts === 'object') {
          packageScripts = pkg.scripts;
          if (!verifyCommand) {
            if (packageScripts['check-all'] && packageScripts.build) {
              verifyCommand = 'npm run check-all && npm run build';
            } else if (packageScripts.test) {
              verifyCommand = 'npm test';
            } else if (packageScripts.build) {
              verifyCommand = 'npm run build';
            }
          }
        }
      } catch {}
    }
  }

  return {
    domainId: domain.id,
    name: merged.name || domain.name,
    localPath: merged.localPath,
    repoOwner: merged.repoOwner,
    repoName: merged.repoName,
    repoSlug: merged.repoOwner && merged.repoName ? `${merged.repoOwner}/${merged.repoName}` : null,
    defaultModelTier: merged.defaultModelTier || 'pro',
    maxAutoLevel: merged.maxAutoLevel || 'L3',
    onboarded: exists,
    standardsFiles: configuredStandards,
    discoveredStandardsFiles: exists ? discoveredStandardsFiles : [],
    verifyCommand: verifyCommand || (exists ? 'npm test' : null),
    packageScripts,
    hasLessonMemory,
    lessonFile: lessonRelative,
    userFacing: Boolean(merged.userFacing),
    requiresHumanGateFor: merged.requiresHumanGateFor || [],
    requiredSkills: merged.requiredSkills || [],
  };
}
