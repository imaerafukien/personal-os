import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';

function computeDigest(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

function listFilesRecursive(directory) {
  if (!fs.existsSync(directory)) return [];
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }

  return files;
}

export function syncAssetsToGlobal({
  repoRoot = process.cwd(),
  globalConfigDir = path.join(os.homedir(), '.gemini', 'config'),
  dryRun = false,
} = {}) {
  const syncPairs = [];

  const agentsDir = path.join(repoRoot, 'agents');
  if (fs.existsSync(agentsDir)) {
    for (const name of fs.readdirSync(agentsDir)) {
      if (name.endsWith('.md')) {
        syncPairs.push({
          sourcePath: path.join(agentsDir, name),
          targetPath: path.join(globalConfigDir, 'agents', name),
          relPath: path.posix.join('agents', name),
        });
      }
    }
  }

  const rulesDir = path.join(repoRoot, 'rules');
  if (fs.existsSync(rulesDir)) {
    for (const name of fs.readdirSync(rulesDir)) {
      if (name.endsWith('.md')) {
        syncPairs.push({
          sourcePath: path.join(rulesDir, name),
          targetPath: path.join(globalConfigDir, 'rules', name),
          relPath: path.posix.join('rules', name),
        });
      }
    }
  }

  const skillsDir = path.join(repoRoot, 'skills');
  if (fs.existsSync(skillsDir)) {
    const skillFiles = listFilesRecursive(skillsDir);
    for (const filePath of skillFiles) {
      const relToSkills = path.relative(skillsDir, filePath).replace(/\\/g, '/');
      syncPairs.push({
        sourcePath: filePath,
        targetPath: path.join(globalConfigDir, 'skills', relToSkills),
        relPath: path.posix.join('skills', relToSkills),
      });
    }
  }

  const copiedFiles = [];
  const unchangedFiles = [];
  const hashes = {};

  for (const pair of syncPairs) {
    const sourceContent = fs.readFileSync(pair.sourcePath);
    const sourceHash = computeDigest(sourceContent);

    let targetHash = null;
    let targetExists = false;

    if (fs.existsSync(pair.targetPath)) {
      targetExists = true;
      const targetContent = fs.readFileSync(pair.targetPath);
      targetHash = computeDigest(targetContent);
    }

    if (targetExists && sourceHash === targetHash) {
      unchangedFiles.push(pair.relPath);
      hashes[pair.relPath] = {
        source: sourceHash,
        target: targetHash,
        matched: true,
      };
      continue;
    }

    if (!dryRun) {
      fs.mkdirSync(path.dirname(pair.targetPath), { recursive: true });
      const randomSuffix = crypto.randomBytes(4).toString('hex');
      const tempPath = `${pair.targetPath}.${Date.now()}.${randomSuffix}.tmp`;
      fs.writeFileSync(tempPath, sourceContent);
      fs.renameSync(tempPath, pair.targetPath);
    }

    copiedFiles.push(pair.relPath);
    hashes[pair.relPath] = {
      source: sourceHash,
      target: targetHash,
      matched: false,
    };
  }

  return {
    changed: copiedFiles.length > 0,
    copiedFiles,
    unchangedFiles,
    hashes,
  };
}
