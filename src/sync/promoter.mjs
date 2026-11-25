/**
 * @purpose Atomically promotes validated worker report proposals into repository assets, lessons, and code with verification rollback.
 * @invariant Markdown promotions ('lesson', 'rule', 'skill') against existing files append new sections idempotently without clobbering prior content or SKILL.md YAML frontmatter, unless the proposal provides valid YAML frontmatter or safely embeds previousContent.
 * @sideEffects Writes repository target files, updates or archives .state/reports JSON, optionally creates git branches/PRs, and syncs assets to globalConfigDir.
 * @whyNot Directly overwriting lessons/<DOMAIN>.md, rules/<name>.md, or skills/<name>/SKILL.md destroys accumulated domain invariants and strips required SKILL.md YAML frontmatter when fragment proposals are promoted.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { ingestWorkerReports, validateProposalTarget } from '../collectors/report-collector.mjs';
import { resolveMistakes } from '../collectors/retrospect-collector.mjs';
import {
  parseYamlFrontmatter,
  syncAssetsToGlobal,
  validateSkillFrontmatter,
} from './asset-syncer.mjs';

/**
 * @purpose Execute synchronous child commands with captured UTF-8 output for verification and git steps.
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
 * @purpose Run the repository unit test suite to verify code or guarded proposal promotions.
 */
function defaultVerifyFn(repoRoot, execFn = defaultExecFn) {
  execFn(process.execPath, ['--test', 'test/mise.test.mjs'], {
    cwd: repoRoot,
    timeout: 15000,
  });
}

/**
 * @purpose Persist JSON files safely via a temporary sibling file and atomic rename.
 */
function writeJsonAtomically(filePath, data) {
  const tempPath = `${filePath}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, filePath);
}

/**
 * @purpose Check whether a proposal or repository target path refers to a SKILL.md file.
 */
function isSkillMarkdownTarget(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return false;
  return /(?:^|[\\/])SKILL\.md$/i.test(targetPath.trim());
}

/**
 * @purpose Safely check whether markdown text starts with valid SKILL.md YAML frontmatter.
 */
function hasValidSkillFrontmatter(content) {
  try {
    validateSkillFrontmatter(content);
    return true;
  } catch {
    return false;
  }
}

/**
 * @purpose Safely check whether markdown text starts with a valid non-empty YAML frontmatter block.
 */
function hasValidGenericFrontmatter(content) {
  try {
    const parsed = parseYamlFrontmatter(content);
    return Object.keys(parsed.fields).length > 0;
  } catch {
    return false;
  }
}

/**
 * @purpose Merge an incoming lesson, rule, or skill markdown proposal into an existing markdown document without clobbering prior sections or YAML frontmatter.
 * @invariant Preserves existing frontmatter and sections when fragments arrive; replaces only when proposal starts with valid YAML frontmatter or embeds previousContent without stripping frontmatter.
 * @whyNot Overwriting existing rules or SKILL.md files with single-insight fragments destroys accumulated guidance and breaks Antigravity frontmatter loading.
 */
export function resolveMarkdownPromotionContent(proposal, previousContent, { targetPath } = {}) {
  const rawProposalContent = typeof proposal?.content === 'string' ? proposal.content : '';
  const trimmedProposal = rawProposalContent.trim();
  const trimmedTitle = typeof proposal?.title === 'string' ? proposal.title.trim() : '';

  if (typeof previousContent !== 'string' || !previousContent.trim()) {
    return rawProposalContent;
  }

  const effectiveTarget = targetPath || proposal?.target || '';
  const isSkillTarget = proposal?.kind === 'skill' && isSkillMarkdownTarget(effectiveTarget);
  const previousHasSkillFrontmatter = isSkillTarget && hasValidSkillFrontmatter(previousContent);
  const previousHasFrontmatter =
    previousHasSkillFrontmatter || hasValidGenericFrontmatter(previousContent);

  const proposalHasValidFrontmatter = isSkillTarget
    ? hasValidSkillFrontmatter(rawProposalContent)
    : hasValidGenericFrontmatter(rawProposalContent);

  const normalizedPrevious = previousContent.replace(/\r\n/g, '\n');
  const normalizedProposal = trimmedProposal.replace(/\r\n/g, '\n');
  const normalizedPreviousTrimmed = normalizedPrevious.trim();

  const embedsPreviousContent =
    normalizedPreviousTrimmed.length > 0 &&
    (rawProposalContent.includes(previousContent) ||
      normalizedProposal.includes(normalizedPreviousTrimmed));

  // Never overwrite a SKILL.md (or frontmattered document) with content lacking top-of-file frontmatter.
  if (proposalHasValidFrontmatter) {
    return rawProposalContent;
  }
  if (embedsPreviousContent) {
    if (previousHasFrontmatter) {
      return previousContent;
    }
    return rawProposalContent;
  }

  const alreadyContainsContent =
    normalizedProposal.length > 0 &&
    (previousContent.includes(trimmedProposal) ||
      normalizedPrevious.includes(normalizedProposal));

  const headingLines = normalizedPrevious
    .split('\n')
    .filter((line) => /^#{1,6}\s+/.test(line.trimStart()));
  const alreadyContainsTitle =
    trimmedTitle.length > 0 &&
    headingLines.some((heading) => heading.toLowerCase().includes(trimmedTitle.toLowerCase()));

  if (alreadyContainsContent || alreadyContainsTitle) {
    return previousContent;
  }

  const section = trimmedProposal.startsWith('## ')
    ? trimmedProposal
    : `## ${trimmedTitle || 'Appended Section'}\n\n${trimmedProposal}`;

  return `${previousContent.trimEnd()}\n\n---\n\n${section}\n`;
}

