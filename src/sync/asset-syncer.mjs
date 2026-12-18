/**
 * @purpose Validate skill frontmatter and global GEMINI.md invariants, and atomically synchronize agents, rules, skills, and config/global-gemini.md into ~/.gemini/.
 * @invariant Every skills/<name>/SKILL.md file must carry valid YAML frontmatter ('name' and 'description'), and config/global-gemini.md (when present) must be non-empty before any asset is synced.
 * @sideEffects Reads repository asset directories and writes changed files atomically via temp-file rename into globalConfigDir and resolved globalGeminiPath.
 * @whyNot Syncing unvalidated SKILL.md fragments or an empty global GEMINI.md breaks Antigravity's startup loader and Default agent orchestration.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { readPolicyLock, validatePolicyLock } from '../engine/policy-lock.mjs';

const SKILL_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const DEFAULT_GLOBAL_CONFIG_DIR = path.join(os.homedir(), '.gemini', 'config');
const DEFAULT_GLOBAL_GEMINI_PATH = path.join(os.homedir(), '.gemini', 'GEMINI.md');

/**
 * @purpose Canonical repository-relative path for the synced global Antigravity GEMINI.md instructions file.
 */
export const GLOBAL_GEMINI_REL_PATH = path.posix.join('config', 'global-gemini.md');

/**
 * @purpose Resolve the destination file path for config/global-gemini.md while preserving strict test isolation when globalConfigDir is overridden.
 * @invariant Never writes to ~/.gemini/GEMINI.md when globalConfigDir is overridden to a non-default directory, and never escapes outside a flat temp globalConfigDir into os.tmpdir().
 * @whyNot Unconditionally targeting ~/.gemini/GEMINI.md or path.dirname(tempGlobalDir) causes unit tests to mutate the operator's live GEMINI.md or pollute os.tmpdir().
 */
export function resolveGlobalGeminiPath({
  globalConfigDir = DEFAULT_GLOBAL_CONFIG_DIR,
  globalGeminiPath,
} = {}) {
  if (globalGeminiPath === null || globalGeminiPath === false) {
    return null;
  }
  if (typeof globalGeminiPath === 'string' && globalGeminiPath.trim()) {
    return path.resolve(globalGeminiPath.trim());
  }

  const resolvedConfigDir = path.resolve(globalConfigDir);
  if (resolvedConfigDir === path.resolve(DEFAULT_GLOBAL_CONFIG_DIR)) {
    return DEFAULT_GLOBAL_GEMINI_PATH;
  }
  if (path.basename(resolvedConfigDir).toLowerCase() === 'config') {
    return path.join(path.dirname(resolvedConfigDir), 'GEMINI.md');
  }
  return path.join(resolvedConfigDir, 'GEMINI.md');
}

/**
 * @purpose Compute SHA-256 hex digest for idempotent global config asset comparison.
 */
function computeDigest(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

/**
 * @purpose Recursively collect all regular file paths under a directory tree.
 */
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

/**
 * @purpose Parse and validate a leading YAML frontmatter block ('---' ... '---') from a markdown document.
 * @invariant Tolerates optional UTF-8 BOM and CRLF line endings while rejecting missing delimiters, duplicate keys, unclosed quotes, or malformed YAML lines.
 */
export function parseYamlFrontmatter(content, filePath = 'document.md') {
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error(`Invalid skill frontmatter in ${filePath}: file is empty.`);
  }

  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    throw new Error(
      `Invalid skill frontmatter in ${filePath}: must start with opening '---' YAML frontmatter delimiter.`
    );
  }

  const afterOpening = normalized.slice(4);
  if (/^---(?:\n|$)/.test(afterOpening)) {
    throw new Error(`Invalid skill frontmatter in ${filePath}: frontmatter block is empty.`);
  }

  const endMatch = afterOpening.match(/\n---(?:\n|$)/);
  if (!endMatch) {
    throw new Error(
      `Invalid skill frontmatter in ${filePath}: missing closing '---' YAML frontmatter delimiter.`
    );
  }

  const frontmatterBlock = afterOpening.slice(0, endMatch.index);
  const bodyStart = 4 + endMatch.index + endMatch[0].length;
  const body = normalized.slice(bodyStart);

  const lines = frontmatterBlock.split('\n');
  const fields = {};
  let currentKey = null;
  let inBlockScalar = false;
  let blockLines = [];

  const flushBlockScalar = () => {
    if (inBlockScalar && currentKey) {
      fields[currentKey] = blockLines.join('\n').trim();
    }
    inBlockScalar = false;
    blockLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (inBlockScalar) {
      if (!trimmed || /^\s+/.test(rawLine)) {
        blockLines.push(rawLine.replace(/^\s{2}/, ''));
        continue;
      }
      flushBlockScalar();
    }

    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    if (/^\s+/.test(rawLine)) {
      if (!currentKey) {
        throw new Error(
          `Invalid skill frontmatter in ${filePath}: unexpected indented line '${trimmed}' before any key.`
        );
      }
      continue;
    }

    const keyMatch = rawLine.match(/^([a-zA-Z0-9_-]+):(.*)$/);
    if (!keyMatch) {
      throw new Error(
        `Invalid skill frontmatter in ${filePath}: malformed YAML line '${trimmed}'.`
      );
    }

    const key = keyMatch[1];
    if (Object.hasOwn(fields, key)) {
      throw new Error(
        `Invalid skill frontmatter in ${filePath}: duplicate YAML key '${key}'.`
      );
    }

    const rawVal = keyMatch[2].trim();
    currentKey = key;

    if (rawVal === '|' || rawVal === '>' || rawVal === '|-' || rawVal === '>-') {
      inBlockScalar = true;
      blockLines = [];
      fields[key] = '';
      continue;
    }

    if (rawVal.startsWith('"')) {
      const doubleQuotedMatch = rawVal.match(/^"((?:[^"\\]|\\.)*)"$/);
      if (!doubleQuotedMatch) {
        throw new Error(
          `Invalid skill frontmatter in ${filePath}: invalid or unclosed double-quoted value for '${key}'.`
        );
      }
      fields[key] = doubleQuotedMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
    } else if (rawVal.startsWith("'")) {
      const singleQuotedMatch = rawVal.match(/^'((?:[^']|'')*)'$/);
      if (!singleQuotedMatch) {
        throw new Error(
          `Invalid skill frontmatter in ${filePath}: invalid or unclosed single-quoted value for '${key}'.`
        );
      }
      fields[key] = singleQuotedMatch[1].replace(/''/g, "'").trim();
    } else {
      if (rawVal.includes(': ')) {
        throw new Error(
          `Invalid skill frontmatter in ${filePath}: unquoted ': ' in '${key}' value; wrap the value in quotes.`
        );
      }
      fields[key] = rawVal;
    }
  }

  flushBlockScalar();

  return { fields, frontmatterBlock, body };
}

