/**
 * @purpose Universal Maintainer Engine for personal-os and managed domains.
 *          Provides deterministic executable code line counting, project-wide semantic docstring audits,
 *          blast-radius-aware ticket slicing, and formatted Markdown reporting.
 *          Numeric file line caps are retired in favor of `codebase-design` & `improve-codebase-architecture`
 *          deep-module and seam governance.
 *
 * @primitive MaintainerAuditResult (Domain: OS)
 *
 * @invariant 1. Code lines measure executable statements only; docstrings, comments, and blank lines never penalize maintainability.
 * @invariant 2. Numeric file line caps are retired (`softCodeLineCap: null`) to prevent shallow module splitting and metric gaming.
 * @invariant 3. Batch documentation enrichment tickets must preserve 100% of runtime behavior.
 *
 * @sideEffects Pure calculation functions; auditProjectMaintainability reads files from disk without mutation.
 *
 * @whyNot Numeric line caps: Enforcing a 500-line file cap causes agents to split cohesive deep modules into
 *         shallow pass-through files with wide interfaces and poor locality.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { MAINTAINABILITY_RULES } from '../domain/registry.mjs';

const ARCH_SUNSET_COMMENT_RE = /(?:\[ARCH-SUNSET\]|\bpass[\s-]2\b|\blegacy\s+fallback\b)/i;
const LEGACY_TEST_MARKER_CI_RE = /\b(legacy|itemizedBreakdown|pass[\s-]2)\b/gi;
const LEGACY_TEST_STATE_CODE_RE = /\b(L[1-4]|P[23])\b/g;
const EXPLICIT_UNDEFINED_ASSERTION_PATTERNS = Object.freeze([
  /\bstrictEqual\s*\([^;{}]*?,\s*undefined\s*(?:,|\))/,
  /===\s*undefined\b|\bundefined\s*===/,
  /\.toBeUndefined\s*\(\s*\)/,
]);

/**
 * @purpose Classifies whether a repository-relative path represents an automated test file.
 * @invariant Returns true for files inside test/tests/__tests__ directories or ending in .test.* / .spec.*.
 */
export function isTestFile(relPath) {
  if (!relPath || typeof relPath !== 'string') return false;
  const normalized = relPath.replace(/\\/g, '/');
  return (
    /(?:^|\/)(?:test|tests|__tests__)\//i.test(normalized) ||
    /(?:\.test|\.spec)\.[mc]?[jt]sx?$/i.test(normalized)
  );
}

/**
 * @purpose Extracts the comment portion of a single source line while ignoring comment tokens inside string literals.
 * @invariant Pure lexical scanner; tracks single, double, and template literal quotes plus backslash escapes.
 */
function extractCommentFromLine(line, inBlockComment) {
  if (inBlockComment) {
    const closeIdx = line.indexOf('*/');
    if (closeIdx !== -1) {
      return { commentText: line.slice(0, closeIdx + 2), nextInBlock: false };
    }
    return { commentText: line, nextInBlock: true };
  }

  let quote = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      return { commentText: line.slice(i), nextInBlock: false };
    }

    if (ch === '/' && next === '*') {
      const closeIdx = line.indexOf('*/', i + 2);
      if (closeIdx !== -1) {
        return { commentText: line.slice(i, closeIdx + 2), nextInBlock: false };
      }
      return { commentText: line.slice(i), nextInBlock: true };
    }
  }

  return { commentText: '', nextInBlock: false };
}

/**
 * @purpose Scans a source file's comments for active legacy branch markers and flags modules reaching the sunset threshold.
 * @primitive ArchSunsetScanResult (Domain: OS)
 * @invariant Counts at most one legacy branch per comment line and ignores string literals / code tokens.
 */
export function scanArchSunsetBranches(content, options = {}) {
  const threshold =
    typeof options.threshold === 'number' && options.threshold > 0 ? options.threshold : 3;
  const filePath = options.filePath || null;

  if (typeof content !== 'string' || !content) {
    return {
      filePath,
      count: 0,
      threshold,
      exceedsThreshold: false,
      matches: [],
    };
  }

  const lines = content.split(/\r?\n/);
  const matches = [];
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const { commentText, nextInBlock } = extractCommentFromLine(lines[i], inBlockComment);
    inBlockComment = nextInBlock;
    if (!commentText) continue;

    const match = commentText.match(ARCH_SUNSET_COMMENT_RE);
    if (match) {
      matches.push({
        line: i + 1,
        marker: match[0],
        text: commentText.trim(),
      });
    }
  }

  return {
    filePath,
    count: matches.length,
    threshold,
    exceedsThreshold: matches.length >= threshold,
    matches,
  };
}

