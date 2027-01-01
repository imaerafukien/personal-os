import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  normalizeWorkflowLane,
  resolveWorkspaceProfile,
} from '../domain/registry.mjs';

export { resolveWorkspaceProfile };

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

  const graduatedLessonRelative =
    merged.graduatedLessonFile || `lessons/graduated/${domain.id}.md`;
  const graduatedLessonPath = path.resolve(repoRoot, graduatedLessonRelative);
  const hasGraduatedLessons = fs.existsSync(graduatedLessonPath);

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
    workflowLane: normalizeWorkflowLane(merged.workflowLane, 'FUNNEL'),
    workspaces: Array.isArray(merged.workspaces) ? merged.workspaces : [],
    onboarded: exists,
    standardsFiles: configuredStandards,
    discoveredStandardsFiles: exists ? discoveredStandardsFiles : [],
    verifyCommand: verifyCommand || (exists ? 'npm test' : null),
    packageScripts,
    hasLessonMemory,
    lessonFile: lessonRelative,
    hasGraduatedLessons,
    graduatedLessonFile: graduatedLessonRelative,
    userFacing: Boolean(merged.userFacing),
    requiresHumanGateFor: merged.requiresHumanGateFor || [],
    requiredSkills: merged.requiredSkills || [],
  };
}

export function graduateLesson({
  repoRoot = process.cwd(),
  domainId,
  lessonTitle,
  graduatedInto,
  issueRef,
  mergeUrl,
  summary = '',
  dryRun = false,
}) {
  if (!domainId || typeof domainId !== 'string') {
    throw new Error('domainId must be a non-empty string');
  }
  if (!lessonTitle || typeof lessonTitle !== 'string') {
    throw new Error('lessonTitle must be a non-empty string');
  }
  if (!graduatedInto || typeof graduatedInto !== 'string') {
    throw new Error('graduatedInto must be a non-empty string');
  }
  if (!issueRef || typeof issueRef !== 'string') {
    throw new Error('issueRef must be a non-empty string');
  }
  if (!mergeUrl || typeof mergeUrl !== 'string') {
    throw new Error('mergeUrl must be a non-empty string');
  }

  const activeRelPath = path.join('lessons', `${domainId}.md`);
  const activeFullPath = path.resolve(repoRoot, activeRelPath);

  if (!fs.existsSync(activeFullPath)) {
    throw new Error(`Active lesson file not found: ${activeRelPath}`);
  }

  const activeContent = fs.readFileSync(activeFullPath, 'utf8');
  const lines = activeContent.split(/\r?\n/);

  const h2Matches = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/^##\s+(.+)$/);
    if (match) {
      h2Matches.push({ lineIndex: i, title: match[1].trim() });
    }
  }

  const needle = lessonTitle.trim().toLowerCase();
  let targetMatch = h2Matches.find((h) => h.title.toLowerCase() === needle);
  if (!targetMatch) {
    targetMatch = h2Matches.find(
      (h) =>
        h.title.toLowerCase().includes(needle) ||
        needle.includes(h.title.toLowerCase())
    );
  }

  if (!targetMatch) {
    throw new Error(`No section matching "${lessonTitle}" found in ${activeRelPath}`);
  }

  const matchIdx = h2Matches.indexOf(targetMatch);
  const startLine = targetMatch.lineIndex;
  const nextH2Line =
    matchIdx + 1 < h2Matches.length ? h2Matches[matchIdx + 1].lineIndex : lines.length;

  const bodyLines = lines.slice(startLine + 1, nextH2Line);

  while (
    bodyLines.length > 0 &&
    (bodyLines[bodyLines.length - 1].trim() === '' ||
      bodyLines[bodyLines.length - 1].trim() === '---')
  ) {
    bodyLines.pop();
  }
  while (bodyLines.length > 0 && bodyLines[0].trim() === '') {
    bodyLines.shift();
  }
  const extractedContent = bodyLines.join('\n');

  let deleteStart = startLine;
  let deleteEnd = nextH2Line;

  if (matchIdx === h2Matches.length - 1 && startLine > 0) {
    let prevIdx = startLine - 1;
    while (prevIdx >= 0 && lines[prevIdx].trim() === '') {
      prevIdx--;
    }
    if (prevIdx >= 0 && lines[prevIdx].trim() === '---') {
      deleteStart = prevIdx;
    }
  }

  const newLines = [...lines.slice(0, deleteStart), ...lines.slice(deleteEnd)];
  let updatedActiveContent = newLines.join('\n');

  updatedActiveContent = updatedActiveContent
    .replace(/(?:^|\n)---\s*\n(?:\s*\n)*---\s*(?=\n|$)/g, '\n---\n')
    .replace(/\n---\s*$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim() + '\n';

  const graduatedRelPath = path.join('lessons', 'graduated', `${domainId}.md`);
  const graduatedFullPath = path.resolve(repoRoot, graduatedRelPath);
  const graduatedAt = new Date().toISOString();

  const archiveEntry = [
    '---',
    '',
    `## [Graduated] ${targetMatch.title}`,
    '',
    `- **Graduated At**: ${graduatedAt}`,
    `- **Graduated Into (Permanent Lever)**: ${graduatedInto}`,
    `- **Issue Reference**: ${issueRef}`,
    `- **Merge / PR Link**: ${mergeUrl}`,
    ...(summary ? [`- **Summary**: ${summary}`] : []),
    '',
    '### Original Lesson Content',
    '',
    extractedContent,
    '',
  ].join('\n');

  let fullGraduatedContent;
  if (fs.existsSync(graduatedFullPath)) {
    const existingArchive = fs.readFileSync(graduatedFullPath, 'utf8').trim();
    fullGraduatedContent = `${existingArchive}\n\n${archiveEntry}`;
  } else {
    const archiveHeader = [
      `# Graduated Lessons & Codified Invariants: ${domainId}`,
      '',
      'This archive records domain lessons and invariants that have been permanently codified into automated tests, type definitions, rules, or core modules. They have graduated out of active prompt memory into machine-enforced levers.',
      '',
    ].join('\n');
    fullGraduatedContent = `${archiveHeader}${archiveEntry}`;
  }

  if (!dryRun) {
    fs.mkdirSync(path.dirname(graduatedFullPath), { recursive: true });
    fs.writeFileSync(activeFullPath, updatedActiveContent, 'utf8');
    fs.writeFileSync(graduatedFullPath, fullGraduatedContent, 'utf8');
  }

  return {
    domainId,
    graduated: true,
    sectionTitle: targetMatch.title,
    graduatedFile: graduatedRelPath,
    activeFile: activeRelPath,
    graduatedInto,
    issueRef,
    mergeUrl,
    summary,
    graduatedAt,
    extractedContent,
    dryRun,
  };
}