/**
 * @purpose Validate that a SKILL.md document contains valid YAML frontmatter with required non-empty 'name' and 'description'.
 * @invariant Fails loudly with an explicit diagnostic Error when YAML delimiters, 'name', or 'description' are missing or malformed.
 */
export function validateSkillFrontmatter(content, filePath = 'SKILL.md') {
  const { fields } = parseYamlFrontmatter(content, filePath);

  if (typeof fields.name !== 'string' || !fields.name.trim()) {
    throw new Error(
      `Invalid skill frontmatter in ${filePath}: missing required non-empty 'name' field.`
    );
  }

  const trimmedName = fields.name.trim();
  if (!SKILL_NAME_RE.test(trimmedName)) {
    throw new Error(
      `Invalid skill frontmatter in ${filePath}: invalid skill 'name' value '${trimmedName}'.`
    );
  }

  if (typeof fields.description !== 'string' || !fields.description.trim()) {
    throw new Error(
      `Invalid skill frontmatter in ${filePath}: missing required non-empty 'description' field.`
    );
  }

  return {
    valid: true,
    name: trimmedName,
    description: fields.description.trim(),
    fields,
  };
}

/**
 * @purpose Sync repository agents, rules, skills, and config/global-gemini.md into globalConfigDir and resolved globalGeminiPath after validating all SKILL.md YAML frontmatter blocks.
 * @invariant Fails loudly before writing any files if any skills/<name>/SKILL.md fails validateSkillFrontmatter or config/global-gemini.md is empty.
 * @sideEffects Writes changed files atomically into globalConfigDir and resolved globalGeminiPath when dryRun is false.
 */
export function syncAssetsToGlobal({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir = DEFAULT_GLOBAL_CONFIG_DIR,
  globalGeminiPath,
  dryRun = false,
  validateSkills = true,
} = {}) {
  if (readPolicyLock({ repoRoot })) {
    const lockCheck = validatePolicyLock({ repoRoot, stateDir });
    if (!lockCheck.valid) {
      const diffSummary = lockCheck.diffs
        .slice(0, 5)
        .map((d) => `${d.path}: ${JSON.stringify(d.lockedValue)} -> ${JSON.stringify(d.currentValue)}`)
        .join('; ');
      throw new Error(
        `[POLICY LOCK] Refusing sync due to protected policy drift (${lockCheck.diffs.length} diff${lockCheck.diffs.length === 1 ? '' : 's'}): ${diffSummary}. Run 'node bin/mise.mjs policy approve --decision <id>' after operator approval.`
      );
    }
  }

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
      const relPath = path.posix.join('skills', relToSkills);

      if (validateSkills && path.basename(filePath).toUpperCase() === 'SKILL.MD') {
        const rawSkillContent = fs.readFileSync(filePath, 'utf8');
        validateSkillFrontmatter(rawSkillContent, relPath);
      }

      syncPairs.push({
        sourcePath: filePath,
        targetPath: path.join(globalConfigDir, 'skills', relToSkills),
        relPath,
      });
    }
  }

  const resolvedGlobalGeminiPath = resolveGlobalGeminiPath({ globalConfigDir, globalGeminiPath });
  const globalGeminiSourcePath = path.join(repoRoot, 'config', 'global-gemini.md');
  if (resolvedGlobalGeminiPath && fs.existsSync(globalGeminiSourcePath)) {
    const rawGlobalGemini = fs.readFileSync(globalGeminiSourcePath, 'utf8');
    if (!rawGlobalGemini.trim()) {
      throw new Error(
        `Invalid global GEMINI.md in ${GLOBAL_GEMINI_REL_PATH}: file is empty.`
      );
    }
    syncPairs.push({
      sourcePath: globalGeminiSourcePath,
      targetPath: resolvedGlobalGeminiPath,
      relPath: GLOBAL_GEMINI_REL_PATH,
    });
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