export const resolveLessonPromotionContent = resolveMarkdownPromotionContent;

/**
 * @purpose Promote a single pending worker proposal into the repository with boundary validation, verification rollback, and archive bookkeeping.
 * @invariant Target paths cannot escape repoRoot; existing markdown targets ('lesson', 'rule', 'skill') append idempotently, and SKILL.md targets always validate YAML frontmatter before write.
 * @sideEffects Writes resolvedTarget, updates report state/archives, resolves linked mistakes, and optionally commits/pushes a branch PR.
 */
export function promoteProposal({
  repoRoot = process.cwd(),
  stateDir = path.join(process.cwd(), '.state'),
  proposalId,
  ticketId = 'age-5',
  dryRun = false,
  createBranchAndPr = false,
  verifyTests = null,
  execFn = defaultExecFn,
  verifyFn = null,
  replayCheckFn = null,
}) {
  if (!proposalId) {
    throw new Error('proposalId is required');
  }

  const { pendingProposals } = ingestWorkerReports(stateDir);
  const proposal = pendingProposals.find((p) => p.id === proposalId);

  if (!proposal) {
    throw new Error(`Pending proposal not found with id: ${proposalId}`);
  }

  const normalizedTarget = validateProposalTarget(proposal.kind, proposal.target);
  const normalizedRepoRoot = path.resolve(repoRoot);
  const resolvedTarget = path.resolve(normalizedRepoRoot, normalizedTarget);
  const relativeTarget = path.relative(normalizedRepoRoot, resolvedTarget);
  if (relativeTarget.startsWith('..') || path.isAbsolute(relativeTarget)) {
    throw new Error(`Target path escapes repository boundary: ${proposal.target}`);
  }

  if (dryRun) {
    return {
      promoted: false,
      dryRun: true,
      proposalId,
      targetPath: resolvedTarget,
      proposal,
    };
  }

  const hadPreviousTarget = fs.existsSync(resolvedTarget);
  const previousContent = hadPreviousTarget ? fs.readFileSync(resolvedTarget, 'utf8') : null;
  const isAppendableMarkdownTarget =
    ['lesson', 'rule', 'skill'].includes(proposal.kind) &&
    resolvedTarget.toLowerCase().endsWith('.md');
  const contentToWrite =
    isAppendableMarkdownTarget && hadPreviousTarget
      ? resolveMarkdownPromotionContent(proposal, previousContent, { targetPath: normalizedTarget })
      : proposal.content;

  if (proposal.kind === 'skill' && isSkillMarkdownTarget(normalizedTarget)) {
    validateSkillFrontmatter(contentToWrite, normalizedTarget);
  }

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
  const tempTarget = `${resolvedTarget}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempTarget, contentToWrite, 'utf8');
  fs.renameSync(tempTarget, resolvedTarget);

  const shouldVerifyTests =
    verifyTests !== null
      ? Boolean(verifyTests)
      : proposal.kind === 'code' || Boolean(verifyFn);
  const shouldCheckReplay = Boolean(replayCheckFn);

  if (shouldVerifyTests || shouldCheckReplay) {
    try {
      if (shouldVerifyTests) {
        const runner = verifyFn || (() => defaultVerifyFn(normalizedRepoRoot, execFn));
        runner(normalizedRepoRoot);
      }
      if (shouldCheckReplay && typeof replayCheckFn === 'function') {
        const replayRes = replayCheckFn(normalizedRepoRoot);
        if (replayRes && replayRes.passed === false) {
          throw new Error(
            `Replay gate failed: candidateScore (${replayRes.candidateScore}) < baselineScore (${replayRes.baselineScore})`
          );
        }
      }
    } catch (verifyErr) {
      if (hadPreviousTarget) {
        fs.writeFileSync(resolvedTarget, previousContent, 'utf8');
      } else if (fs.existsSync(resolvedTarget)) {
        fs.unlinkSync(resolvedTarget);
      }

      const rawReport = fs.readFileSync(proposal.reportFilePath, 'utf8');
      const reportData = JSON.parse(rawReport);
      for (const item of reportData.proposals) {
        if (item.id === proposalId) {
          item.state = 'FAILED_VERIFICATION';
          item.verificationError = verifyErr.message || String(verifyErr);
          item.failedAt = new Date().toISOString();
        }
      }
      writeJsonAtomically(proposal.reportFilePath, reportData);

      return {
        promoted: false,
        rolledBack: true,
        proposalId,
        targetPath: resolvedTarget,
        error: verifyErr.message || String(verifyErr),
      };
    }
  }

  const rawReport = fs.readFileSync(proposal.reportFilePath, 'utf8');
  const reportData = JSON.parse(rawReport);
  for (const item of reportData.proposals) {
    if (item.id === proposalId) {
      item.state = 'PROMOTED';
      item.promotedAt = new Date().toISOString();
      item.promotedPath = normalizedTarget;
    }
  }

  const allResolved = reportData.proposals.every((item) => item.state !== 'PENDING');
  let archivedTo = null;

  if (allResolved) {
    const archiveWorkerDir = path.join(stateDir, 'archive', proposal.workerId);
    fs.mkdirSync(archiveWorkerDir, { recursive: true });
    const reportFileName = path.basename(proposal.reportFilePath);
    const archiveFilePath = path.join(archiveWorkerDir, reportFileName);

    writeJsonAtomically(archiveFilePath, reportData);
    fs.unlinkSync(proposal.reportFilePath);
    archivedTo = archiveFilePath;
  } else {
    writeJsonAtomically(proposal.reportFilePath, reportData);
  }

  let branchCreated = null;
  let prUrl = null;
  if (createBranchAndPr) {
    const cleanTicket = ticketId.toLowerCase().replace(/[^a-z0-9-]/g, '');
    const cleanSlug = proposalId.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const branchName = `marvenpmanzano/${cleanTicket}-promote-${cleanSlug}`;
    const prTitle = `feat(os): promote worker proposal ${proposal.title} (${ticketId.toUpperCase()})`;
    execFn('git', ['-C', repoRoot, 'checkout', '-b', branchName]);
    execFn('git', ['-C', repoRoot, 'add', resolvedTarget]);
    execFn('git', ['-C', repoRoot, 'commit', '-m', prTitle]);
    try {
      execFn('git', ['-C', repoRoot, 'push', '-u', 'origin', branchName]);
      const prOut = execFn('gh', [
        'pr',
        'create',
        '--title',
        prTitle,
        '--body',
        `Automated promotion of proposal \`${proposalId}\` (${proposal.kind} -> \`${normalizedTarget}\`) for Linear issue ${ticketId.toUpperCase()}.`,
        '--head',
        branchName,
      ]);
      if (typeof prOut === 'string' && prOut.trim()) {
        prUrl = prOut.trim();
      }
    } catch {}
    branchCreated = branchName;
  }

  if (Array.isArray(proposal.resolves) && proposal.resolves.length > 0) {
    try {
      resolveMistakes(stateDir, proposal.resolves, proposal.id);
    } catch {}
  }

  return {
    promoted: true,
    rolledBack: false,
    dryRun: false,
    proposalId,
    kind: proposal.kind,
    title: proposal.title,
    target: normalizedTarget,
    targetPath: resolvedTarget,
    archivedTo,
    allResolved,
    branchCreated,
    prUrl,
  };
}