/**
 * @purpose Audits a test file containing legacy fixture markers for Schema Migration §8 explicit undefined assertions on omitted modern FK keys.
 * @primitive MigrationTestLintResult (Domain: OS)
 * @invariant Passes automatically when no legacy fixture markers appear; when legacy markers appear, requires strictEqual(..., undefined), === undefined, or toBeUndefined().
 */
export function lintLegacyMigrationTestFile(content, options = {}) {
  const filePath = options.filePath || null;
  if (typeof content !== 'string' || !content) {
    return {
      filePath,
      isLegacyTest: false,
      matchedMarkers: [],
      hasExplicitUndefinedAssertion: false,
      passed: true,
    };
  }

  const found = new Set();
  const ciRe = new RegExp(LEGACY_TEST_MARKER_CI_RE.source, LEGACY_TEST_MARKER_CI_RE.flags);
  let m = ciRe.exec(content);
  while (m !== null) {
    const raw = m[1];
    if (/^itemizedbreakdown$/i.test(raw)) found.add('itemizedBreakdown');
    else if (/^pass[\s-]2$/i.test(raw)) found.add('Pass-2');
    else found.add(raw.toLowerCase());
    m = ciRe.exec(content);
  }

  const codeRe = new RegExp(LEGACY_TEST_STATE_CODE_RE.source, LEGACY_TEST_STATE_CODE_RE.flags);
  m = codeRe.exec(content);
  while (m !== null) {
    found.add(m[1]);
    m = codeRe.exec(content);
  }

  const matchedMarkers = [...found];
  if (matchedMarkers.length === 0) {
    return {
      filePath,
      isLegacyTest: false,
      matchedMarkers: [],
      hasExplicitUndefinedAssertion: false,
      passed: true,
    };
  }

  const hasExplicitUndefinedAssertion = EXPLICIT_UNDEFINED_ASSERTION_PATTERNS.some((pattern) =>
    pattern.test(content)
  );

  return {
    filePath,
    isLegacyTest: true,
    matchedMarkers,
    hasExplicitUndefinedAssertion,
    passed: hasExplicitUndefinedAssertion,
  };
}

/**
 * @purpose Discovers modified, untracked, or topic-branch-changed test files in a git repository relative to projectPath.
 * @sideEffects Executes read-only git status/diff commands in projectPath.
 */