/**
 * @purpose Batch-promote all eligible pending worker proposals and sync promoted assets globally.
 * @invariant Proposals with explicit `autoApply === false` are skipped unconditionally (across all kinds including rule/skill/agent/lesson and even when `includeCode: true`) so they remain pending for explicit `mise promote --id <id>` or `self-healer` review.
 * @sideEffects Promotes eligible safe config/lesson proposals (and code when includeCode/autoApply is set, unless `autoApply === false`) and syncs to globalConfigDir when at least one succeeds.
 */
export function autoPromotePendingProposals({
  repoRoot = process.cwd(),
  stateDir = path.join(repoRoot, '.state'),
  globalConfigDir,
  dryRun = false,
  includeCode = false,
  verifyFn = null,
  replayCheckFn = null,
  execFn = defaultExecFn,
} = {}) {
  if (dryRun) {
    return { promoted: [], failed: [], synced: null };
  }

  const { pendingProposals } = ingestWorkerReports(stateDir);
  const promoted = [];
  const failed = [];

  for (const proposal of pendingProposals) {
    if (proposal.autoApply === false) continue;
    const isSafeConfig = ['rule', 'skill', 'agent', 'lesson'].includes(proposal.kind);
    const isEligible = isSafeConfig || includeCode || Boolean(proposal.autoApply);
    if (!isEligible) continue;

    try {
      const result = promoteProposal({
        repoRoot,
        stateDir,
        proposalId: proposal.id,
        dryRun: false,
        verifyFn,
        replayCheckFn,
        execFn,
      });

      if (result.promoted) {
        promoted.push(result);
      } else {
        failed.push(result);
      }
    } catch (err) {
      failed.push({
        promoted: false,
        rolledBack: false,
        proposalId: proposal.id,
        error: err.message || String(err),
      });
    }
  }

  let synced = null;
  if (promoted.length > 0) {
    synced = syncAssetsToGlobal({
      repoRoot,
      globalConfigDir,
      dryRun: false,
    });
  }

  return { promoted, failed, synced };
}