function discoverGitModifiedTestFiles(projectPath) {
  try {
    const gitRootRaw = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: projectPath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!gitRootRaw) {
      return { available: false, files: [] };
    }

    const gitRoot = path.resolve(gitRootRaw);
    const changed = new Set();

    const addGitRelPath = (gitRel) => {
      if (!gitRel) return;
      const cleaned = gitRel.trim().replace(/^"(.*)"$/, '$1');
      if (!cleaned) return;
      const absPath = path.resolve(gitRoot, cleaned);
      const relToProject = path.relative(projectPath, absPath).replace(/\\/g, '/');
      if (!relToProject.startsWith('..') && isTestFile(relToProject)) {
        changed.add(relToProject);
      }
    };

    const statusOut = execFileSync('git', ['status', '--porcelain', '-uall'], {
      cwd: projectPath,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    for (const line of statusOut.split(/\r?\n/)) {
      if (line.length < 4) continue;
      let filePart = line.slice(3).trim();
      if (filePart.includes(' -> ')) {
        filePart = filePart.split(' -> ').pop().trim();
      }
      addGitRelPath(filePart);
    }

    try {
      const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd: projectPath,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (branch && branch !== 'main' && branch !== 'master' && branch !== 'HEAD') {
        let diffOut = '';
        try {
          diffOut = execFileSync('git', ['diff', '--name-only', 'main...HEAD'], {
            cwd: projectPath,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          });
        } catch {
          try {
            diffOut = execFileSync('git', ['diff', '--name-only', 'master...HEAD'], {
              cwd: projectPath,
              encoding: 'utf8',
              stdio: ['ignore', 'pipe', 'ignore'],
            });
          } catch {
            diffOut = '';
          }
        }
        for (const diffFile of diffOut.split(/\r?\n/)) {
          addGitRelPath(diffFile);
        }
      }
    } catch {
      // Ignore branch diff lookup failures
    }

    return { available: true, files: [...changed] };
  } catch {
    return { available: false, files: [] };
  }
}

/**
 * @purpose Deterministically counts total lines, executable code lines, comment/docstring
 *          lines, blank lines, and docstring coverage for a JS/TS/MJS/TSX source file.
 *          Strictly excludes docstrings, single-line comments, and blank lines from codeLines.
 *
 * @primitive FileLineMetrics (Domain: OS)
 *
 * @invariant 1. codeLines must measure executable statements only; never penalize thorough documentation.
 * @invariant 2. totalLines must equal codeLines + commentAndDocLines + blankLines (except for lines sharing code and comments).
 * @invariant 3. exceedsSoftCap is true if and only if codeLines > 500.
 *
 * @sideEffects Pure in-memory calculation; zero filesystem or environment side effects.
 *
 * @whyNot AST parser only: AST parsers strip comments by default or require complex token
 *         reconstruction across TypeScript JSX variations. A deterministic lexical line scanner
 *         handles all JS/TS/TSX variants with 100% determinism and zero native binary dependencies.
 *
 * @param {string} content - Raw source code content.
 * @param {object} [options]
 * @param {string} [options.filePath] - Optional file path for error reporting.
 * @returns {{
 *   totalLines: number,
 *   codeLines: number,
 *   commentAndDocLines: number,
 *   blankLines: number,
 *   docstringCount: number,
 *   exportedSymbolCount: number,
 *   hasModuleDocstring: boolean,
 *   missingDocstrings: string[],
 *   exceedsSoftCap: boolean
 * }} Computed line metrics, docstring counts, and soft cap status.
 */
export function countFileLinesAndDocstrings(content, options = {}) {
  if (typeof content !== 'string') {
    return {
      totalLines: 0,
      codeLines: 0,
      commentAndDocLines: 0,
      blankLines: 0,
      docstringCount: 0,
      exportedSymbolCount: 0,
      hasModuleDocstring: false,
      hasSoftCapJustification: false,
      missingDocstrings: [],
      exceedsSoftCap: false,
    };
  }

  const rawLines = content.length > 0 ? content.split(/\r?\n/) : [];
  const totalLines = rawLines.length;

  let codeLines = 0;
  let commentAndDocLines = 0;
  let blankLines = 0;
  let docstringCount = 0;

  const docstringBlocks = [];
  let inBlockComment = false;
  let isDocstringBlock = false;
  let currentBlockStart = -1;
  let currentBlockText = '';

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!inBlockComment) {
      if (trimmed === '') {
        blankLines++;
      } else if (trimmed.startsWith('//')) {
        commentAndDocLines++;
      } else if (trimmed.startsWith('/*')) {
        const closeIdx = trimmed.indexOf('*/');
        if (closeIdx !== -1) {
          const afterClose = trimmed.slice(closeIdx + 2).trim();
          if (afterClose !== '') {
            codeLines++;
          } else {
            commentAndDocLines++;
          }
          if (trimmed.startsWith('/**')) {
            docstringCount++;
            docstringBlocks.push({
              startLine: i,
              endLine: i,
              text: trimmed.slice(0, closeIdx + 2),
            });
          }
        } else {
          inBlockComment = true;
          isDocstringBlock = trimmed.startsWith('/**');
          currentBlockStart = i;
          currentBlockText = trimmed;
          commentAndDocLines++;
        }
      } else {
        codeLines++;
        const openIdx = line.indexOf('/*');
        const closeIdx = line.indexOf('*/');
        if (openIdx !== -1 && (closeIdx === -1 || closeIdx < openIdx)) {
          inBlockComment = true;
          isDocstringBlock = line.slice(openIdx).startsWith('/**');
          currentBlockStart = i;
          currentBlockText = line.slice(openIdx);
        }
      }
    } else {
      const closeIdx = line.indexOf('*/');
      if (closeIdx !== -1) {
        inBlockComment = false;
        currentBlockText += '\n' + line.slice(0, closeIdx + 2);
        if (isDocstringBlock) {
          docstringCount++;
          docstringBlocks.push({
            startLine: currentBlockStart,
            endLine: i,
            text: currentBlockText,
          });
        }
        const afterClose = line.slice(closeIdx + 2).trim();
        if (afterClose !== '') {
          codeLines++;
        } else {
          commentAndDocLines++;
        }
        isDocstringBlock = false;
        currentBlockStart = -1;
        currentBlockText = '';
      } else {
        commentAndDocLines++;
        if (isDocstringBlock) {
          currentBlockText += '\n' + line;
        }
      }
    }
  }

  // Scan exported symbols
  const exportedSymbols = [];
  const exportPattern =
    /(?:export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class)\s+([a-zA-Z0-9_$]+)|export\s+(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=|export\s+(?:type|interface|enum)\s+([a-zA-Z0-9_$]+))/g;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    exportPattern.lastIndex = 0;
    let match = exportPattern.exec(line);
    while (match !== null) {
      const symbolName = match[1] || match[2] || match[3];
      if (symbolName) {
        exportedSymbols.push({
          name: symbolName,
          lineIndex: i,
        });
      }
      match = exportPattern.exec(line);
    }
  }

  // Check each exported symbol for a preceding docstring containing @purpose
  const missingDocstrings = [];
  const symbolAttachedBlocks = new Set();

  for (const sym of exportedSymbols) {
    let precedingDocBlock = null;
    let checkLine = sym.lineIndex - 1;
    while (checkLine >= 0) {
      const trimmed = rawLines[checkLine].trim();
      if (trimmed === '' || trimmed.startsWith('//')) {
        checkLine--;
        continue;
      }
      const foundBlock = docstringBlocks.find((b) => b.endLine === checkLine);
      if (foundBlock) {
        precedingDocBlock = foundBlock;
      }
      break;
    }

    if (precedingDocBlock && precedingDocBlock.text.includes('@purpose')) {
      symbolAttachedBlocks.add(precedingDocBlock);
    } else {
      missingDocstrings.push(sym.name);
    }
  }

  // Module Docstring Evaluation:
  // A file has a module docstring if there is a docstring block containing @purpose (or @fileoverview/@module)
  // that occurs before the first export or is explicitly unattached to an individual export.
  let hasModuleDocstring = false;
  let hasSoftCapJustification = false;
  for (const block of docstringBlocks) {
    if (/@whyNot\s+decompose\b/i.test(block.text)) {
      hasSoftCapJustification = true;
    }
    const hasTag =
      block.text.includes('@purpose') ||
      block.text.includes('@fileoverview') ||
      block.text.includes('@module');
    if (hasTag) {
      if (!symbolAttachedBlocks.has(block) || exportedSymbols.length <= 1) {
        hasModuleDocstring = true;
      }
    }
  }

  const cap =
    options.softCodeLineCap !== undefined
      ? options.softCodeLineCap
      : MAINTAINABILITY_RULES.softCodeLineCap;
  const exceedsSoftCap =
    typeof cap === 'number' && cap > 0 ? codeLines > cap && !hasSoftCapJustification : false;

  return {
    totalLines,
    codeLines,
    commentAndDocLines,
    blankLines,
    docstringCount,
    exportedSymbolCount: exportedSymbols.length,
    hasModuleDocstring,
    hasSoftCapJustification,
    missingDocstrings,
    exceedsSoftCap,
  };
}

/**
 * @purpose Recursively scans a project directory, calculating line metrics, docstring coverage,
 *          and soft-cap violations across all supported JavaScript and TypeScript source files.
 *
 * @primitive MaintainerAuditResult (Domain: OS)
 *
 * @invariant 1. Excludes standard non-source directories (node_modules, dist, build, .git, .state, coverage).
 * @invariant 2. Only evaluates extensions: .js, .mjs, .ts, .tsx, .jsx.
 *
 * @sideEffects Reads files from disk; zero filesystem mutations.
 *
 * @whyNot External linter only: Shelling out to ESLint requires complex plugins and npm configurations
 *         per repository. Native recursive inspection works deterministically across all workspaces.
 *
 * @param {string} projectPath - Root directory of the project or target subdirectory.
 * @param {object} [options]
 * @param {string} [options.domainId] - Project domain ID (e.g. 'EXP', 'OS').
 * @param {string[]} [options.excludeDirs] - Additional directories to ignore.
 * @returns {object} Complete audit report with aggregated metrics and file breakdowns.
 */
export function auditProjectMaintainability(projectPath, options = {}) {
  const domainId = options.domainId || null;
  const excludeDirs = new Set([
    'node_modules',
    'dist',
    'build',
    '.git',
    '.state',
    'coverage',
    '.next',
    '.turbo',
    ...(options.excludeDirs || []),
  ]);
  const supportedExtensions = new Set(['.js', '.mjs', '.ts', '.tsx', '.jsx']);

  const softCapViolations = [];
  const docstringGaps = [];
  const archSunsetFiles = [];
  const archSunsetWarnings = [];
  const migrationTestWarnings = [];
  const discoveredTestFiles = [];
  const archSunsetThreshold =
    typeof options.archSunsetThreshold === 'number' && options.archSunsetThreshold > 0
      ? options.archSunsetThreshold
      : 3;
  let totalFiles = 0;
  let totalCodeLines = 0;
  let totalCommentAndDocLines = 0;
  let totalBlankLines = 0;
  let healthyFilesCount = 0;
  let totalSymbolsAll = 0;
  let documentedSymbolsAll = 0;

  if (!projectPath || !fs.existsSync(projectPath)) {
    return {
      projectPath: projectPath || '',
      domainId,
      scannedAt: new Date().toISOString(),
      totalFiles: 0,
      totalCodeLines: 0,
      totalCommentAndDocLines: 0,
      totalBlankLines: 0,
      softCapViolations: [],
      docstringGaps: [],
      archSunsetFiles: [],
      archSunsetWarnings: [],
      migrationTestScanMode: options.scanAllTests ? 'all' : 'fallback-all',
      migrationTestFilesChecked: 0,
      migrationTestWarnings: [],
      summary: {
        docstringCoveragePercent: 100,
        softCapViolationCount: 0,
        healthyFilesCount: 0,
        archSunsetFileCount: 0,
        archSunsetWarningCount: 0,
        migrationTestWarningCount: 0,
      },
    };
  }

  const cap =
    options.softCodeLineCap !== undefined
      ? options.softCodeLineCap
      : MAINTAINABILITY_RULES.softCodeLineCap;

  function processFile(filePath) {
    const relPath = path.relative(projectPath, filePath).replace(/\\/g, '/');
    let content;
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch {
      return;
    }

    totalFiles++;
    const metrics = countFileLinesAndDocstrings(content, {
      filePath: relPath,
      softCodeLineCap: cap,
    });
    totalCodeLines += metrics.codeLines;
    totalCommentAndDocLines += metrics.commentAndDocLines;
    totalBlankLines += metrics.blankLines;

    let hasViolation = false;
    let hasGap = false;

    if (metrics.exceedsSoftCap && typeof cap === 'number') {
      hasViolation = true;
      softCapViolations.push({
        filePath: relPath,
        codeLines: metrics.codeLines,
        totalLines: metrics.totalLines,
        overage: metrics.codeLines - cap,
        commentRatioPercent:
          metrics.totalLines > 0
            ? Number(((metrics.commentAndDocLines / metrics.totalLines) * 100).toFixed(1))
            : 0,
      });
    }

    const totalSymbols = metrics.exportedSymbolCount;
    const missingCount = metrics.missingDocstrings.length;
    const documentedSymbols = Math.max(0, totalSymbols - missingCount);
    totalSymbolsAll += totalSymbols;
    documentedSymbolsAll += documentedSymbols;

    if (!metrics.hasModuleDocstring || missingCount > 0) {
      hasGap = true;
      const coveragePercent =
        totalSymbols > 0
          ? Number(((documentedSymbols / totalSymbols) * 100).toFixed(1))
          : metrics.hasModuleDocstring
            ? 100
            : 0;

      docstringGaps.push({
        filePath: relPath,
        missingModuleDoc: !metrics.hasModuleDocstring,
        missingDocstrings: metrics.missingDocstrings,
        documentedSymbols,
        totalSymbols,
        coveragePercent,
      });
    }

    if (!hasViolation && !hasGap) {
      healthyFilesCount++;
    }

    if (isTestFile(relPath)) {
      discoveredTestFiles.push({ relPath, content });
    } else {
      const sunsetScan = scanArchSunsetBranches(content, {
        filePath: relPath,
        threshold: archSunsetThreshold,
      });
      if (sunsetScan.count > 0) {
        archSunsetFiles.push({
          filePath: relPath,
          count: sunsetScan.count,
          threshold: sunsetScan.threshold,
          exceedsThreshold: sunsetScan.exceedsThreshold,
          matches: sunsetScan.matches,
        });
      }
      if (sunsetScan.exceedsThreshold) {
        archSunsetWarnings.push({
          code: 'ARCH_SUNSET_THRESHOLD',
          severity: 'warning',
          filePath: relPath,
          legacyBranchCount: sunsetScan.count,
          threshold: sunsetScan.threshold,
          lines: sunsetScan.matches.map((m) => m.line),
          message: `[ARCH-SUNSET] ${relPath} has ${sunsetScan.count} active legacy fallback branches (threshold: >= ${sunsetScan.threshold}). Schedule a Dual-Audit sunset pass before adding more compatibility paths.`,
        });
      }
    }
  }

  function walk(currentDir) {
    const stat = fs.statSync(currentDir);
    if (!stat.isDirectory()) {
      processFile(currentDir);
      return;
    }

    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!excludeDirs.has(entry.name) && !entry.name.startsWith('.')) {
          walk(path.join(currentDir, entry.name));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name);
        if (supportedExtensions.has(ext)) {
          processFile(path.join(currentDir, entry.name));
        }
      }
    }
  }

  walk(projectPath);

  let migrationTestScanMode = 'fallback-all';
  let testFilesToLint = discoveredTestFiles;

  if (options.scanAllTests) {
    migrationTestScanMode = 'all';
    testFilesToLint = discoveredTestFiles;
  } else if (Array.isArray(options.changedFiles)) {
    migrationTestScanMode = 'changed-files';
    const normalizedSet = new Set(
      options.changedFiles.map((f) => String(f).replace(/\\/g, '/').replace(/^\.\//, ''))
    );
    testFilesToLint = discoveredTestFiles.filter((t) => normalizedSet.has(t.relPath));
  } else {
    const gitTarget = fs.statSync(projectPath).isDirectory()
      ? projectPath
      : path.dirname(projectPath);
    const gitMod = discoverGitModifiedTestFiles(gitTarget);
    if (gitMod.available) {
      migrationTestScanMode = 'git-diff';
      const modSet = new Set(gitMod.files);
      testFilesToLint = discoveredTestFiles.filter((t) => modSet.has(t.relPath));
    } else {
      migrationTestScanMode = 'fallback-all';
      testFilesToLint = discoveredTestFiles;
    }
  }

  for (const testEntry of testFilesToLint) {
    const lint = lintLegacyMigrationTestFile(testEntry.content, { filePath: testEntry.relPath });
    if (lint.isLegacyTest && !lint.passed) {
      migrationTestWarnings.push({
        code: 'MIGRATION_TEST_MISSING_UNDEFINED_ASSERTION',
        severity: 'warning',
        filePath: testEntry.relPath,
        matchedMarkers: lint.matchedMarkers,
        message: `[SCHEMA MIGRATION §8] ${testEntry.relPath} references legacy fixture markers (${lint.matchedMarkers.join(', ')}) but lacks an explicit undefined assertion (strictEqual(..., undefined), === undefined, or toBeUndefined()) for omitted modern FK keys.`,
      });
    }
  }

  const docstringCoveragePercent =
    totalSymbolsAll > 0
      ? Number(((documentedSymbolsAll / totalSymbolsAll) * 100).toFixed(1))
      : totalFiles > 0
        ? Number((((totalFiles - docstringGaps.length) / totalFiles) * 100).toFixed(1))
        : 100;

  return {
    projectPath,
    domainId,
    scannedAt: new Date().toISOString(),
    totalFiles,
    totalCodeLines,
    totalCommentAndDocLines,
    totalBlankLines,
    softCapViolations,
    docstringGaps,
    archSunsetFiles,
    archSunsetWarnings,
    migrationTestScanMode,
    migrationTestFilesChecked: testFilesToLint.length,
    migrationTestWarnings,
    summary: {
      docstringCoveragePercent,
      softCapViolationCount: softCapViolations.length,
      healthyFilesCount,
      archSunsetFileCount: archSunsetFiles.length,
      archSunsetWarningCount: archSunsetWarnings.length,
      migrationTestWarningCount: migrationTestWarnings.length,
    },
  };
}

/**
 * @purpose Slices maintainability audit findings into digestible tickets by blast radius,
 *          separating behavior-preserving batch documentation passes from isolated
 *          high-blast-radius God-file decompositions.
 *
 * @primitive SlicedTicketRoadmap (Domain: OS)
 *
 * @invariant 1. Zero runtime-behavior changes in the batch ticket (enrich-docs only).
 * @invariant 2. Every file exceeding 500 executable code lines must have its OWN isolated ticket.
 * @invariant 3. Never bundle multiple God-file decompositions into a single refactor ticket.
 *
 * @sideEffects Pure in-memory slicing; returns structured ticket objects.
 *
 * @whyNot Monolithic refactor ticket: A single giant ticket touching 20 files and refactoring 3 God-files
 *         creates untestable PRs and high review friction. Slicing isolates structural risk to 1 file per branch.
 *
 * @param {object} auditResult - Output from auditProjectMaintainability.
 * @param {object} [options]
 * @param {string} [options.projectName] - Human-readable project name.
 * @returns {{
 *   batchTickets: object[],
 *   isolatedTickets: object[],
 *   allTickets: object[]
 * }} Sliced tickets categorized into batchTickets and isolatedTickets.
 */
export function sliceMaintainabilityTickets(auditResult, options = {}) {
  const projectName = options.projectName || auditResult.domainId || 'project';
  const batchTickets = [];
  const isolatedTickets = [];

  // Batch Ticket: Behavior-Preserving Docstring Enrichment
  if (auditResult.docstringGaps && auditResult.docstringGaps.length > 0) {
    const targetFiles = auditResult.docstringGaps.map((g) => g.filePath);
    batchTickets.push({
      ticketId: `MAINT-DOCS-${(auditResult.domainId || 'REPO').toUpperCase()}`,
      title: `[MAINT-DOCS] Batch semantic docstring enrichment across ${targetFiles.length} files in ${projectName}`,
      mode: 'enrich-docs',
      blastRadius: 'batch-behavior-preserving',
      autonomyLevel: 'L2',
      targetFiles,
      verificationRequirements: [
        'npm test',
        'Zero runtime behavior changes',
        'Tiered docstrings with mandatory @purpose on module and exported symbols',
      ],
      rationale: `Enrich missing module and exported symbol docstrings with mandatory @purpose tags across ${targetFiles.length} files.`,
    });
  }

  // Isolated Tickets: God-file Decomposition
  if (auditResult.softCapViolations && auditResult.softCapViolations.length > 0) {
    for (const violation of auditResult.softCapViolations) {
      const baseName = path.basename(violation.filePath);
      const cleanSlug = baseName.replace(/[^a-zA-Z0-9]/g, '-').toUpperCase();
      isolatedTickets.push({
        ticketId: `MAINT-DECOMPOSE-${cleanSlug}`,
        title: `[MAINT-DECOMPOSE] Decompose ${baseName} (${violation.codeLines} executable code lines > 500)`,
        mode: 'decompose',
        blastRadius: 'isolated-structural-refactor',
        autonomyLevel: 'L3',
        targetFiles: [violation.filePath],
        verificationRequirements: [
          'Unit tests for extracted submodules',
          'Stage 5 visual and execution verification',
          '100% test pass rate',
        ],
        rationale: `Extract sub-components, modals, or engines from God-file ${baseName} into cohesive deep modules to satisfy the 500 executable code-line soft cap.`,
      });
    }
  }

  const allTickets = [...batchTickets, ...isolatedTickets];
  return {
    batchTickets,
    isolatedTickets,
    allTickets,
  };
}

/**
 * @purpose Formats maintainability audit findings and sliced tickets into a publication-ready
 *          GitHub Flavored Markdown report with executive summary tables and action roadmaps.
 *
 * @primitive FormattedReport (Domain: OS)
 *
 * @invariant 1. Must render exact counts and percentages corresponding to auditResult.
 *
 * @sideEffects Pure in-memory formatting; zero side effects.
 *
 * @whyNot Raw JSON only: Operators and reviewers need immediately legible tables and checklists
 *         during triage and pull request discussions.
 *
 * @param {object} auditResult - Output from auditProjectMaintainability.
 * @param {object} [slicedRoadmap] - Output from sliceMaintainabilityTickets.
 * @returns {string} Formatted Markdown report string.
 */
export function formatMaintainabilityReport(auditResult, slicedRoadmap = null) {
  const lines = [];
  lines.push(`# Maintainability Audit Report: ${auditResult.domainId || auditResult.projectPath}`);
  lines.push(`**Scanned At**: ${auditResult.scannedAt}`);
  lines.push(`**Project Path**: \`${auditResult.projectPath}\``);
  lines.push('');
  lines.push('## Executive Summary');
  lines.push('| Metric | Value |');
  lines.push('|---|---|');
  lines.push(`| Total Source Files | ${auditResult.totalFiles} |`);
  lines.push(`| Total Executable Code Lines | ${auditResult.totalCodeLines.toLocaleString()} |`);
  lines.push(
    `| Total Comment & Doc Lines | ${auditResult.totalCommentAndDocLines.toLocaleString()} |`
  );
  lines.push(`| Total Blank Lines | ${auditResult.totalBlankLines.toLocaleString()} |`);
  lines.push(`| Docstring Coverage | ${auditResult.summary.docstringCoveragePercent}% |`);
  lines.push(`| Soft-Cap Violations (>500 lines) | ${auditResult.summary.softCapViolationCount} |`);
  lines.push(`| Healthy Files | ${auditResult.summary.healthyFilesCount} |`);
  lines.push(
    `| [ARCH-SUNSET] Legacy Branch Warnings (>=3) | ${auditResult.summary.archSunsetWarningCount ?? (auditResult.archSunsetWarnings?.length || 0)} |`
  );
  lines.push(
    `| Schema Migration §8 Test Warnings | ${auditResult.summary.migrationTestWarningCount ?? (auditResult.migrationTestWarnings?.length || 0)} |`
  );
  lines.push('');

  if (auditResult.archSunsetWarnings && auditResult.archSunsetWarnings.length > 0) {
    lines.push('## [ARCH-SUNSET] Active Legacy Branch Warnings (>=3)');
    lines.push('| File Path | Legacy Branches | Threshold | Lines |');
    lines.push('|---|---|---|---|');
    for (const w of auditResult.archSunsetWarnings) {
      lines.push(
        `| \`${w.filePath}\` | ${w.legacyBranchCount} | >= ${w.threshold} | ${(w.lines || []).join(', ')} |`
      );
    }
    lines.push('');
  }

  if (auditResult.migrationTestWarnings && auditResult.migrationTestWarnings.length > 0) {
    lines.push('## Schema Migration §8 Legacy Test Warnings');
    lines.push('| Test File | Matched Legacy Markers | Remediation |');
    lines.push('|---|---|---|');
    for (const w of auditResult.migrationTestWarnings) {
      lines.push(
        `| \`${w.filePath}\` | ${(w.matchedMarkers || []).join(', ')} | Add explicit \`strictEqual(..., undefined)\` / \`=== undefined\` / \`toBeUndefined()\` assertion for omitted modern FK keys |`
      );
    }
    lines.push('');
  }

  if (auditResult.softCapViolations && auditResult.softCapViolations.length > 0) {
    lines.push('## Soft-Cap Violations (>500 Executable Code Lines)');
    lines.push('| File Path | Code Lines | Total Lines | Overage | Comment % |');
    lines.push('|---|---|---|---|---|');
    for (const v of auditResult.softCapViolations) {
      lines.push(
        `| \`${v.filePath}\` | ${v.codeLines} | ${v.totalLines} | +${v.overage} | ${v.commentRatioPercent}% |`
      );
    }
    lines.push('');
  }

  if (auditResult.docstringGaps && auditResult.docstringGaps.length > 0) {
    lines.push('## Docstring Gaps (Missing Mandatory @purpose)');
    lines.push('| File Path | Missing Module Doc | Missing Symbols | Coverage |');
    lines.push('|---|---|---|---|');
    for (const g of auditResult.docstringGaps) {
      const syms = g.missingDocstrings.length > 0 ? g.missingDocstrings.join(', ') : 'None';
      lines.push(
        `| \`${g.filePath}\` | ${g.missingModuleDoc ? '❌ Yes' : '✅ No'} | ${syms} | ${g.coveragePercent}% |`
      );
    }
    lines.push('');
  }

  if (slicedRoadmap) {
    lines.push('## Sliced Maintainability Ticket Roadmap');
    lines.push('### Batch Behavior-Preserving Tickets');
    if (slicedRoadmap.batchTickets.length === 0) {
      lines.push('_No batch tickets required._');
    } else {
      for (const t of slicedRoadmap.batchTickets) {
        lines.push(`- **[${t.ticketId}] ${t.title}**`);
        lines.push(`  - Blast Radius: \`${t.blastRadius}\` | Autonomy: \`${t.autonomyLevel}\``);
        lines.push(`  - Target Files: ${t.targetFiles.map((f) => `\`${f}\``).join(', ')}`);
        lines.push(`  - Rationale: ${t.rationale}`);
      }
    }
    lines.push('');

    lines.push('### Isolated Structural Refactor Tickets');
    if (slicedRoadmap.isolatedTickets.length === 0) {
      lines.push('_No isolated refactor tickets required._');
    } else {
      for (const t of slicedRoadmap.isolatedTickets) {
        lines.push(`- **[${t.ticketId}] ${t.title}**`);
        lines.push(`  - Blast Radius: \`${t.blastRadius}\` | Autonomy: \`${t.autonomyLevel}\``);
        lines.push(`  - Target Files: ${t.targetFiles.map((f) => `\`${f}\``).join(', ')}`);
        lines.push(`  - Rationale: ${t.rationale}`);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}
